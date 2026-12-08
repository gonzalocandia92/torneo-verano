import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, isBootstrapAdminEmail } from '../lib/firebase';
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
  formatNombreCompleto,
  isSafeHttpUrl,
  isValidDni,
  isValidDorsal,
  isValidHexColor,
  isValidJugadorId,
  isValidSlug,
  makeInscripcionId,
  makeJugadorIdFromDni,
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

/**
 * Public read-only snapshot for the spectator portal.
 * NEVER reads `jugadores` or `perfiles_usuario` (both Admin-only PII collections).
 */
export async function fetchPublicSnapshot(): Promise<PublicTournamentSnapshot> {
  const loadCollection = async <T>(name: string, maxDocs = 250): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, name), limit(maxDocs)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, name);
    }
  };

  const [torneos, categorias, zonas, equipos, inscripciones, rawPlanteles, partidos] =
    await Promise.all([
      loadCollection<Torneo>('torneos', 100),
      loadCollection<Categoria>('categorias', 150),
      loadCollection<Zona>('zonas', 200),
      loadCollection<Equipo>('equipos', 200),
      loadCollection<InscripcionEquipo>('inscripciones_equipos', 300),
      loadCollection<
        PlantelJugador & { jugador_nombre?: string; jugador_apellido?: string }
      >('planteles_jugadores', 500),
      loadCollection<Partido>('partidos', 400),
    ]);

  const planteles: PlantelJugador[] = rawPlanteles.map((p) => ({
    id: p.id,
    inscripcion_equipo_id: p.inscripcion_equipo_id,
    categoria_id: p.categoria_id,
    jugador_id: p.jugador_id,
    nombre_completo:
      p.nombre_completo ||
      formatNombreCompleto(p.jugador_nombre ?? '', p.jugador_apellido ?? ''),
    dorsal: p.dorsal,
    es_confederado: p.es_confederado,
    habilitado: p.habilitado,
  }));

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
  const jugadorId = makeJugadorIdFromDni(dni);
  const path = `jugadores/${jugadorId}`;
  try {
    const snap = await getDoc(doc(db, 'jugadores', jugadorId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as Jugador;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// -----------------------------------------------------------------------------
// Auth Profile & Controlled First-Admin Bootstrap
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

  // Only verified accounts explicitly listed in the bootstrap allowlist can initialize
  // the first admin profile. Any other Google account receives null and is denied access.
  if (!user.email || !user.emailVerified || !isBootstrapAdminEmail(user.email)) {
    return null;
  }

  const bootstrapRef = doc(db, 'system_config', 'bootstrap');
  let bootstrapData: { firstAdminUid?: string; initialized?: boolean } | null = null;
  try {
    const bootSnap = await getDoc(bootstrapRef);
    if (bootSnap.exists()) {
      bootstrapData = bootSnap.data() as { firstAdminUid?: string; initialized?: boolean };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'system_config/bootstrap');
  }

  const displayName = (user.displayName || user.email.split('@')[0] || 'Administrador')
    .trim()
    .slice(0, 120);

  const profileData = {
    email: user.email,
    nombre: displayName,
    rol: 'admin' as const,
    equipo_id: null,
    activo: true,
  };

  if (!bootstrapData) {
    try {
      const batch = writeBatch(db);
      batch.set(bootstrapRef, {
        firstAdminUid: user.uid,
        initialized: true,
      });
      batch.set(doc(db, 'perfiles_usuario', user.uid), profileData);
      await batch.commit();
      return { id: user.uid, ...profileData };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
  }

  if (bootstrapData.firstAdminUid === user.uid) {
    try {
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
  if (!isSafeHttpUrl(input.logo_url)) {
    throw new Error('La URL del logo debe comenzar con https:// o http://.');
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
// CRUD: Equipos, Inscripciones, Jugadores y Planteles (Transactional Uniqueness)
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
  if (!isSafeHttpUrl(input.escudo_url)) {
    throw new Error('La URL del escudo debe comenzar con https:// o http://.');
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
  const ref = doc(db, 'inscripciones_equipos', id);

  try {
    if (input.isUpdate) {
      await updateDoc(ref, {
        zona_id: input.zona_id || null,
        estado: input.estado,
        monto_inscripcion_pactado: input.monto_inscripcion_pactado ?? 0,
      });
    } else {
      await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(ref);
        if (existingSnap.exists()) {
          throw new Error('Este equipo ya se encuentra inscripto en la categoría seleccionada.');
        }
        tx.set(ref, {
          categoria_id: input.categoria_id,
          zona_id: input.zona_id || null,
          equipo_id: input.equipo_id,
          estado: input.estado,
          monto_inscripcion_pactado: input.monto_inscripcion_pactado ?? 0,
        });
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

async function syncPublicDisplayNameAcrossRosters(
  jugadorId: string,
  nombreCompleto: string,
  excludePlantelId?: string
): Promise<void> {
  const rosterSnap = await getDocs(
    query(collection(db, 'planteles_jugadores'), where('jugador_id', '==', jugadorId), limit(100))
  );
  const toUpdate = rosterSnap.docs.filter((d) => d.id !== excludePlantelId);
  if (toUpdate.length === 0) return;

  const batch = writeBatch(db);
  toUpdate.forEach((d) => {
    batch.update(d.ref, { nombre_completo: nombreCompleto });
  });
  await batch.commit();
}

/**
 * Atomically enforces UNIQUE(categoria_id, dni) using a deterministic document ID
 * (`${categoria_id}__${jugadorId}`, where `jugadorId` is a non-reversible SHA-256 hash of DNI)
 * inside a Firestore transaction.
 */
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
  equipoNombreByInscripcion?: Record<string, string>;
}): Promise<string> {
  const dni = normalizeDni(params.jugador.dni);
  if (!isValidDni(dni)) {
    throw new Error('El DNI debe contener entre 6 y 12 dígitos numéricos.');
  }
  const nombre = params.jugador.nombre.trim().slice(0, 80);
  const apellido = params.jugador.apellido.trim().slice(0, 80);
  if (!nombre || !apellido) {
    throw new Error('Ingresá nombre y apellido del jugador.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.jugador.fecha_nacimiento)) {
    throw new Error('Ingresá una fecha de nacimiento válida.');
  }
  if (!isValidDorsal(params.dorsal)) {
    throw new Error('El dorsal debe ser un número entero entre 0 y 99.');
  }

  const jugadorId = makeJugadorIdFromDni(dni);
  const plantelId = makePlantelId(params.categoria_id, jugadorId);
  const nombreCompleto = formatNombreCompleto(nombre, apellido);

  const jugadorRef = doc(db, 'jugadores', jugadorId);
  const plantelRef = doc(db, 'planteles_jugadores', plantelId);

  const jugadorPayload = {
    dni,
    nombre,
    apellido,
    fecha_nacimiento: params.jugador.fecha_nacimiento,
    telefono: params.jugador.telefono?.trim() ? params.jugador.telefono.trim().slice(0, 30) : null,
  };

  let playerExisted = false;

  try {
    await runTransaction(db, async (tx) => {
      const [plantelSnap, jugadorSnap] = await Promise.all([
        tx.get(plantelRef),
        tx.get(jugadorRef),
      ]);

      playerExisted = jugadorSnap.exists();

      if (!params.isEdit) {
        if (plantelSnap.exists()) {
          const existing = plantelSnap.data() as Omit<PlantelJugador, 'id'>;
          if (existing.inscripcion_equipo_id !== params.inscripcion_equipo_id) {
            const conflictTeam =
              params.equipoNombreByInscripcion?.[existing.inscripcion_equipo_id] ?? 'otro equipo';
            throw new Error(
              `Conflicto de DNI: el DNI ${dni} (${existing.nombre_completo}) ya está inscripto en ${conflictTeam} en esta misma categoría.`
            );
          }
          throw new Error(`Este jugador (DNI ${dni}) ya figura en el plantel de este equipo.`);
        }
      } else {
        if (!plantelSnap.exists()) {
          throw new Error('No se encontró la inscripción del jugador en este plantel.');
        }
        const existing = plantelSnap.data() as Omit<PlantelJugador, 'id'>;
        if (existing.inscripcion_equipo_id !== params.inscripcion_equipo_id) {
          throw new Error(
            'No se puede reasignar un jugador a otro equipo mediante edición; primero quitalo del plantel original.'
          );
        }
      }

      if (jugadorSnap.exists()) {
        tx.update(jugadorRef, {
          nombre: jugadorPayload.nombre,
          apellido: jugadorPayload.apellido,
          fecha_nacimiento: jugadorPayload.fecha_nacimiento,
          telefono: jugadorPayload.telefono,
        });
      } else {
        tx.set(jugadorRef, jugadorPayload);
      }

      if (params.isEdit) {
        tx.update(plantelRef, {
          nombre_completo: nombreCompleto,
          dorsal: params.dorsal,
          es_confederado: params.es_confederado,
          habilitado: params.habilitado,
        });
      } else {
        tx.set(plantelRef, {
          inscripcion_equipo_id: params.inscripcion_equipo_id,
          categoria_id: params.categoria_id,
          jugador_id: jugadorId,
          nombre_completo: nombreCompleto,
          dorsal: params.dorsal,
          es_confederado: params.es_confederado,
          habilitado: params.habilitado,
        });
      }
    });

    if (playerExisted) {
      await syncPublicDisplayNameAcrossRosters(jugadorId, nombreCompleto, plantelId);
    }

    return plantelId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Conflicto de DNI') ||
        error.message.includes('ya figura en el plantel') ||
        error.message.includes('No se encontró la inscripción') ||
        error.message.includes('No se puede reasignar'))
    ) {
      throw error;
    }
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
// Automatic Privacy Migration (Legacy Raw-DNI Docs -> Opaque Hash IDs)
// -----------------------------------------------------------------------------
export async function migrateLegacyDniRecords(): Promise<number> {
  try {
    const [jugadoresSnap, plantelesSnap] = await Promise.all([
      getDocs(query(collection(db, 'jugadores'), limit(500))),
      getDocs(query(collection(db, 'planteles_jugadores'), limit(500))),
    ]);

    const legacyJugadores = jugadoresSnap.docs.filter((d) => !isValidJugadorId(d.id));
    const legacyPlanteles = plantelesSnap.docs.filter((d) => {
      const data = d.data() as Record<string, unknown>;
      return (
        typeof data.jugador_id !== 'string' ||
        !isValidJugadorId(data.jugador_id) ||
        typeof data.nombre_completo !== 'string'
      );
    });

    if (legacyJugadores.length === 0 && legacyPlanteles.length === 0) {
      return 0;
    }

    const batch = writeBatch(db);
    const existingJugadorIds = new Set(jugadoresSnap.docs.map((d) => d.id));

    for (const d of legacyJugadores) {
      const data = d.data() as Omit<Jugador, 'id'>;
      const cleanDni = normalizeDni(data.dni || d.id);
      if (isValidDni(cleanDni)) {
        const newId = makeJugadorIdFromDni(cleanDni);
        if (!existingJugadorIds.has(newId)) {
          batch.set(doc(db, 'jugadores', newId), {
            dni: cleanDni,
            nombre: data.nombre,
            apellido: data.apellido,
            fecha_nacimiento: data.fecha_nacimiento,
            telefono: data.telefono ?? null,
          });
          existingJugadorIds.add(newId);
        }
      }
      batch.delete(d.ref);
    }

    for (const d of legacyPlanteles) {
      const data = d.data() as Partial<PlantelJugador> & {
        jugador_nombre?: string;
        jugador_apellido?: string;
      };
      const rawId = String(data.jugador_id ?? '');
      const newJugadorId = isValidJugadorId(rawId)
        ? rawId
        : isValidDni(normalizeDni(rawId))
          ? makeJugadorIdFromDni(rawId)
          : null;

      if (newJugadorId && data.categoria_id && data.inscripcion_equipo_id) {
        const newPlantelId = makePlantelId(data.categoria_id, newJugadorId);
        const nombreCompleto =
          data.nombre_completo ||
          formatNombreCompleto(data.jugador_nombre ?? '', data.jugador_apellido ?? '');
        batch.set(doc(db, 'planteles_jugadores', newPlantelId), {
          inscripcion_equipo_id: data.inscripcion_equipo_id,
          categoria_id: data.categoria_id,
          jugador_id: newJugadorId,
          nombre_completo: nombreCompleto || 'Jugador',
          dorsal: typeof data.dorsal === 'number' ? data.dorsal : 0,
          es_confederado: Boolean(data.es_confederado),
          habilitado: data.habilitado ?? true,
        });
      }
      batch.delete(d.ref);
    }

    await batch.commit();
    return legacyJugadores.length + legacyPlanteles.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'privacy_migration');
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
  await migrateLegacyDniRecords();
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
