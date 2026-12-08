import {
  Timestamp,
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
  EstadisticaPartido,
  InscripcionEquipo,
  InvitacionDelegado,
  Jugador,
  Partido,
  PerfilUsuario,
  PlantelJugador,
  PlantelJugadorPrivado,
  PublicTournamentSnapshot,
  Torneo,
  Zona,
} from '../domain/types';
import {
  deriveJugadorIdFromDni,
  formatNombreCompleto,
  isSafeHttpUrl,
  isValidDni,
  isValidDorsal,
  isValidEmailKey,
  isValidHexColor,
  isValidJugadorId,
  isValidSlug,
  makeInscripcionId,
  makePlantelId,
  normalizeDni,
  normalizeEmailKey,
  slugify,
  validateMatchResult,
} from '../domain/validation';
import { buildSeedDataset } from '../domain/seedData';
import {
  PLAYOFF_FASE_CONFIG,
  isPlayoffFase,
  isValidOrdenLlave,
  makePlayoffPartidoId,
} from '../domain/playoffs';
import {
  isValidPlayerPoints,
  makeEstadisticaPartidoId,
} from '../domain/scorers';

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function normalizeTimestampToIso(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Timestamp) {
    return raw.toDate().toISOString();
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw) {
    const candidate = (raw as { toDate?: () => Date }).toDate;
    if (typeof candidate === 'function') {
      const d = candidate.call(raw);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
  }
  if (typeof raw === 'string') {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function toFirestoreTimestampOrNull(iso: string | null | undefined): Timestamp | null {
  if (!iso || !iso.trim()) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    throw new Error('La fecha límite de lista de buena fe no es válida.');
  }
  return Timestamp.fromDate(d);
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  );
}

/**
 * Public read-only snapshot for the spectator portal.
 * NEVER reads `jugadores`, `planteles_privado`, `invitaciones_delegados`, or `perfiles_usuario`.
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

  const [rawTorneos, categorias, zonas, equipos, inscripciones, rawPlanteles, partidos] =
    await Promise.all([
      loadCollection<Omit<Torneo, 'fecha_limite_lista'> & { fecha_limite_lista?: unknown }>(
        'torneos',
        100
      ),
      loadCollection<Categoria>('categorias', 150),
      loadCollection<Zona>('zonas', 200),
      loadCollection<Equipo>('equipos', 200),
      loadCollection<InscripcionEquipo>('inscripciones_equipos', 300),
      loadCollection<
        PlantelJugador & { jugador_nombre?: string; jugador_apellido?: string }
      >('planteles_jugadores', 500),
      loadCollection<Partido>('partidos', 400),
    ]);

  const torneos: Torneo[] = rawTorneos.map((t) => ({
    ...t,
    fecha_limite_lista: normalizeTimestampToIso(t.fecha_limite_lista),
  }));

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
  const jugadorId = await deriveJugadorIdFromDni(dni);
  const path = `jugadores/${jugadorId}`;
  try {
    const snap = await getDoc(doc(db, 'jugadores', jugadorId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as Jugador;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Team-scoped private roster fetch for active delegates (and Admin).
 * Always includes `where('equipo_id', '==', equipoId)` so Firestore Rules enforce
 * team isolation on `list` queries without ever opening `jugadores`.
 */
