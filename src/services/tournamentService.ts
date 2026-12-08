import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { BOOTSTRAP_ADMIN_EMAIL, db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import type {
  Categoria,
  Equipo,
  InscripcionEquipo,
  Jugador,
  Partido,
  PerfilUsuario,
  PlantelJugador,
  PublicTournamentSnapshot,
  Torneo,
  Zona,
} from '../domain/types';
import {
  isValidDni,
  isValidDorsal,
  isValidHexColor,
  isValidSlug,
  makeInscripcionId,
  makePlantelId,
  normalizeDni,
  slugify,
  validateMatchResult,
} from '../domain/validation';
import { buildSeedDataset } from '../domain/seedData';

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function fetchPublicSnapshot(): Promise<PublicTournamentSnapshot> {
  const loadCollection = async <T>(name: string, maxDocs = 250): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, name), limit(maxDocs)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, name);
    }
  };

  const [torneos, categorias, zonas, equipos, inscripciones, planteles, partidos] =
    await Promise.all([
      loadCollection<Torneo>('torneos', 100),
      loadCollection<Categoria>('categorias', 150),
      loadCollection<Zona>('zonas', 200),
      loadCollection<Equipo>('equipos', 200),
      loadCollection<InscripcionEquipo>('inscripciones_equipos', 300),
      loadCollection<PlantelJugador>('planteles_jugadores', 500),
      loadCollection<Partido>('partidos', 400),
    ]);

  return {
    torneos,
    categorias,
    zonas,
    equipos,
    inscripciones,
    planteles,
    partidos,
  };
}