export async function fetchPlantelesPrivadoForEquipo(
  equipoId: string
): Promise<PlantelJugadorPrivado[]> {
  const path = 'planteles_privado';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('equipo_id', '==', equipoId), limit(300))
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PlantelJugadorPrivado);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// -----------------------------------------------------------------------------
// Auth Profile, Controlled First-Admin Bootstrap & Delegate Invite Onboarding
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

  // 1) Controlled one-time bootstrap for the first administrator account.
  if (isBootstrapAdminEmail(user.email)) {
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

  // 2) Invited delegate first-login onboarding via `invitaciones_delegados/{email_lower}`.
  const emailKey = normalizeEmailKey(user.email);
  if (!isValidEmailKey(emailKey)) {
    return null;
  }

  const invitePath = `invitaciones_delegados/${emailKey}`;
  let invite: Omit<InvitacionDelegado, 'id'> | null = null;
  try {
    const inviteSnap = await getDoc(doc(db, 'invitaciones_delegados', emailKey));
    if (inviteSnap.exists()) {
      invite = inviteSnap.data() as Omit<InvitacionDelegado, 'id'>;
    }
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, invitePath);
  }

  if (!invite || !invite.activo || !invite.equipo_id) {
    return null;
  }

  const displayName = (user.displayName || emailKey.split('@')[0] || 'Delegado')
    .trim()
    .slice(0, 120);

  const delegateProfile = {
    email: emailKey,
    nombre: displayName,
    rol: 'delegado' as const,
    equipo_id: invite.equipo_id,
    activo: true,
  };

  try {
    await setDoc(doc(db, 'perfiles_usuario', user.uid), delegateProfile);
    return { id: user.uid, ...delegateProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, profilePath);
  }
}

// -----------------------------------------------------------------------------
// Admin CRUD: Delegados e Invitaciones
// -----------------------------------------------------------------------------
export async function fetchInvitacionesDelegados(): Promise<InvitacionDelegado[]> {
  const path = 'invitaciones_delegados';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as InvitacionDelegado)
      .sort((a, b) => a.email.localeCompare(b.email, 'es'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDelegadoPerfiles(): Promise<PerfilUsuario[]> {
  const path = 'perfiles_usuario';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('rol', '==', 'delegado'), limit(200))
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as PerfilUsuario)
      .sort((a, b) => a.email.localeCompare(b.email, 'es'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveInvitacionDelegado(input: {
  email: string;
  equipo_id: string;
  activo: boolean;
  adminUid: string;
  existingPerfilUid?: string | null;
}): Promise<string> {
  const emailKey = normalizeEmailKey(input.email);
  if (!isValidEmailKey(emailKey)) {
    throw new Error('Ingresá un correo electrónico de Google válido (ej. delegado@gmail.com).');
  }
  if (!input.equipo_id) {
    throw new Error('Seleccioná el equipo asignado al delegado.');
  }

  const inviteRef = doc(db, 'invitaciones_delegados', emailKey);
  const path = `invitaciones_delegados/${emailKey}`;

  try {
    const existingInvite = await getDoc(inviteRef);
    const batch = writeBatch(db);

    if (existingInvite.exists()) {
      batch.update(inviteRef, {
        equipo_id: input.equipo_id,
        activo: input.activo,
      });
    } else {
      batch.set(inviteRef, {
        email: emailKey,
        equipo_id: input.equipo_id,
        activo: input.activo,
        creado_por: input.adminUid,
      });
    }

    if (input.existingPerfilUid) {
      batch.update(doc(db, 'perfiles_usuario', input.existingPerfilUid), {
        equipo_id: input.equipo_id,
        activo: input.activo,
      });
    }

    await batch.commit();
    return emailKey;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateDelegadoPerfil(input: {
  uid: string;
  email: string;
  equipo_id: string;
  activo: boolean;
  hasInvite: boolean;
}): Promise<void> {
  const path = `perfiles_usuario/${input.uid}`;
  const emailKey = normalizeEmailKey(input.email);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'perfiles_usuario', input.uid), {
      equipo_id: input.equipo_id,
      activo: input.activo,
    });
    if (input.hasInvite && isValidEmailKey(emailKey)) {
      batch.update(doc(db, 'invitaciones_delegados', emailKey), {
        equipo_id: input.equipo_id,
        activo: input.activo,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInvitacionDelegado(
  emailKey: string,
  existingPerfilUid?: string | null
): Promise<void> {
  const cleanKey = normalizeEmailKey(emailKey);
  const path = `invitaciones_delegados/${cleanKey}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'invitaciones_delegados', cleanKey));
    if (existingPerfilUid) {
      batch.update(doc(db, 'perfiles_usuario', existingPerfilUid), {
        activo: false,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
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
    throw new Error(
      'El slug debe tener entre 2 y 80 caracteres (letras minúsculas, números y guiones).'
    );
  }
  if (!isSafeHttpUrl(input.logo_url)) {
    throw new Error('La URL del logo debe comenzar con https:// o http://.');
  }

  const duplicateSlug = existingTorneos.find(
    (t) => t.slug === cleanSlug && t.id !== input.id
  );
  if (duplicateSlug) {
    throw new Error(
      `Ya existe un torneo con el slug "${cleanSlug}". Elegí otro identificador único.`
    );
  }

  const id = input.id || generateId('torneo');
  const payload = {
    nombre: cleanNombre,
    slug: cleanSlug,
    fecha_inicio: input.fecha_inicio,
    fecha_fin: input.fecha_fin,
    fecha_limite_lista: toFirestoreTimestampOrNull(input.fecha_limite_lista),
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

async function syncPlayerDetailsAcrossRostersAdmin(
  jugadorId: string,
  details: {
    nombre_completo: string;
    nombre: string;
    apellido: string;
    fecha_nacimiento: string;
    telefono: string | null;
  },
  excludePlantelId?: string
): Promise<void> {
  const [rosterSnap, privSnap] = await Promise.all([
    getDocs(
      query(collection(db, 'planteles_jugadores'), where('jugador_id', '==', jugadorId), limit(100))
    ),
    getDocs(
      query(collection(db, 'planteles_privado'), where('jugador_id', '==', jugadorId), limit(100))
    ),
  ]);

  const toUpdatePublic = rosterSnap.docs.filter((d) => d.id !== excludePlantelId);
  const toUpdatePriv = privSnap.docs.filter((d) => d.id !== excludePlantelId);
  if (toUpdatePublic.length === 0 && toUpdatePriv.length === 0) return;

  const batch = writeBatch(db);
  toUpdatePublic.forEach((d) => {
    batch.update(d.ref, { nombre_completo: details.nombre_completo });
  });
  toUpdatePriv.forEach((d) => {
    batch.update(d.ref, {
      nombre: details.nombre,
      apellido: details.apellido,
      fecha_nacimiento: details.fecha_nacimiento,
      telefono: details.telefono,
    });
  });
  await batch.commit();
}

/**
 * Admin roster mutation.
 * Atomically enforces UNIQUE(categoria_id, dni) using `${categoria_id}__${jugadorId}`
 * (where `jugadorId` is PBKDF2-HMAC-SHA256 derived `jug_<20-hex>`) and maintains
 * `jugadores`, `planteles_jugadores`, and `planteles_privado` in lockstep.
 */
export async function addOrUpdatePlantelJugador(params: {
  categoria_id: string;
  inscripcion_equipo_id: string;
  equipo_id: string;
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

  const jugadorId = await deriveJugadorIdFromDni(dni);
  const plantelId = makePlantelId(params.categoria_id, jugadorId);
  const nombreCompleto = formatNombreCompleto(nombre, apellido);

  const jugadorRef = doc(db, 'jugadores', jugadorId);
  const plantelRef = doc(db, 'planteles_jugadores', plantelId);
  const privadoRef = doc(db, 'planteles_privado', plantelId);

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
      const [plantelSnap, privadoSnap, jugadorSnap] = await Promise.all([
        tx.get(plantelRef),
        tx.get(privadoRef),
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

      if (privadoSnap.exists()) {
        tx.update(privadoRef, {
          nombre: jugadorPayload.nombre,
          apellido: jugadorPayload.apellido,
          fecha_nacimiento: jugadorPayload.fecha_nacimiento,
          telefono: jugadorPayload.telefono,
        });
      } else {
        tx.set(privadoRef, {
          inscripcion_equipo_id: params.inscripcion_equipo_id,
          categoria_id: params.categoria_id,
          equipo_id: params.equipo_id,
          jugador_id: jugadorId,
          dni,
          nombre: jugadorPayload.nombre,
          apellido: jugadorPayload.apellido,
          fecha_nacimiento: jugadorPayload.fecha_nacimiento,
          telefono: jugadorPayload.telefono,
        });
      }
    });

    if (playerExisted) {
      await syncPlayerDetailsAcrossRostersAdmin(
        jugadorId,
        {
          nombre_completo: nombreCompleto,
          nombre: jugadorPayload.nombre,
          apellido: jugadorPayload.apellido,
          fecha_nacimiento: jugadorPayload.fecha_nacimiento,
          telefono: jugadorPayload.telefono,
        },
        plantelId
      );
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

/**
 * Delegate-safe roster mutation.
 * NEVER reads `jugadores` (which is strictly Admin-only in Firestore Rules).
 * - On create: attempts Transaction 1 creating `jugadores/{id}` + `planteles_jugadores` +
 *   `planteles_privado`. If `jugadores/{id}` already exists globally (another category/tournament),
 *   Firestore rejects the implicit update on `jugadores`, and Transaction 2 atomically writes
 *   ONLY `planteles_jugadores` + `planteles_privado` (validated by `exists(jugadores/{id})`).
 * - On edit: updates ONLY `planteles_jugadores` (`nombre_completo`, `dorsal`, `es_confederado`)
 *   and `planteles_privado` (`nombre`, `apellido`, `fecha_nacimiento`, `telefono`).
 */
export async function delegateAddOrUpdatePlantelJugador(params: {
  categoria_id: string;
  inscripcion_equipo_id: string;
  equipo_id: string;
  jugador: {
    dni: string;
    nombre: string;
    apellido: string;
    fecha_nacimiento: string;
    telefono: string | null;
  };
  dorsal: number;
  es_confederado: boolean;
  isEdit?: boolean;
  existingJugadorId?: string;
  hasPrivateDoc?: boolean;
  equipoNombreByInscripcion?: Record<string, string>;
}): Promise<string> {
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

  const dni = normalizeDni(params.jugador.dni);
  if (!params.isEdit && !isValidDni(dni)) {
    throw new Error('El DNI debe contener entre 6 y 12 dígitos numéricos.');
  }

  const jugadorId =
    params.isEdit && params.existingJugadorId
      ? params.existingJugadorId
      : await deriveJugadorIdFromDni(dni);
  const plantelId = makePlantelId(params.categoria_id, jugadorId);
  const nombreCompleto = formatNombreCompleto(nombre, apellido);
  const telefono = params.jugador.telefono?.trim()
    ? params.jugador.telefono.trim().slice(0, 30)
    : null;

  const jugadorRef = doc(db, 'jugadores', jugadorId);
  const plantelRef = doc(db, 'planteles_jugadores', plantelId);
  const privadoRef = doc(db, 'planteles_privado', plantelId);

  if (params.isEdit) {
    try {
      await runTransaction(db, async (tx) => {
        const plantelSnap = await tx.get(plantelRef);
        if (!plantelSnap.exists()) {
          throw new Error('No se encontró el jugador en tu plantel.');
        }
        const existing = plantelSnap.data() as Omit<PlantelJugador, 'id'>;
        if (existing.inscripcion_equipo_id !== params.inscripcion_equipo_id) {
          throw new Error('No podés editar jugadores de otro equipo.');
        }

        tx.update(plantelRef, {
          nombre_completo: nombreCompleto,
          dorsal: params.dorsal,
          es_confederado: params.es_confederado,
        });

        if (params.hasPrivateDoc) {
          tx.update(privadoRef, {
            nombre,
            apellido,
            fecha_nacimiento: params.jugador.fecha_nacimiento,
            telefono,
          });
        } else if (isValidDni(dni)) {
          tx.set(privadoRef, {
            inscripcion_equipo_id: params.inscripcion_equipo_id,
            categoria_id: params.categoria_id,
            equipo_id: params.equipo_id,
            jugador_id: jugadorId,
            dni,
            nombre,
            apellido,
            fecha_nacimiento: params.jugador.fecha_nacimiento,
            telefono,
          });
        }
      });
      return plantelId;
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        throw new Error(
          'No se pudo guardar: el plazo de lista de buena fe ya venció o tu delegación no está habilitada para este equipo.'
        );
      }
      if (error instanceof Error && (error.message.includes('No se encontró') || error.message.includes('otro equipo'))) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `planteles_jugadores/${plantelId}`);
    }
  }

  const runCreateTx = async (includeJugadorCreate: boolean) => {
    await runTransaction(db, async (tx) => {
      const plantelSnap = await tx.get(plantelRef);
      if (plantelSnap.exists()) {
        const existing = plantelSnap.data() as Omit<PlantelJugador, 'id'>;
        if (existing.inscripcion_equipo_id !== params.inscripcion_equipo_id) {
          const conflictTeam =
            params.equipoNombreByInscripcion?.[existing.inscripcion_equipo_id] ?? 'otro equipo';
          throw new Error(
            `Conflicto de DNI: el DNI ${dni} ya está inscripto en ${conflictTeam} en esta misma categoría.`
          );
        }
        throw new Error(`Este jugador (DNI ${dni}) ya figura en el plantel de tu equipo.`);
      }

      if (includeJugadorCreate) {
        tx.set(jugadorRef, {
          dni,
          nombre,
          apellido,
          fecha_nacimiento: params.jugador.fecha_nacimiento,
          telefono,
        });
      }

      tx.set(plantelRef, {
        inscripcion_equipo_id: params.inscripcion_equipo_id,
        categoria_id: params.categoria_id,
        jugador_id: jugadorId,
        nombre_completo: nombreCompleto,
        dorsal: params.dorsal,
        es_confederado: params.es_confederado,
        habilitado: true,
      });

      tx.set(privadoRef, {
        inscripcion_equipo_id: params.inscripcion_equipo_id,
        categoria_id: params.categoria_id,
        equipo_id: params.equipo_id,
        jugador_id: jugadorId,
        dni,
        nombre,
        apellido,
        fecha_nacimiento: params.jugador.fecha_nacimiento,
        telefono,
      });
    });
  };

  try {
    await runCreateTx(true);
    return plantelId;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Conflicto de DNI') ||
        error.message.includes('ya figura en el plantel'))
    ) {
      throw error;
    }

    // If `jugadores/{jugadorId}` already existed in the global registry (from another
    // category/tournament), delegates cannot update it; retry reusing it without reading PII.
    if (isPermissionDeniedError(error)) {
      try {
        await runCreateTx(false);
        return plantelId;
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          (retryError.message.includes('Conflicto de DNI') ||
            retryError.message.includes('ya figura en el plantel'))
        ) {
          throw retryError;
        }
        if (isPermissionDeniedError(retryError)) {
          throw new Error(
            'No se pudo inscribir al jugador: verificá que el plazo de la lista de buena fe siga abierto y que tu cuenta de delegado esté activa.'
          );
        }
        handleFirestoreError(retryError, OperationType.CREATE, `planteles_jugadores/${plantelId}`);
      }
    }

    handleFirestoreError(error, OperationType.CREATE, `planteles_jugadores/${plantelId}`);
  }
}

export async function removePlantelJugador(
  plantelId: string,
  options?: { deletePrivateMirror?: boolean }
): Promise<void> {
  const path = `planteles_jugadores/${plantelId}`;
  const shouldDeletePrivate = options?.deletePrivateMirror ?? true;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'planteles_jugadores', plantelId));
    if (shouldDeletePrivate) {
      batch.delete(doc(db, 'planteles_privado', plantelId));
    }
    await batch.commit();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error(
        'No se pudo quitar al jugador: el plazo de la lista de buena fe ya venció o no tenés permisos.'
      );
    }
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
  if (!isValidOrdenLlave(input.fase, input.orden_llave)) {
    throw new Error(
      isPlayoffFase(input.fase)
        ? `Seleccioná un orden de llave válido (1 a ${PLAYOFF_FASE_CONFIG[input.fase].maxSlots}) para ${PLAYOFF_FASE_CONFIG[input.fase].label}.`
        : 'Los partidos de fase regular no deben tener orden de llave.'
    );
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

  const playoffFase = isPlayoffFase(input.fase) ? input.fase : null;
  const targetId = playoffFase
    ? makePlayoffPartidoId(input.categoria_id, playoffFase, input.orden_llave!)
    : input.id || generateId('partido');

  const payload = {
    categoria_id: input.categoria_id,
    zona_id: playoffFase ? null : input.zona_id || null,
    fase: input.fase,
    numero_fecha: input.numero_fecha,
    orden_llave: playoffFase ? input.orden_llave! : null,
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

  const slotConflictMessage = playoffFase
    ? PLAYOFF_FASE_CONFIG[playoffFase].maxSlots === 1
      ? `Ya existe un partido cargado para ${PLAYOFF_FASE_CONFIG[playoffFase].label} en esta categoría.`
      : `Ya existe un partido cargado para ${PLAYOFF_FASE_CONFIG[playoffFase].label} · Llave #${input.orden_llave} en esta categoría.`
    : '';

  const path = `partidos/${targetId}`;
  try {
    if (!input.id) {
      if (playoffFase) {
        const targetRef = doc(db, 'partidos', targetId);
        await runTransaction(db, async (tx) => {
          const existingSnap = await tx.get(targetRef);
          if (existingSnap.exists()) {
            throw new Error(slotConflictMessage);
          }
          tx.set(targetRef, payload);
        });
      } else {
        await setDoc(doc(db, 'partidos', targetId), payload);
      }
      return targetId;
    }

    // Editing an existing match: if playoff phase or orden_llave changed, move atomically
    if (playoffFase && input.id !== targetId) {
      const oldRef = doc(db, 'partidos', input.id);
      const targetRef = doc(db, 'partidos', targetId);
      await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(targetRef);
        if (existingSnap.exists()) {
          throw new Error(slotConflictMessage);
        }
        tx.set(targetRef, payload);
        tx.delete(oldRef);
      });
      return targetId;
    }

    // In-place update: omit immutable categoria_id, fase, orden_llave per Firestore Rules
    const {
      categoria_id: _immutableCat,
      fase: _immutableFase,
      orden_llave: _immutableOrden,
      ...updatable
    } = payload;
    void _immutableCat;
    void _immutableFase;
    void _immutableOrden;
    await updateDoc(doc(db, 'partidos', targetId), updatable);
    return targetId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Ya existe un partido cargado')) {
      throw error;
    }
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deletePartido(partidoId: string): Promise<void> {
  const path = `partidos/${partidoId}`;
  try {
    const statsSnap = await getDocs(
      query(collection(db, 'estadisticas_partido'), where('partido_id', '==', partidoId), limit(100))
    );
    const batch = writeBatch(db);
    statsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'partidos', partidoId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Lazy CRUD: Estadísticas de Partido (Goleadores)
// NEVER fetched during initial public portal snapshot load.
// -----------------------------------------------------------------------------
export async function fetchEstadisticasByCategoria(
  categoriaId: string
): Promise<EstadisticaPartido[]> {
  const path = 'estadisticas_partido';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('categoria_id', '==', categoriaId), limit(1000))
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EstadisticaPartido);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchEstadisticasByPartido(
  partidoId: string
): Promise<EstadisticaPartido[]> {
  const path = 'estadisticas_partido';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('partido_id', '==', partidoId), limit(100))
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EstadisticaPartido);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveEstadisticasPartido(params: {
  partidoId: string;
  categoriaId: string;
  entries: Array<{ jugador_id: string; equipo_id: string; puntos: number }>;
  existingStats: EstadisticaPartido[];
}): Promise<void> {
  const path = `estadisticas_partido/${params.partidoId}`;
  const existingById = new Map(params.existingStats.map((s) => [s.id, s]));
  const desiredIds = new Set<string>();
  const batch = writeBatch(db);
  let mutations = 0;

  for (const entry of params.entries) {
    if (!isValidJugadorId(entry.jugador_id)) {
      throw new Error('Identificador de jugador inválido al guardar estadísticas.');
    }
    if (!isValidPlayerPoints(entry.puntos)) {
      throw new Error('Los puntos por jugador deben ser un número entero entre 0 y 200.');
    }
    const statId = makeEstadisticaPartidoId(params.partidoId, entry.jugador_id);
    desiredIds.add(statId);
    const existing = existingById.get(statId);
    const ref = doc(db, 'estadisticas_partido', statId);

    if (!existing) {
      batch.set(ref, {
        partido_id: params.partidoId,
        categoria_id: params.categoriaId,
        jugador_id: entry.jugador_id,
        equipo_id: entry.equipo_id,
        puntos: entry.puntos,
      });
      mutations += 1;
    } else if (existing.puntos !== entry.puntos) {
      batch.update(ref, { puntos: entry.puntos });
      mutations += 1;
    }
  }

  for (const existing of params.existingStats) {
    if (!desiredIds.has(existing.id)) {
      batch.delete(doc(db, 'estadisticas_partido', existing.id));
      mutations += 1;
    }
  }

  if (mutations === 0) return;

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearEstadisticasForPartido(
  existingStats: EstadisticaPartido[]
): Promise<void> {
  if (existingStats.length === 0) return;
  const batch = writeBatch(db);
  for (const s of existingStats) {
    batch.delete(doc(db, 'estadisticas_partido', s.id));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'estadisticas_partido');
  }
}

// -----------------------------------------------------------------------------
// Automatic Privacy & Schema Migration (Admin-only)
// 1. Upgrades legacy raw-DNI or SHA-256 IDs to PBKDF2-HMAC-SHA256 `jug_<20-hex>`.
// 2. Backfills team-scoped `planteles_privado` docs for delegates.
// 3. Converts string `torneos.fecha_limite_lista` to Firestore Timestamp.
// -----------------------------------------------------------------------------
export async function migrateLegacyDniRecords(): Promise<number> {
  try {
    const [torneosSnap, inscripcionesSnap, jugadoresSnap, plantelesSnap, privadosSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'torneos'), limit(100))),
        getDocs(query(collection(db, 'inscripciones_equipos'), limit(300))),
        getDocs(query(collection(db, 'jugadores'), limit(500))),
        getDocs(query(collection(db, 'planteles_jugadores'), limit(500))),
        getDocs(query(collection(db, 'planteles_privado'), limit(500))),
      ]);

    const equipoIdByInscripcion = new Map<string, string>();
    for (const d of inscripcionesSnap.docs) {
      const ins = d.data() as Partial<InscripcionEquipo>;
      if (ins.equipo_id) {
        equipoIdByInscripcion.set(d.id, ins.equipo_id);
      }
    }

    const batch = writeBatch(db);
    let mutations = 0;

    // 1. Migrate string `fecha_limite_lista` -> Timestamp
    for (const d of torneosSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      if (typeof data.fecha_limite_lista === 'string') {
        const parsed = new Date(data.fecha_limite_lista);
        batch.update(d.ref, {
          fecha_limite_lista: Number.isNaN(parsed.getTime()) ? null : Timestamp.fromDate(parsed),
        });
        mutations += 1;
      }
    }

    // 2. Migrate jugadores IDs to PBKDF2-HMAC-SHA256
    const oldToNewJugadorId = new Map<string, string>();
    const jugadorDataByNewId = new Map<string, Omit<Jugador, 'id'>>();
    const existingJugadorIds = new Set(jugadoresSnap.docs.map((d) => d.id));

    for (const d of jugadoresSnap.docs) {
      const data = d.data() as Omit<Jugador, 'id'>;
      const cleanDni = normalizeDni(data.dni || d.id);
      if (!isValidDni(cleanDni)) continue;
      const expectedId = await deriveJugadorIdFromDni(cleanDni);
      const normalizedJugador: Omit<Jugador, 'id'> = {
        dni: cleanDni,
        nombre: data.nombre,
        apellido: data.apellido,
        fecha_nacimiento: data.fecha_nacimiento,
        telefono: data.telefono ?? null,
      };
      jugadorDataByNewId.set(expectedId, normalizedJugador);
      oldToNewJugadorId.set(d.id, expectedId);

      if (d.id !== expectedId) {
        if (!existingJugadorIds.has(expectedId)) {
          batch.set(doc(db, 'jugadores', expectedId), normalizedJugador);
          existingJugadorIds.add(expectedId);
        }
        batch.delete(d.ref);
        mutations += 1;
      }
    }

    // 3. Migrate planteles_jugadores & backfill planteles_privado
    const existingPrivadoIds = new Set(privadosSnap.docs.map((d) => d.id));
    const validPrivadoIds = new Set<string>();

    for (const d of plantelesSnap.docs) {
      const data = d.data() as Partial<PlantelJugador> & {
        jugador_nombre?: string;
        jugador_apellido?: string;
      };
      if (!data.categoria_id || !data.inscripcion_equipo_id) continue;

      const rawId = String(data.jugador_id ?? '');
      let newJugadorId = oldToNewJugadorId.get(rawId) ?? null;
      if (!newJugadorId && isValidDni(normalizeDni(rawId))) {
        newJugadorId = await deriveJugadorIdFromDni(normalizeDni(rawId));
      }
      if (!newJugadorId && isValidJugadorId(rawId)) {
        newJugadorId = rawId;
      }
      if (!newJugadorId) continue;

      const newPlantelId = makePlantelId(data.categoria_id, newJugadorId);
      const jugInfo = jugadorDataByNewId.get(newJugadorId);
      const nombreCompleto =
        data.nombre_completo ||
        (jugInfo
          ? formatNombreCompleto(jugInfo.nombre, jugInfo.apellido)
          : formatNombreCompleto(data.jugador_nombre ?? '', data.jugador_apellido ?? '')) ||
        'Jugador';

      const needsPlantelRewrite =
        d.id !== newPlantelId ||
        data.jugador_id !== newJugadorId ||
        typeof data.nombre_completo !== 'string';

      if (needsPlantelRewrite) {
        batch.set(doc(db, 'planteles_jugadores', newPlantelId), {
          inscripcion_equipo_id: data.inscripcion_equipo_id,
          categoria_id: data.categoria_id,
          jugador_id: newJugadorId,
          nombre_completo: nombreCompleto,
          dorsal: typeof data.dorsal === 'number' ? data.dorsal : 0,
          es_confederado: Boolean(data.es_confederado),
          habilitado: data.habilitado ?? true,
        });
        if (d.id !== newPlantelId) {
          batch.delete(d.ref);
        }
        mutations += 1;
      }

      const equipoId = equipoIdByInscripcion.get(data.inscripcion_equipo_id);
      if (equipoId && jugInfo) {
        validPrivadoIds.add(newPlantelId);
        if (!existingPrivadoIds.has(newPlantelId)) {
          batch.set(doc(db, 'planteles_privado', newPlantelId), {
            inscripcion_equipo_id: data.inscripcion_equipo_id,
            categoria_id: data.categoria_id,
            equipo_id: equipoId,
            jugador_id: newJugadorId,
            dni: jugInfo.dni,
            nombre: jugInfo.nombre,
            apellido: jugInfo.apellido,
            fecha_nacimiento: jugInfo.fecha_nacimiento,
            telefono: jugInfo.telefono ?? null,
          });
          existingPrivadoIds.add(newPlantelId);
          mutations += 1;
        }
      }
    }

    // Remove orphaned stale planteles_privado IDs left behind after re-hashing
    for (const d of privadosSnap.docs) {
      if (validPrivadoIds.size > 0 && !validPrivadoIds.has(d.id)) {
        const data = d.data() as Partial<PlantelJugadorPrivado>;
        if (data.jugador_id && oldToNewJugadorId.get(data.jugador_id) !== data.jugador_id) {
          batch.delete(d.ref);
          mutations += 1;
        }
      }
    }

    if (mutations === 0) {
      return 0;
    }

    await batch.commit();
    return mutations;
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
    const { id, fecha_limite_lista, ...rest } = t;
    batch.set(doc(db, 'torneos', id), {
      ...rest,
      fecha_limite_lista: toFirestoreTimestampOrNull(fecha_limite_lista),
    });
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
  for (const priv of seed.plantelesPrivado) {
    const { id, ...data } = priv;
    batch.set(doc(db, 'planteles_privado', id), data);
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