export async function fetchAllJugadores(): Promise<Jugador[]> {
  const path = 'jugadores';
  try {
    const snap = await getDocs(query(collection(db, path), limit(500)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Jugador)
      .sort((a, b) => a.apellido.localeCompare(b.apellido, 'es'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function findJugadorByDni(rawDni: string): Promise<Jugador | null> {
  const dni = normalizeDni(rawDni);
  if (!isValidDni(dni)) return null;
  const path = `jugadores/${dni}`;
  try {
    const snap = await getDoc(doc(db, 'jugadores', dni));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as Jugador;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// -----------------------------------------------------------------------------
// Auth Profile & First-Admin Bootstrap
// -----------------------------------------------------------------------------
export async function resolveOrBootstrapUserProfile(
  user: User
): Promise<PerfilUsuario | null> {
  const profilePath = `perfiles_usuario/${user.uid}`;
  try {
    const existingSnap = await getDoc(doc(db, 'perfiles_usuario', user.uid));
    if (existingSnap.exists()) {
      return { id: existingSnap.id, ...existingSnap.data() } as PerfilUsuario;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  if (!user.email || !user.emailVerified) {
    return null;
  }

  const bootstrapPath = 'system_config/bootstrap';
  let bootstrapExists = false;
  try {
    const bootSnap = await getDoc(doc(db, 'system_config', 'bootstrap'));
    bootstrapExists = bootSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, bootstrapPath);
  }

  const displayName = (user.displayName || user.email.split('@')[0] || 'Administrador')
    .trim()
    .slice(0, 120);

  if (!bootstrapExists) {
    // First verified user becomes initial Admin atomically
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'system_config', 'bootstrap'), {
        firstAdminUid: user.uid,
        initialized: true,
      });
      const profileData = {
        email: user.email,
        nombre: displayName,
        rol: 'admin' as const,
        equipo_id: null,
        activo: true,
      };
      batch.set(doc(db, 'perfiles_usuario', user.uid), profileData);
      await batch.commit();
      return { id: user.uid, ...profileData };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
  }

  if (user.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    try {
      const profileData = {
        email: user.email,
        nombre: displayName,
        rol: 'admin' as const,
        equipo_id: null,
        activo: true,
      };
      await setDoc(doc(db, 'perfiles_usuario', user.uid), profileData);
      return { id: user.uid, ...profileData };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
  }

  return null;
}

// -----------------------------------------------------------------------------
// CRUD: Torneos, Categorías, Zonas
// -----------------------------------------------------------------------------
export async function saveTorneo(
  input: Omit<Torneo, 'id'> & { id?: string },
  existingTorneos: Torneo[]
): Promise<string> {
  const cleanNombre = input.nombre.trim().slice(0, 120);
  const cleanSlug = slugify(input.slug || cleanNombre);
  if (cleanNombre.length < 2) {
    throw new Error('El nombre del torneo debe tener al menos 2 caracteres.');
  }
  if (!isValidSlug(cleanSlug)) {
    throw new Error('El slug debe tener entre 2 y 80 caracteres (letras minúsculas, números y guiones).');
  }

  const duplicateSlug = existingTorneos.find(
    (t) => t.slug === cleanSlug && t.id !== input.id
  );
  if (duplicateSlug) {
    throw new Error(`Ya existe un torneo con el slug "${cleanSlug}". Elegí otro identificador único.`);
  }

  const id = input.id || generateId('torneo');
  const payload = {
    nombre: cleanNombre,
    slug: cleanSlug,
    fecha_inicio: input.fecha_inicio,
    fecha_fin: input.fecha_fin,
    fecha_limite_lista: input.fecha_limite_lista ? input.fecha_limite_lista.slice(0, 40) : null,
    estado: input.estado,
    pts_victoria: Math.max(0, Math.min(10, Math.trunc(input.pts_victoria))),
    pts_derrota: Math.max(0, Math.min(10, Math.trunc(input.pts_derrota))),
    pts_wo: Math.max(0, Math.min(10, Math.trunc(input.pts_wo))),
    logo_url: input.logo_url?.trim() ? input.logo_url.trim().slice(0, 500) : null,
  };

  const path = `torneos/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'torneos', id), payload);
    } else {
      await setDoc(doc(db, 'torneos', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteTorneo(torneoId: string): Promise<void> {
  const path = `torneos/${torneoId}`;
  try {
    await deleteDoc(doc(db, 'torneos', torneoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCategoria(
  input: Omit<Categoria, 'id'> & { id?: string }
): Promise<string> {
  const nombre = input.nombre.trim().slice(0, 80);
  if (nombre.length < 2) {
    throw new Error('El nombre de la categoría debe tener al menos 2 caracteres.');
  }
  const id = input.id || generateId('cat');
  const path = `categorias/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'categorias', id), {
        nombre,
        formato: input.formato,
      });
    } else {
      await setDoc(doc(db, 'categorias', id), {
        torneo_id: input.torneo_id,
        nombre,
        formato: input.formato,
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategoria(categoriaId: string): Promise<void> {
  const path = `categorias/${categoriaId}`;
  try {
    await deleteDoc(doc(db, 'categorias', categoriaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveZona(
  input: Omit<Zona, 'id'> & { id?: string }
): Promise<string> {
  const nombre = input.nombre.trim().slice(0, 60);
  if (nombre.length < 1) {
    throw new Error('Ingresá un nombre para la zona.');
  }
  const id = input.id || generateId('zona');
  const path = `zonas/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'zonas', id), { nombre });
    } else {
      await setDoc(doc(db, 'zonas', id), {
        categoria_id: input.categoria_id,
        nombre,
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteZona(zonaId: string): Promise<void> {
  const path = `zonas/${zonaId}`;
  try {
    await deleteDoc(doc(db, 'zonas', zonaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// CRUD: Equipos, Inscripciones, Jugadores y Planteles
// -----------------------------------------------------------------------------
export async function saveEquipo(
  input: Omit<Equipo, 'id'> & { id?: string }
): Promise<string> {
  const nombre = input.nombre.trim().slice(0, 100);
  const nombre_corto = input.nombre_corto.trim().toUpperCase().slice(0, 10);
  const color_primario = input.color_primario.trim();

  if (nombre.length < 2) {
    throw new Error('El nombre del equipo debe tener al menos 2 caracteres.');
  }
  if (nombre_corto.length < 2) {
    throw new Error('El nombre corto debe tener entre 2 y 10 caracteres.');
  }
  if (!isValidHexColor(color_primario)) {
    throw new Error('Seleccioná un color primario hexadecimal válido (#RRGGBB).');
  }

  const id = input.id || generateId('eq');
  const payload = {
    nombre,
    nombre_corto,
    escudo_url: input.escudo_url?.trim() ? input.escudo_url.trim().slice(0, 500) : null,
    color_primario,
  };
  const path = `equipos/${id}`;
  try {
    if (input.id) {
      await updateDoc(doc(db, 'equipos', id), payload);
    } else {
      await setDoc(doc(db, 'equipos', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteEquipo(equipoId: string): Promise<void> {
  const path = `equipos/${equipoId}`;
  try {
    await deleteDoc(doc(db, 'equipos', equipoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveInscripcionEquipo(input: {
  categoria_id: string;
  zona_id: string | null;
  equipo_id: string;
  estado: InscripcionEquipo['estado'];
  monto_inscripcion_pactado?: number;
  isUpdate?: boolean;
}): Promise<string> {
  const id = makeInscripcionId(input.categoria_id, input.equipo_id);
  const path = `inscripciones_equipos/${id}`;
  try {
    if (input.isUpdate) {
      await updateDoc(doc(db, 'inscripciones_equipos', id), {
        zona_id: input.zona_id || null,
        estado: input.estado,
        monto_inscripcion_pactado: input.monto_inscripcion_pactado ?? 0,
      });
    } else {
      const existingSnap = await getDoc(doc(db, 'inscripciones_equipos', id));
      if (existingSnap.exists()) {
        throw new Error('Este equipo ya se encuentra inscripto en la categoría seleccionada.');
      }
      await setDoc(doc(db, 'inscripciones_equipos', id), {
        categoria_id: input.categoria_id,
        zona_id: input.zona_id || null,
        equipo_id: input.equipo_id,
        estado: input.estado,
        monto_inscripcion_pactado: input.monto_inscripcion_pactado ?? 0,
      });
    }
    return id;
  } catch (error) {
    if (error instanceof Error && error.message.includes('ya se encuentra inscripto')) {
      throw error;
    }
    handleFirestoreError(error, input.isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteInscripcionEquipo(inscripcionId: string): Promise<void> {
  const path = `inscripciones_equipos/${inscripcionId}`;
  try {
    await deleteDoc(doc(db, 'inscripciones_equipos', inscripcionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveJugadorGlobal(input: {
  dni: string;
  nombre: string;
  apellido: string;
  fecha_nacimiento: string;
  telefono: string | null;
}): Promise<Jugador> {
  const dni = normalizeDni(input.dni);
  if (!isValidDni(dni)) {
    throw new Error('El DNI debe contener entre 6 y 12 dígitos numéricos.');
  }
  const nombre = input.nombre.trim().slice(0, 80);
  const apellido = input.apellido.trim().slice(0, 80);
  if (!nombre || !apellido) {
    throw new Error('Ingresá nombre y apellido del jugador.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fecha_nacimiento)) {
    throw new Error('Ingresá una fecha de nacimiento válida.');
  }

  const payload = {
    dni,
    nombre,
    apellido,
    fecha_nacimiento: input.fecha_nacimiento,
    telefono: input.telefono?.trim() ? input.telefono.trim().slice(0, 30) : null,
  };

  const path = `jugadores/${dni}`;
  try {
    const existingSnap = await getDoc(doc(db, 'jugadores', dni));
    const batch = writeBatch(db);
    if (existingSnap.exists()) {
      batch.update(doc(db, 'jugadores', dni), {
        nombre: payload.nombre,
        apellido: payload.apellido,
        fecha_nacimiento: payload.fecha_nacimiento,
        telefono: payload.telefono,
      });
      // Sync public display name across all existing roster entries for this player
      const rosterSnap = await getDocs(
        query(collection(db, 'planteles_jugadores'), where('jugador_id', '==', dni), limit(100))
      );
      rosterSnap.docs.forEach((d) => {
        batch.update(d.ref, {
          jugador_nombre: payload.nombre,
          jugador_apellido: payload.apellido,
        });
      });
    } else {
      batch.set(doc(db, 'jugadores', dni), payload);
    }
    await batch.commit();
    return { id: dni, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function addOrUpdatePlantelJugador(params: {
  categoria_id: string;
  inscripcion_equipo_id: string;
  jugador: {
    dni: string;
    nombre: string;
    apellido: string;
    fecha_nacimiento: string;
    telefono: string | null;
  };
  dorsal: number;
  es_confederado: boolean;
  habilitado: boolean;
  isEdit?: boolean;
}): Promise<string> {
  const dni = normalizeDni(params.jugador.dni);
  if (!isValidDni(dni)) {
    throw new Error('El DNI debe contener entre 6 y 12 dígitos numéricos.');
  }
  if (!isValidDorsal(params.dorsal)) {
    throw new Error('El dorsal debe ser un número entero entre 0 y 99.');
  }

  const plantelId = makePlantelId(params.categoria_id, dni);
  const plantelRef = doc(db, 'planteles_jugadores', plantelId);

  if (!params.isEdit) {
    try {
      const existingPlantel = await getDoc(plantelRef);
      if (existingPlantel.exists()) {
        const existingData = existingPlantel.data() as Omit<PlantelJugador, 'id'>;
        if (existingData.inscripcion_equipo_id !== params.inscripcion_equipo_id) {
          throw new Error(
            'Conflicto de DNI: este jugador ya está inscripto en otro equipo de esta misma categoría.'
          );
        }
        throw new Error('Este jugador ya figura en el plantel de este equipo.');
      }
    } catch (error) {
      if (error instanceof Error && (error.message.includes('Conflicto de DNI') || error.message.includes('ya figura'))) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `planteles_jugadores/${plantelId}`);
    }
  }

  // Ensure global player exists or is updated
  const savedJugador = await saveJugadorGlobal({
    ...params.jugador,
    dni,
  });

  const plantelPayload = {
    inscripcion_equipo_id: params.inscripcion_equipo_id,
    categoria_id: params.categoria_id,
    jugador_id: dni,
    jugador_nombre: savedJugador.nombre,
    jugador_apellido: savedJugador.apellido,
    dorsal: params.dorsal,
    es_confederado: params.es_confederado,
    habilitado: params.habilitado,
  };

  try {
    if (params.isEdit) {
      await updateDoc(plantelRef, {
        jugador_nombre: plantelPayload.jugador_nombre,
        jugador_apellido: plantelPayload.jugador_apellido,
        dorsal: plantelPayload.dorsal,
        es_confederado: plantelPayload.es_confederado,
        habilitado: plantelPayload.habilitado,
      });
    } else {
      await setDoc(plantelRef, plantelPayload);
    }
    return plantelId;
  } catch (error) {
    handleFirestoreError(
      error,
      params.isEdit ? OperationType.UPDATE : OperationType.CREATE,
      `planteles_jugadores/${plantelId}`
    );
  }
}

export async function removePlantelJugador(plantelId: string): Promise<void> {
  const path = `planteles_jugadores/${plantelId}`;
  try {
    await deleteDoc(doc(db, 'planteles_jugadores', plantelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// CRUD: Partidos (Fixture y Carga de Resultados)
// -----------------------------------------------------------------------------
export async function savePartido(
  input: Omit<Partido, 'id'> & { id?: string }
): Promise<string> {
  if (input.local_id === input.visitante_id) {
    throw new Error('El equipo local y el visitante deben ser distintos.');
  }
  const cancha = input.cancha.trim().slice(0, 80);
  if (!cancha) {
    throw new Error('Indicá la cancha donde se juega el partido.');
  }
  if (!Number.isInteger(input.numero_fecha) || input.numero_fecha < 1) {
    throw new Error('El número de fecha debe ser un entero mayor o igual a 1.');
  }

  const scoreValidation = validateMatchResult({
    estado: input.estado,
    puntos_local: input.puntos_local,
    puntos_visitante: input.puntos_visitante,
    parciales_json: input.parciales_json,
  });
  if (!scoreValidation.valid) {
    throw new Error(scoreValidation.error || 'Resultado inválido.');
  }

  const id = input.id || generateId('partido');
  const payload = {
    categoria_id: input.categoria_id,
    zona_id: input.zona_id || null,
    fase: input.fase,
    numero_fecha: input.numero_fecha,
    orden_llave: input.orden_llave ?? null,
    local_id: input.local_id,
    visitante_id: input.visitante_id,
    fecha_hora: input.fecha_hora,
    cancha,
    estado: input.estado,
    puntos_local:
      input.estado === 'programado' || input.estado === 'postergado'
        ? null
        : input.puntos_local,
    puntos_visitante:
      input.estado === 'programado' || input.estado === 'postergado'
        ? null
        : input.puntos_visitante,
    parciales_json:
      input.estado === 'programado' || input.estado === 'postergado'
        ? null
        : input.parciales_json,
    cuarto_actual: input.cuarto_actual ?? 1,
    faltas_equipo_local: input.faltas_equipo_local ?? 0,
    faltas_equipo_visitante: input.faltas_equipo_visitante ?? 0,
    tiempos_muertos_local: input.tiempos_muertos_local ?? 0,
    tiempos_muertos_visitante: input.tiempos_muertos_visitante ?? 0,
  };

  const path = `partidos/${id}`;
  try {
    if (input.id) {
      const { categoria_id: _immutable, ...updatable } = payload;
      void _immutable;
      await updateDoc(doc(db, 'partidos', id), updatable);
    } else {
      await setDoc(doc(db, 'partidos', id), payload);
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deletePartido(partidoId: string): Promise<void> {
  const path = `partidos/${partidoId}`;
  try {
    await deleteDoc(doc(db, 'partidos', partidoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Idempotent Seed Loader (SEED_DATA.md)
// -----------------------------------------------------------------------------
export async function seedDatabaseFromSpec(): Promise<{
  torneos: number;
  equipos: number;
  jugadores: number;
  partidos: number;
}> {
  const seed = buildSeedDataset();
  const batch = writeBatch(db);

  for (const t of seed.torneos) {
    const { id, ...data } = t;
    batch.set(doc(db, 'torneos', id), data);
  }
  for (const c of seed.categorias) {
    const { id, ...data } = c;
    batch.set(doc(db, 'categorias', id), data);
  }
  for (const z of seed.zonas) {
    const { id, ...data } = z;
    batch.set(doc(db, 'zonas', id), data);
  }
  for (const e of seed.equipos) {
    const { id, ...data } = e;
    batch.set(doc(db, 'equipos', id), data);
  }
  for (const ins of seed.inscripciones) {
    const { id, ...data } = ins;
    batch.set(doc(db, 'inscripciones_equipos', id), data);
  }
  for (const j of seed.jugadores) {
    const { id, ...data } = j;
    batch.set(doc(db, 'jugadores', id), data);
  }
  for (const p of seed.planteles) {
    const { id, ...data } = p;
    batch.set(doc(db, 'planteles_jugadores', id), data);
  }
  for (const m of seed.partidos) {
    const { id, ...data } = m;
    batch.set(doc(db, 'partidos', id), data);
  }

  try {
    await batch.commit();
    return {
      torneos: seed.torneos.length,
      equipos: seed.equipos.length,
      jugadores: seed.jugadores.length,
      partidos: seed.partidos.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_batch');
  }
}
