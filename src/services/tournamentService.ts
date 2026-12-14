import {
  FieldPath,
  Timestamp,
  collection,
  deleteField,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, isBootstrapAdminEmail } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  PUBLIC_CACHE_KEYS,
  clearPublicCache,
  invalidatePublicCacheKey,
  readPublicCache,
  writePublicCache,
} from '../lib/publicCache';
import {
  DEFAULT_TEMA_VISUAL,
  type Categoria,
  type Equipo,
  type EstadisticaPartido,
  type InscripcionEquipo,
  type InvitacionDelegado,
  type Jugador,
  type Partido,
  type PerfilUsuario,
  type PlantelJugador,
  type PlantelJugadorPrivado,
  type PublicEquiposDoc,
  type PublicIndexDoc,
  type PublicStatLine,
  type PublicStatsDoc,
  type PublicTorneoDoc,
  type PublicTorneoSummary,
  type PublicTournamentSnapshot,
  type Torneo,
  type Zona,
} from '../domain/types';
import {
  deriveJugadorIdFromDni,
  formatNombreCompleto,
  isReservedPublicSnapshotId,
  isRosterDeadlinePassed,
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
  selectDefaultTournament,
  slugify,
  validateMatchResult,
} from '../domain/validation';
import { buildSeedDataset } from '../domain/seedData';
import {
  MAX_COPAS_PLAYOFF,
  PLAYOFF_FASE_CONFIG,
  isPlayoffFase,
  isValidCopaId,
  isValidCopaNombre,
  isValidOrdenLlave,
  makePlayoffPartidoId,
} from '../domain/playoffs';
import { isValidPlayerStatLine, makeEstadisticaPartidoId } from '../domain/scorers';
import { resolveTemaVisual } from '../domain/theme';
import {
  buildPublicEquiposMap,
  buildPublicIndexMap,
  buildPublicStatsPayload,
  buildPublicTorneoPayload,
  publicDocsToSnapshot,
  toPublicTorneoSummary,
} from '../domain/publicSnapshots';

const MAX_BATCH_OPS = 450;
const PAGINATION_PAGE_SIZE = 500;
const MAX_PUBLIC_DOC_BYTES = 900 * 1024; // 900 KB safety threshold below Firestore's 1 MiB cap

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function estimateSerializedBytes(payload: unknown): number {
  return new TextEncoder().encode(JSON.stringify(payload)).length;
}

async function fetchAllDocsPaginated(colName: string): Promise<QueryDocumentSnapshot[]> {
  const docs: QueryDocumentSnapshot[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

  for (;;) {
    const q: Query<DocumentData> = lastDoc
      ? query(
          collection(db, colName),
          orderBy(documentId()),
          startAfter(lastDoc),
          limit(PAGINATION_PAGE_SIZE)
        )
      : query(collection(db, colName), orderBy(documentId()), limit(PAGINATION_PAGE_SIZE));

    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    docs.push(...snap.docs);
    if (snap.docs.length < PAGINATION_PAGE_SIZE) {
      break;
    }
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return docs;
}

function patchCachedIndex(updater: (torneos: Record<string, PublicTorneoSummary>) => void): void {
  const cached = readPublicCache<PublicIndexDoc>(PUBLIC_CACHE_KEYS.index);
  if (!cached) return;
  const nextTorneos = { ...cached.torneos };
  updater(nextTorneos);
  writePublicCache(PUBLIC_CACHE_KEYS.index, {
    ...cached,
    torneos: nextTorneos,
    actualizado_en: new Date().toISOString(),
  });
}

function patchCachedEquipos(updater: (equipos: Record<string, Equipo>) => void): void {
  const cached = readPublicCache<PublicEquiposDoc>(PUBLIC_CACHE_KEYS.equipos);
  if (!cached) return;
  const nextEquipos = { ...cached.equipos };
  updater(nextEquipos);
  writePublicCache(PUBLIC_CACHE_KEYS.equipos, {
    ...cached,
    equipos: nextEquipos,
    actualizado_en: new Date().toISOString(),
  });
}

function patchCachedTorneoDoc(
  torneoId: string,
  updater: (docData: PublicTorneoDoc) => PublicTorneoDoc
): void {
  const key = PUBLIC_CACHE_KEYS.torneo(torneoId);
  const cached = readPublicCache<PublicTorneoDoc>(key);
  if (!cached) return;
  writePublicCache(key, {
    ...updater(cached),
    actualizado_en: new Date().toISOString(),
  });
}

/**
 * Converts Firestore Timestamp to ISO string for UI consumption (current schema).
 */
function timestampToIso(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Timestamp) {
    return raw.toDate().toISOString();
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw) {
    const fn = (raw as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      const d = fn.call(raw);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
  }
  return null;
}

/**
 * Converts ISO string from UI input to Firestore Timestamp (or null) for writes.
 */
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

function isNotFoundError(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? '';
  return code === 'not-found';
}

function normalizeTorneoRaw(
  id: string,
  raw: Record<string, unknown>
): Torneo {
  const base = raw as Omit<
    Torneo,
    'id' | 'fecha_limite_lista' | 'max_jugadores_plantel' | 'tema_visual'
  > & {
    fecha_limite_lista?: unknown;
    max_jugadores_plantel?: unknown;
    tema_visual?: Partial<Torneo['tema_visual']> | null;
  };
  return {
    ...base,
    id,
    fecha_limite_lista: timestampToIso(base.fecha_limite_lista),
    max_jugadores_plantel:
      typeof base.max_jugadores_plantel === 'number' && Number.isFinite(base.max_jugadores_plantel)
        ? Math.trunc(base.max_jugadores_plantel)
        : null,
    tema_visual: resolveTemaVisual(base.tema_visual),
  };
}

function normalizeCategoriaRaw(id: string, raw: Record<string, unknown>): Categoria {
  const base = raw as Omit<Categoria, 'id' | 'copas_playoff'> & {
    copas_playoff?: Record<string, string>;
  };
  return {
    ...base,
    id,
    copas_playoff:
      base.copas_playoff && typeof base.copas_playoff === 'object' ? base.copas_playoff : {},
  };
}

function normalizeEquipoRaw(id: string, raw: Record<string, unknown>): Equipo {
  const base = raw as Omit<Equipo, 'id' | 'descripcion'> & {
    descripcion?: unknown;
  };
  return {
    ...base,
    id,
    descripcion: typeof base.descripcion === 'string' ? base.descripcion : null,
  };
}

function normalizePartidoRaw(id: string, raw: Record<string, unknown>): Partido {
  const base = raw as Omit<Partido, 'id' | 'copa_id'> & {
    copa_id?: unknown;
  };
  return {
    ...base,
    id,
    copa_id: typeof base.copa_id === 'string' && base.copa_id ? base.copa_id : null,
  };
}

function normalizePublicStatLineRaw(raw: Partial<PublicStatLine>): PublicStatLine {
  return {
    jugador_id: raw.jugador_id ?? '',
    nombre_completo: raw.nombre_completo ?? '',
    dorsal: typeof raw.dorsal === 'number' ? raw.dorsal : 0,
    equipo_id: raw.equipo_id ?? '',
    puntos: typeof raw.puntos === 'number' ? raw.puntos : 0,
    rebotes: typeof raw.rebotes === 'number' ? raw.rebotes : 0,
    asistencias: typeof raw.asistencias === 'number' ? raw.asistencias : 0,
    robos: typeof raw.robos === 'number' ? raw.robos : 0,
    tapones: typeof raw.tapones === 'number' ? raw.tapones : 0,
    valoracion: typeof raw.valoracion === 'number' ? raw.valoracion : 0,
  };
}

function normalizeEstadisticaRaw(id: string, raw: Record<string, unknown>): EstadisticaPartido {
  const base = raw as Partial<EstadisticaPartido>;
  return {
    id,
    partido_id: base.partido_id ?? '',
    categoria_id: base.categoria_id ?? '',
    jugador_id: base.jugador_id ?? '',
    equipo_id: base.equipo_id ?? '',
    puntos: typeof base.puntos === 'number' ? base.puntos : 0,
    rebotes: typeof base.rebotes === 'number' ? base.rebotes : 0,
    asistencias: typeof base.asistencias === 'number' ? base.asistencias : 0,
    robos: typeof base.robos === 'number' ? base.robos : 0,
    tapones: typeof base.tapones === 'number' ? base.tapones : 0,
    valoracion: typeof base.valoracion === 'number' ? base.valoracion : 0,
  };
}

function deserializeTorneoDoc(raw: Record<string, unknown>, fallbackTorneoId?: string): PublicTorneoDoc {
  const rawTorneo = (raw.torneo ?? {}) as Record<string, unknown>;
  const torneoId =
    typeof rawTorneo.id === 'string' && rawTorneo.id ? rawTorneo.id : fallbackTorneoId ?? '';
  const torneo = normalizeTorneoRaw(torneoId, rawTorneo);

  const rawCats = (raw.categorias as Record<string, Record<string, unknown>>) ?? {};
  const categorias: Record<string, Categoria> = {};
  for (const [cid, c] of Object.entries(rawCats)) {
    categorias[cid] = normalizeCategoriaRaw(cid, c);
  }

  const rawPartidos = (raw.partidos as Record<string, Record<string, unknown>>) ?? {};
  const partidos: Record<string, Partido> = {};
  for (const [pid, p] of Object.entries(rawPartidos)) {
    partidos[pid] = normalizePartidoRaw(pid, p);
  }

  return {
    torneo,
    categorias,
    zonas: (raw.zonas as Record<string, Zona>) ?? {},
    inscripciones: (raw.inscripciones as Record<string, InscripcionEquipo>) ?? {},
    partidos,
    actualizado_en: timestampToIso(raw.actualizado_en),
  };
}

// -----------------------------------------------------------------------------
// Optimized Public Readers (Precomputed Map-Indexed Docs + 5-min sessionStorage)
// Public portal startup: 3 reads (_index + _equipos + active {torneoId}).
// -----------------------------------------------------------------------------
export async function fetchPublicIndex(forceRefresh = false): Promise<PublicIndexDoc | null> {
  if (!forceRefresh) {
    const cached = readPublicCache<PublicIndexDoc>(PUBLIC_CACHE_KEYS.index);
    if (cached) return cached;
  }
  const path = 'public_snapshots/_index';
  try {
    const snap = await getDoc(doc(db, 'public_snapshots', '_index'));
    if (!snap.exists()) return null;
    const raw = snap.data() as {
      torneos?: Record<string, PublicTorneoSummary>;
      actualizado_en?: unknown;
    };
    const parsed: PublicIndexDoc = {
      torneos: raw.torneos ?? {},
      actualizado_en: timestampToIso(raw.actualizado_en),
    };
    writePublicCache(PUBLIC_CACHE_KEYS.index, parsed);
    return parsed;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicEquipos(forceRefresh = false): Promise<PublicEquiposDoc | null> {
  if (!forceRefresh) {
    const cached = readPublicCache<PublicEquiposDoc>(PUBLIC_CACHE_KEYS.equipos);
    if (cached) return cached;
  }
  const path = 'public_snapshots/_equipos';
  try {
    const snap = await getDoc(doc(db, 'public_snapshots', '_equipos'));
    if (!snap.exists()) return null;
    const raw = snap.data() as {
      equipos?: Record<string, Record<string, unknown>>;
      actualizado_en?: unknown;
    };
    const normalizedEquipos: Record<string, Equipo> = {};
    for (const [eid, eq] of Object.entries(raw.equipos ?? {})) {
      normalizedEquipos[eid] = normalizeEquipoRaw(eid, eq);
    }
    const parsed: PublicEquiposDoc = {
      equipos: normalizedEquipos,
      actualizado_en: timestampToIso(raw.actualizado_en),
    };
    writePublicCache(PUBLIC_CACHE_KEYS.equipos, parsed);
    return parsed;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicTorneoDoc(
  torneoId: string,
  forceRefresh = false
): Promise<PublicTorneoDoc | null> {
  if (!torneoId || isReservedPublicSnapshotId(torneoId)) return null;
  const cacheKey = PUBLIC_CACHE_KEYS.torneo(torneoId);
  if (!forceRefresh) {
    const cached = readPublicCache<PublicTorneoDoc>(cacheKey);
    if (cached) return cached;
  }
  const path = `public_snapshots/${torneoId}`;
  try {
    const snap = await getDoc(doc(db, 'public_snapshots', torneoId));
    if (!snap.exists()) return null;
    const parsed = deserializeTorneoDoc(snap.data() as Record<string, unknown>, torneoId);
    writePublicCache(cacheKey, parsed);
    return parsed;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicStats(
  categoriaId: string,
  forceRefresh = false
): Promise<PublicStatsDoc | null> {
  if (!categoriaId) return null;
  const cacheKey = PUBLIC_CACHE_KEYS.stats(categoriaId);
  if (!forceRefresh) {
    const cached = readPublicCache<PublicStatsDoc>(cacheKey);
    if (cached) return cached;
  }
  const path = `public_stats/${categoriaId}`;
  try {
    const snap = await getDoc(doc(db, 'public_stats', categoriaId));
    if (!snap.exists()) return null;
    const raw = snap.data() as {
      categoria_id: string;
      partidos?: Record<string, Partial<PublicStatLine>[]>;
      actualizado_en?: unknown;
    };
    const normalizedPartidos: Record<string, PublicStatLine[]> = {};
    for (const [pid, lines] of Object.entries(raw.partidos ?? {})) {
      normalizedPartidos[pid] = Array.isArray(lines)
        ? lines.map((line) => normalizePublicStatLineRaw(line))
        : [];
    }
    const parsed: PublicStatsDoc = {
      categoria_id: raw.categoria_id,
      partidos: normalizedPartidos,
      actualizado_en: timestampToIso(raw.actualizado_en),
    };
    writePublicCache(cacheKey, parsed);
    return parsed;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Initial Public Portal fetch: strictly 3 Firestore reads (`_index`, `_equipos`,
 * and the single default/preferred tournament's snapshot doc), or 0 reads when cached.
 */
export async function fetchPublicInitialPortalData(options?: {
  preferredTorneoId?: string;
  forceRefresh?: boolean;
}): Promise<PublicTournamentSnapshot> {
  const force = options?.forceRefresh ?? false;
  if (force) {
    clearPublicCache();
  }

  const [indexDoc, equiposDoc] = await Promise.all([
    fetchPublicIndex(force),
    fetchPublicEquipos(force),
  ]);

  if (!indexDoc) {
    return publicDocsToSnapshot({ indexDoc: null, equiposDoc, torneoDocs: [] });
  }

  const summaries = Object.values(indexDoc.torneos);
  const preferred =
    options?.preferredTorneoId && indexDoc.torneos[options.preferredTorneoId]
      ? indexDoc.torneos[options.preferredTorneoId]
      : selectDefaultTournament(summaries);

  const torneoDoc = preferred ? await fetchPublicTorneoDoc(preferred.id, force) : null;

  return publicDocsToSnapshot({
    indexDoc,
    equiposDoc,
    torneoDocs: torneoDoc ? [torneoDoc] : [],
  });
}

export interface AdminSnapshotsLoadResult {
  snapshot: PublicTournamentSnapshot;
  missingPublicDocs: string[];
}

/**
 * Admin & Delegate snapshot fetch with explicit missing-document detection (A.3.1):
 * reads `_index`, `_equipos`, and each `public_snapshots/{torneoId}` listed in `_index`.
 */
export async function fetchAllPublicSnapshotsWithStatus(
  forceRefresh = false
): Promise<AdminSnapshotsLoadResult> {
  if (forceRefresh) {
    clearPublicCache();
  }
  const [indexDoc, equiposDoc] = await Promise.all([
    fetchPublicIndex(forceRefresh),
    fetchPublicEquipos(forceRefresh),
  ]);

  const missingPublicDocs: string[] = [];
  if (!indexDoc) missingPublicDocs.push('public_snapshots/_index');
  if (!equiposDoc) missingPublicDocs.push('public_snapshots/_equipos');

  if (!indexDoc) {
    return {
      snapshot: publicDocsToSnapshot({ indexDoc: null, equiposDoc, torneoDocs: [] }),
      missingPublicDocs,
    };
  }

  const torneoIds = Object.keys(indexDoc.torneos);
  const docs = await Promise.all(
    torneoIds.map((tid) => fetchPublicTorneoDoc(tid, forceRefresh))
  );

  docs.forEach((d, idx) => {
    if (!d) {
      missingPublicDocs.push(`public_snapshots/${torneoIds[idx]}`);
    }
  });

  return {
    snapshot: publicDocsToSnapshot({
      indexDoc,
      equiposDoc,
      torneoDocs: docs.filter((d): d is PublicTorneoDoc => d !== null),
    }),
    missingPublicDocs,
  };
}

/**
 * Admin & Delegate snapshot fetch: reads `_index`, `_equipos`, and each
 * `public_snapshots/{torneoId}` listed in `_index` (`2 + N_torneos` reads).
 * Never scans base collections or planteles on startup.
 */
export async function fetchAllPublicSnapshots(
  forceRefresh = false
): Promise<PublicTournamentSnapshot> {
  const { snapshot } = await fetchAllPublicSnapshotsWithStatus(forceRefresh);
  return snapshot;
}

// -----------------------------------------------------------------------------
// On-Demand Targeted Roster & Jugadores Readers
// -----------------------------------------------------------------------------
export async function fetchPlantelesByInscripcion(
  inscripcionId: string
): Promise<PlantelJugador[]> {
  const path = 'planteles_jugadores';
  try {
    const snap = await getDocs(
      query(
        collection(db, path),
        where('inscripcion_equipo_id', '==', inscripcionId),
        limit(60)
      )
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PlantelJugador);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkSinglePlantelConflict(
  categoriaId: string,
  jugadorId: string
): Promise<PlantelJugador | null> {
  const plantelId = makePlantelId(categoriaId, jugadorId);
  const path = `planteles_jugadores/${plantelId}`;
  try {
    const snap = await getDoc(doc(db, 'planteles_jugadores', plantelId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as PlantelJugador;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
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
 * Team-scoped private roster fetch for active delegates and Admin.
 * Always filters by `equipo_id` so Firestore Rules enforce team isolation on `list`.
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

/**
 * Admin-only targeted private roster fetch for a single team inscription (Match Sheet / Roster tab).
 */
export async function fetchPlantelesPrivadoByInscripcion(
  inscripcionId: string
): Promise<PlantelJugadorPrivado[]> {
  const path = 'planteles_privado';
  try {
    const snap = await getDocs(
      query(
        collection(db, path),
        where('inscripcion_equipo_id', '==', inscripcionId),
        limit(100)
      )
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
// Atomic Admin CRUD: Torneos, Categorías, Zonas (Base + public_snapshots batch)
// -----------------------------------------------------------------------------
export async function saveTorneo(
  input: Omit<Torneo, 'id'> & { id?: string },
  existingTorneos: Torneo[]
): Promise<Torneo> {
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
    throw new Error('La URL del logo debe comenzar con https://.');
  }

  const temaVisual = resolveTemaVisual(input.tema_visual ?? DEFAULT_TEMA_VISUAL);
  if (
    !isValidHexColor(temaVisual.color_primario) ||
    !isValidHexColor(temaVisual.color_secundario) ||
    !isValidHexColor(temaVisual.color_acento)
  ) {
    throw new Error('Los colores del tema visual deben ser códigos hexadecimales válidos (#RRGGBB).');
  }
  if (!isSafeHttpUrl(temaVisual.banner_url)) {
    throw new Error('La URL del banner debe comenzar con https://.');
  }
  const cleanTema = {
    color_primario: temaVisual.color_primario,
    color_secundario: temaVisual.color_secundario,
    color_acento: temaVisual.color_acento,
    banner_url: temaVisual.banner_url?.trim() ? temaVisual.banner_url.trim().slice(0, 500) : null,
  };

  let maxJugadoresPlantel: number | null = null;
  if (input.max_jugadores_plantel !== null && input.max_jugadores_plantel !== undefined) {
    const parsedMax = Math.trunc(Number(input.max_jugadores_plantel));
    if (!Number.isFinite(parsedMax) || parsedMax < 0 || parsedMax > 100) {
      throw new Error('El máximo de jugadores por plantel debe estar entre 0 y 100.');
    }
    maxJugadoresPlantel = parsedMax === 0 ? null : parsedMax;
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
  if (isReservedPublicSnapshotId(id)) {
    throw new Error('Identificador de torneo reservado por el sistema.');
  }

  const fechaLimiteTs = toFirestoreTimestampOrNull(input.fecha_limite_lista);
  const payload = {
    nombre: cleanNombre,
    slug: cleanSlug,
    fecha_inicio: input.fecha_inicio,
    fecha_fin: input.fecha_fin,
    fecha_limite_lista: fechaLimiteTs,
    estado: input.estado,
    pts_victoria: Math.max(0, Math.min(10, Math.trunc(input.pts_victoria))),
    pts_derrota: Math.max(0, Math.min(10, Math.trunc(input.pts_derrota))),
    pts_wo: Math.max(0, Math.min(10, Math.trunc(input.pts_wo))),
    logo_url: input.logo_url?.trim() ? input.logo_url.trim().slice(0, 500) : null,
    max_jugadores_plantel: maxJugadoresPlantel,
    tema_visual: cleanTema,
  };

  const savedTorneo: Torneo = {
    id,
    ...payload,
    fecha_limite_lista: fechaLimiteTs ? fechaLimiteTs.toDate().toISOString() : null,
  };
  const summary: PublicTorneoSummary = toPublicTorneoSummary(savedTorneo);

  const path = `torneos/${id}`;
  try {
    const batch = writeBatch(db);
    const torneoRef = doc(db, 'torneos', id);
    const snapRef = doc(db, 'public_snapshots', id);
    const indexRef = doc(db, 'public_snapshots', '_index');

    if (input.id) {
      batch.update(torneoRef, payload);
      batch.update(
        snapRef,
        'torneo',
        { id, ...payload },
        'actualizado_en',
        serverTimestamp()
      );
    } else {
      batch.set(torneoRef, payload);
      batch.set(snapRef, {
        torneo: { id, ...payload },
        categorias: {},
        zonas: {},
        inscripciones: {},
        partidos: {},
        actualizado_en: serverTimestamp(),
      });
    }

    // Strict update (never merge-set) so a missing _index is never overwritten with a 1-entry map
    batch.update(
      indexRef,
      new FieldPath('torneos', id),
      summary,
      'actualizado_en',
      serverTimestamp()
    );

    await batch.commit();

    patchCachedIndex((torneos) => {
      torneos[id] = summary;
    });
    if (input.id) {
      patchCachedTorneoDoc(id, (prev) => ({ ...prev, torneo: savedTorneo }));
    } else {
      writePublicCache<PublicTorneoDoc>(PUBLIC_CACHE_KEYS.torneo(id), {
        torneo: savedTorneo,
        categorias: {},
        zonas: {},
        inscripciones: {},
        partidos: {},
        actualizado_en: new Date().toISOString(),
      });
    }
    return savedTorneo;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new Error(
        'Faltan documentos públicos (_index o del torneo). Usá "Reconstruir datos públicos" antes de guardar.'
      );
    }
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteTorneo(torneoId: string): Promise<void> {
  const path = `torneos/${torneoId}`;
  try {
    const catCountSnap = await getCountFromServer(
      query(collection(db, 'categorias'), where('torneo_id', '==', torneoId))
    );
    const catCount = catCountSnap.data().count;
    if (catCount > 0) {
      throw new Error(
        `No se puede eliminar el torneo porque tiene ${catCount} categoría${catCount === 1 ? '' : 's'} asociada${catCount === 1 ? '' : 's'}. Eliminá primero esas categorías.`
      );
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'torneos', torneoId));
    batch.delete(doc(db, 'public_snapshots', torneoId));
    batch.update(
      doc(db, 'public_snapshots', '_index'),
      new FieldPath('torneos', torneoId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedIndex((torneos) => {
      delete torneos[torneoId];
    });
    invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.torneo(torneoId));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('No se puede eliminar')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCategoria(
  input: Omit<Categoria, 'id'> & { id?: string }
): Promise<Categoria> {
  const nombre = input.nombre.trim().slice(0, 80);
  if (nombre.length < 2) {
    throw new Error('El nombre de la categoría debe tener al menos 2 caracteres.');
  }

  const rawCopas = input.copas_playoff ?? {};
  const copaEntries = Object.entries(rawCopas);
  if (copaEntries.length > MAX_COPAS_PLAYOFF) {
    throw new Error(`Una categoría puede tener hasta ${MAX_COPAS_PLAYOFF} copas de playoff.`);
  }
  const cleanCopas: Record<string, string> = {};
  for (const [copaId, copaNombre] of copaEntries) {
    const cleanId = copaId.trim().toLowerCase();
    const cleanNombre = copaNombre.trim().slice(0, 30);
    if (!isValidCopaId(cleanId)) {
      throw new Error(
        `El identificador de copa "${copaId}" no es válido. Claves permitidas: oro, plata, bronce o playoffs.`
      );
    }
    if (!isValidCopaNombre(cleanNombre)) {
      throw new Error('El nombre de cada copa debe tener entre 1 y 30 caracteres.');
    }
    cleanCopas[cleanId] = cleanNombre;
  }

  const id = input.id || generateId('cat');
  const path = `categorias/${id}`;
  const fullCat: Categoria = {
    id,
    torneo_id: input.torneo_id,
    nombre,
    formato: input.formato,
    copas_playoff: cleanCopas,
  };

  try {
    const batch = writeBatch(db);
    if (input.id) {
      batch.update(doc(db, 'categorias', id), {
        nombre,
        formato: input.formato,
        copas_playoff: cleanCopas,
      });
    } else {
      batch.set(doc(db, 'categorias', id), {
        torneo_id: input.torneo_id,
        nombre,
        formato: input.formato,
        copas_playoff: cleanCopas,
      });
      batch.set(doc(db, 'public_stats', id), {
        categoria_id: id,
        partidos: {},
        actualizado_en: serverTimestamp(),
      });
    }
    batch.update(
      doc(db, 'public_snapshots', input.torneo_id),
      new FieldPath('categorias', id),
      fullCat,
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedTorneoDoc(input.torneo_id, (prev) => ({
      ...prev,
      categorias: { ...prev.categorias, [id]: fullCat },
    }));
    return fullCat;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategoria(categoriaId: string, torneoId: string): Promise<void> {
  const path = `categorias/${categoriaId}`;
  try {
    const [zonasCnt, insCnt, partidosCnt] = await Promise.all([
      getCountFromServer(query(collection(db, 'zonas'), where('categoria_id', '==', categoriaId))),
      getCountFromServer(
        query(collection(db, 'inscripciones_equipos'), where('categoria_id', '==', categoriaId))
      ),
      getCountFromServer(
        query(collection(db, 'partidos'), where('categoria_id', '==', categoriaId))
      ),
    ]);
    const deps: string[] = [];
    if (zonasCnt.data().count > 0) deps.push(`${zonasCnt.data().count} zona(s)`);
    if (insCnt.data().count > 0) deps.push(`${insCnt.data().count} inscripción(es) de equipos`);
    if (partidosCnt.data().count > 0) deps.push(`${partidosCnt.data().count} partido(s)`);
    if (deps.length > 0) {
      throw new Error(
        `No se puede eliminar la categoría porque tiene ${deps.join(', ')} asociados. Eliminá primero esos registros.`
      );
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'categorias', categoriaId));
    batch.delete(doc(db, 'public_stats', categoriaId));
    batch.update(
      doc(db, 'public_snapshots', torneoId),
      new FieldPath('categorias', categoriaId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedTorneoDoc(torneoId, (prev) => {
      const nextCats = { ...prev.categorias };
      delete nextCats[categoriaId];
      return { ...prev, categorias: nextCats };
    });
    invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(categoriaId));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('No se puede eliminar')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveZona(
  input: Omit<Zona, 'id'> & { id?: string },
  torneoId: string
): Promise<Zona> {
  const nombre = input.nombre.trim().slice(0, 60);
  if (nombre.length < 1) {
    throw new Error('Ingresá un nombre para la zona.');
  }
  const id = input.id || generateId('zona');
  const path = `zonas/${id}`;
  const fullZona: Zona = {
    id,
    categoria_id: input.categoria_id,
    nombre,
  };

  try {
    const batch = writeBatch(db);
    if (input.id) {
      batch.update(doc(db, 'zonas', id), { nombre });
    } else {
      batch.set(doc(db, 'zonas', id), {
        categoria_id: input.categoria_id,
        nombre,
      });
    }
    batch.update(
      doc(db, 'public_snapshots', torneoId),
      new FieldPath('zonas', id),
      fullZona,
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedTorneoDoc(torneoId, (prev) => ({
      ...prev,
      zonas: { ...prev.zonas, [id]: fullZona },
    }));
    return fullZona;
  } catch (error) {
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteZona(zonaId: string, torneoId: string): Promise<void> {
  const path = `zonas/${zonaId}`;
  try {
    const [insCnt, partidosCnt] = await Promise.all([
      getCountFromServer(
        query(collection(db, 'inscripciones_equipos'), where('zona_id', '==', zonaId))
      ),
      getCountFromServer(query(collection(db, 'partidos'), where('zona_id', '==', zonaId))),
    ]);
    const deps: string[] = [];
    if (insCnt.data().count > 0) deps.push(`${insCnt.data().count} equipo(s) asignado(s)`);
    if (partidosCnt.data().count > 0) deps.push(`${partidosCnt.data().count} partido(s)`);
    if (deps.length > 0) {
      throw new Error(
        `No se puede eliminar la zona porque tiene ${deps.join(' y ')}. Reasigná o eliminá primero esos registros.`
      );
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'zonas', zonaId));
    batch.update(
      doc(db, 'public_snapshots', torneoId),
      new FieldPath('zonas', zonaId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedTorneoDoc(torneoId, (prev) => {
      const nextZonas = { ...prev.zonas };
      delete nextZonas[zonaId];
      return { ...prev, zonas: nextZonas };
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('No se puede eliminar')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Atomic Admin CRUD: Equipos, Inscripciones, Jugadores y Planteles
// -----------------------------------------------------------------------------
export async function saveEquipo(
  input: Omit<Equipo, 'id'> & { id?: string },
  previousEquipo?: Equipo
): Promise<Equipo> {
  const nombre = input.nombre.trim().slice(0, 100);
  const nombre_corto = input.nombre_corto.trim().toUpperCase().slice(0, 10);
  const color_primario = input.color_primario.trim();
  const escudo_url = input.escudo_url?.trim() ? input.escudo_url.trim().slice(0, 500) : null;
  const descripcion = input.descripcion?.trim() ? input.descripcion.trim().slice(0, 300) : null;

  if (nombre.length < 2) {
    throw new Error('El nombre del equipo debe tener al menos 2 caracteres.');
  }
  if (nombre_corto.length < 2) {
    throw new Error('El nombre corto debe tener entre 2 y 10 caracteres.');
  }
  if (!isValidHexColor(color_primario)) {
    throw new Error('Seleccioná un color primario hexadecimal válido (#RRGGBB).');
  }
  if (!isSafeHttpUrl(escudo_url)) {
    throw new Error('La URL del escudo debe comenzar con https://.');
  }

  const id = input.id || generateId('eq');
  const payload = {
    nombre,
    nombre_corto,
    escudo_url,
    color_primario,
    descripcion,
  };
  const fullEquipo: Equipo = { id, ...payload };
  const path = `equipos/${id}`;
  const equiposSnapRef = doc(db, 'public_snapshots', '_equipos');

  try {
    const batch = writeBatch(db);
    if (input.id) {
      // Field-level diff (A.3.4): write ONLY modified fields via FieldPath('equipos', id, field)
      // so concurrent delegate edits to untouched fields (e.g. descripcion/escudo_url) are never overwritten.
      let baseline: Equipo | null = previousEquipo ?? null;
      if (!baseline) {
        const currentSnap = await getDoc(doc(db, 'equipos', id));
        if (currentSnap.exists()) {
          baseline = normalizeEquipoRaw(id, currentSnap.data() as Record<string, unknown>);
        }
      }

      const fields = ['nombre', 'nombre_corto', 'escudo_url', 'color_primario', 'descripcion'] as const;
      const baseUpdate: Partial<typeof payload> = {};
      const snapArgs: unknown[] = [];

      for (const field of fields) {
        const prevVal = baseline ? (baseline[field] ?? null) : undefined;
        const nextVal = payload[field];
        if (!baseline || prevVal !== nextVal) {
          (baseUpdate as Record<string, unknown>)[field] = nextVal;
          snapArgs.push(new FieldPath('equipos', id, field), nextVal);
        }
      }

      if (snapArgs.length === 0) {
        return baseline ?? fullEquipo;
      }

      batch.update(doc(db, 'equipos', id), baseUpdate);
      snapArgs.push('actualizado_en', serverTimestamp());
      // @ts-expect-error Firestore update variadic overload with FieldPath pairs
      batch.update(equiposSnapRef, ...snapArgs);
      await batch.commit();

      const mergedEquipo: Equipo = baseline ? { ...baseline, ...baseUpdate } : fullEquipo;
      patchCachedEquipos((equipos) => {
        equipos[id] = { ...(equipos[id] ?? mergedEquipo), ...baseUpdate, id };
      });
      return mergedEquipo;
    }

    batch.set(doc(db, 'equipos', id), payload);
    // Strict update (never merge-set) so a missing _equipos is never overwritten with a 1-entry map
    batch.update(
      equiposSnapRef,
      new FieldPath('equipos', id),
      fullEquipo,
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedEquipos((equipos) => {
      equipos[id] = fullEquipo;
    });
    return fullEquipo;
  } catch (error) {
    if (isNotFoundError(error)) {
      throw new Error(
        'Falta el documento público de equipos (_equipos). Usá "Reconstruir datos públicos" antes de guardar.'
      );
    }
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

/**
 * Atomic delegate team profile update: updates ONLY `nombre`, `nombre_corto`,
 * `escudo_url`, and `descripcion` on `equipos/{equipoId}` AND mirrors the exact
 * entry in `public_snapshots/_equipos` inside a single WriteBatch (0 extra reads).
 */
export async function delegateUpdateEquipoProfile(input: {
  equipoId: string;
  nombre: string;
  nombre_corto: string;
  escudo_url: string | null;
  descripcion: string | null;
  color_primario: string;
  existingEquipo?: Equipo;
}): Promise<Equipo> {
  const nombre = input.nombre.trim().slice(0, 100);
  const nombre_corto = input.nombre_corto.trim().toUpperCase().slice(0, 10);
  const escudo_url = input.escudo_url?.trim() ? input.escudo_url.trim().slice(0, 500) : null;
  const descripcion = input.descripcion?.trim() ? input.descripcion.trim().slice(0, 300) : null;
  const color_primario = input.color_primario.trim();

  if (nombre.length < 2) {
    throw new Error('El nombre del equipo debe tener al menos 2 caracteres.');
  }
  if (nombre_corto.length < 2) {
    throw new Error('El nombre corto debe tener entre 2 y 10 caracteres.');
  }
  if (!isSafeHttpUrl(escudo_url)) {
    throw new Error('La URL del escudo debe comenzar con https://.');
  }
  if (!isValidHexColor(color_primario)) {
    throw new Error('El color primario del equipo no es válido.');
  }

  const updatedEquipo: Equipo = {
    id: input.equipoId,
    nombre,
    nombre_corto,
    escudo_url,
    color_primario,
    descripcion,
  };

  // No-op guard: Firestore Rules require the delegate's `_equipos` update to change their team entry
  if (
    input.existingEquipo &&
    input.existingEquipo.nombre === updatedEquipo.nombre &&
    input.existingEquipo.nombre_corto === updatedEquipo.nombre_corto &&
    (input.existingEquipo.escudo_url ?? null) === updatedEquipo.escudo_url &&
    (input.existingEquipo.descripcion ?? null) === updatedEquipo.descripcion
  ) {
    return updatedEquipo;
  }

  const path = `equipos/${input.equipoId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'equipos', input.equipoId), {
      nombre,
      nombre_corto,
      escudo_url,
      descripcion,
    });
    batch.update(
      doc(db, 'public_snapshots', '_equipos'),
      new FieldPath('equipos', input.equipoId),
      updatedEquipo,
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();

    // Update sessionStorage cache in-place so returning to Portal Público costs 0 reads
    patchCachedEquipos((equipos) => {
      equipos[input.equipoId] = updatedEquipo;
    });

    return updatedEquipo;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      throw new Error(
        'No tenés permisos para editar este equipo. Verificá que tu delegación esté activa.'
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEquipo(equipoId: string): Promise<void> {
  const path = `equipos/${equipoId}`;
  try {
    const [insCnt, invCnt, perfCnt] = await Promise.all([
      getCountFromServer(
        query(collection(db, 'inscripciones_equipos'), where('equipo_id', '==', equipoId))
      ),
      getCountFromServer(
        query(collection(db, 'invitaciones_delegados'), where('equipo_id', '==', equipoId))
      ),
      getCountFromServer(
        query(collection(db, 'perfiles_usuario'), where('equipo_id', '==', equipoId))
      ),
    ]);
    const deps: string[] = [];
    if (insCnt.data().count > 0) deps.push(`${insCnt.data().count} inscripción(es) en torneos`);
    if (invCnt.data().count > 0) deps.push(`${invCnt.data().count} invitación(es) de delegado`);
    if (perfCnt.data().count > 0) deps.push(`${perfCnt.data().count} perfil(es) de delegado`);
    if (deps.length > 0) {
      throw new Error(
        `No se puede eliminar el equipo porque tiene ${deps.join(', ')}. Quitá primero esas asociaciones.`
      );
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'equipos', equipoId));
    batch.update(
      doc(db, 'public_snapshots', '_equipos'),
      new FieldPath('equipos', equipoId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedEquipos((equipos) => {
      delete equipos[equipoId];
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('No se puede eliminar')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveInscripcionEquipo(
  input: {
    categoria_id: string;
    zona_id: string | null;
    equipo_id: string;
    estado: InscripcionEquipo['estado'];
    monto_inscripcion_pactado?: number;
    isUpdate?: boolean;
  },
  torneoId: string
): Promise<InscripcionEquipo> {
  const id = makeInscripcionId(input.categoria_id, input.equipo_id);
  const path = `inscripciones_equipos/${id}`;
  const ref = doc(db, 'inscripciones_equipos', id);
  const snapRef = doc(db, 'public_snapshots', torneoId);

  const fullIns: InscripcionEquipo = {
    id,
    categoria_id: input.categoria_id,
    zona_id: input.zona_id || null,
    equipo_id: input.equipo_id,
    estado: input.estado,
    monto_inscripcion_pactado: input.monto_inscripcion_pactado ?? 0,
  };

  try {
    if (input.isUpdate) {
      const batch = writeBatch(db);
      batch.update(ref, {
        zona_id: fullIns.zona_id,
        estado: fullIns.estado,
        monto_inscripcion_pactado: fullIns.monto_inscripcion_pactado,
      });
      batch.update(
        snapRef,
        new FieldPath('inscripciones', id),
        fullIns,
        'actualizado_en',
        serverTimestamp()
      );
      await batch.commit();
    } else {
      await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(ref);
        if (existingSnap.exists()) {
          throw new Error('Este equipo ya se encuentra inscripto en la categoría seleccionada.');
        }
        tx.set(ref, {
          categoria_id: fullIns.categoria_id,
          zona_id: fullIns.zona_id,
          equipo_id: fullIns.equipo_id,
          estado: fullIns.estado,
          monto_inscripcion_pactado: fullIns.monto_inscripcion_pactado,
        });
        tx.update(
          snapRef,
          new FieldPath('inscripciones', id),
          fullIns,
          'actualizado_en',
          serverTimestamp()
        );
      });
    }
    patchCachedTorneoDoc(torneoId, (prev) => ({
      ...prev,
      inscripciones: { ...prev.inscripciones, [id]: fullIns },
    }));
    return fullIns;
  } catch (error) {
    if (error instanceof Error && error.message.includes('ya se encuentra inscripto')) {
      throw error;
    }
    handleFirestoreError(error, input.isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteInscripcionEquipo(
  inscripcionId: string,
  torneoId: string
): Promise<void> {
  const path = `inscripciones_equipos/${inscripcionId}`;
  try {
    const [plantelCnt, localPartidosCnt, visitPartidosCnt] = await Promise.all([
      getCountFromServer(
        query(
          collection(db, 'planteles_jugadores'),
          where('inscripcion_equipo_id', '==', inscripcionId)
        )
      ),
      getCountFromServer(
        query(collection(db, 'partidos'), where('local_id', '==', inscripcionId))
      ),
      getCountFromServer(
        query(collection(db, 'partidos'), where('visitante_id', '==', inscripcionId))
      ),
    ]);
    const deps: string[] = [];
    const totalPartidos = localPartidosCnt.data().count + visitPartidosCnt.data().count;
    if (plantelCnt.data().count > 0) deps.push(`${plantelCnt.data().count} jugador(es) en el plantel`);
    if (totalPartidos > 0) deps.push(`${totalPartidos} partido(s) en el fixture`);
    if (deps.length > 0) {
      throw new Error(
        `No se puede dar de baja la inscripción porque tiene ${deps.join(' y ')}. Eliminá primero esos registros.`
      );
    }

    const batch = writeBatch(db);
    batch.delete(doc(db, 'inscripciones_equipos', inscripcionId));
    batch.update(
      doc(db, 'public_snapshots', torneoId),
      new FieldPath('inscripciones', inscripcionId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedTorneoDoc(torneoId, (prev) => {
      const nextIns = { ...prev.inscripciones };
      delete nextIns[inscripcionId];
      return { ...prev, inscripciones: nextIns };
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('No se puede dar de baja')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function syncPublicStatsForPlayerAdmin(
  jugadorId: string,
  updates: {
    nombre_completo?: string;
    dorsalForCategoria?: { categoriaId: string; dorsal: number };
  },
  categoriaIds: string[]
): Promise<void> {
  const uniqueCats = Array.from(new Set(categoriaIds.filter(Boolean)));
  if (uniqueCats.length === 0) return;

  await Promise.all(
    uniqueCats.map(async (categoriaId) => {
      const statsRef = doc(db, 'public_stats', categoriaId);
      const snap = await getDoc(statsRef);
      if (!snap.exists()) return;
      const raw = snap.data() as { partidos?: Record<string, Partial<PublicStatLine>[]> };
      const partidosMap = raw.partidos ?? {};
      let changed = false;
      const nextPartidos: Record<string, PublicStatLine[]> = {};

      for (const [partidoId, lines] of Object.entries(partidosMap)) {
        if (!Array.isArray(lines)) continue;
        nextPartidos[partidoId] = lines.map((rawLine) => {
          const line = normalizePublicStatLineRaw(rawLine);
          if (line.jugador_id !== jugadorId) return line;
          const nextNombre = updates.nombre_completo ?? line.nombre_completo;
          const nextDorsal =
            updates.dorsalForCategoria && updates.dorsalForCategoria.categoriaId === categoriaId
              ? updates.dorsalForCategoria.dorsal
              : line.dorsal;
          if (nextNombre !== line.nombre_completo || nextDorsal !== line.dorsal) {
            changed = true;
            return { ...line, nombre_completo: nextNombre, dorsal: nextDorsal };
          }
          return line;
        });
      }

      if (!changed) return;
      const batch = writeBatch(db);
      batch.update(statsRef, {
        partidos: nextPartidos,
        actualizado_en: serverTimestamp(),
      });
      await batch.commit();
      invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(categoriaId));
    })
  );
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
): Promise<string[]> {
  const [rosterSnap, privSnap] = await Promise.all([
    getDocs(
      query(collection(db, 'planteles_jugadores'), where('jugador_id', '==', jugadorId), limit(100))
    ),
    getDocs(
      query(collection(db, 'planteles_privado'), where('jugador_id', '==', jugadorId), limit(100))
    ),
  ]);

  const affectedCategoriaIds = rosterSnap.docs
    .map((d) => (d.data() as { categoria_id?: string }).categoria_id)
    .filter((cid): cid is string => typeof cid === 'string' && cid.length > 0);

  const toUpdatePublic = rosterSnap.docs.filter((d) => d.id !== excludePlantelId);
  const toUpdatePriv = privSnap.docs.filter((d) => d.id !== excludePlantelId);
  if (toUpdatePublic.length === 0 && toUpdatePriv.length === 0) return affectedCategoriaIds;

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
  return affectedCategoriaIds;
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

    let affectedCategoriaIds: string[] = [params.categoria_id];
    if (playerExisted) {
      const syncedCats = await syncPlayerDetailsAcrossRostersAdmin(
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
      affectedCategoriaIds = [...affectedCategoriaIds, ...syncedCats];
    }

    if (params.isEdit || playerExisted) {
      await syncPublicStatsForPlayerAdmin(
        jugadorId,
        {
          nombre_completo: nombreCompleto,
          dorsalForCategoria: { categoriaId: params.categoria_id, dorsal: params.dorsal },
        },
        affectedCategoriaIds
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
 * NEVER reads `jugadores` (strictly Admin-only in Firestore Rules).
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
  fechaLimiteLista?: string | null;
  equipoNombreByInscripcion?: Record<string, string>;
}): Promise<string> {
  if (isRosterDeadlinePassed(params.fechaLimiteLista)) {
    throw new Error('La lista de buena fe está cerrada (venció el plazo).');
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
        if (isRosterDeadlinePassed(params.fechaLimiteLista)) {
          throw new Error('La lista de buena fe está cerrada (venció el plazo).');
        }
        throw new Error(
          'No se pudo guardar: verificá que tu delegación siga activa para este equipo y que los datos cumplan las validaciones.'
        );
      }
      if (
        error instanceof Error &&
        (error.message.includes('No se encontró') || error.message.includes('otro equipo'))
      ) {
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
          if (isRosterDeadlinePassed(params.fechaLimiteLista)) {
            throw new Error('La lista de buena fe está cerrada (venció el plazo).');
          }
          const detail = retryError instanceof Error ? retryError.message : String(retryError);
          throw new Error(
            `No se pudo inscribir al jugador por permisos de seguridad (${detail}). Verificá tu delegación o contactá a la administración.`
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
// Atomic Admin CRUD: Partidos (Base + public_snapshots/{torneoId})
// -----------------------------------------------------------------------------
export async function savePartido(
  input: Omit<Partido, 'id'> & { id?: string },
  torneoId: string
): Promise<{ partido: Partido; replacedId?: string }> {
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
  const copaId = playoffFase ? input.copa_id?.trim().toLowerCase() || null : null;

  if (playoffFase && (!copaId || !isValidCopaId(copaId))) {
    throw new Error('Seleccioná una copa de playoff válida para este cruce.');
  }

  const targetId = playoffFase
    ? makePlayoffPartidoId(input.categoria_id, copaId!, playoffFase, input.orden_llave!)
    : input.id || generateId('partido');

  const payload = {
    categoria_id: input.categoria_id,
    zona_id: playoffFase ? null : input.zona_id || null,
    fase: input.fase,
    copa_id: copaId,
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

  const snapMatch: Partido = { id: targetId, ...payload };
  const torneoSnapRef = doc(db, 'public_snapshots', torneoId);

  const slotConflictMessage = playoffFase
    ? PLAYOFF_FASE_CONFIG[playoffFase].maxSlots === 1
      ? `Ya existe un partido cargado para ${PLAYOFF_FASE_CONFIG[playoffFase].label} en esta copa.`
      : `Ya existe un partido cargado para ${PLAYOFF_FASE_CONFIG[playoffFase].label} · Llave #${input.orden_llave} en esta copa.`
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
          tx.update(
            torneoSnapRef,
            new FieldPath('partidos', targetId),
            snapMatch,
            'actualizado_en',
            serverTimestamp()
          );
        });
      } else {
        const batch = writeBatch(db);
        batch.set(doc(db, 'partidos', targetId), payload);
        batch.update(
          torneoSnapRef,
          new FieldPath('partidos', targetId),
          snapMatch,
          'actualizado_en',
          serverTimestamp()
        );
        await batch.commit();
      }
      patchCachedTorneoDoc(torneoId, (prev) => ({
        ...prev,
        partidos: { ...prev.partidos, [targetId]: snapMatch },
      }));
      return { partido: snapMatch };
    }

    // Moving a playoff match to a different copa/phase/orden_llave slot atomically (A.4.2)
    if (playoffFase && input.id !== targetId) {
      const statsCountSnap = await getCountFromServer(
        query(collection(db, 'estadisticas_partido'), where('partido_id', '==', input.id))
      );
      if (statsCountSnap.data().count > 0) {
        throw new Error('Borrá las estadísticas antes de mover el partido.');
      }

      const oldRef = doc(db, 'partidos', input.id);
      const targetRef = doc(db, 'partidos', targetId);
      await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(targetRef);
        if (existingSnap.exists()) {
          throw new Error(slotConflictMessage);
        }
        tx.set(targetRef, payload);
        tx.delete(oldRef);
        tx.update(
          torneoSnapRef,
          new FieldPath('partidos', targetId),
          snapMatch,
          new FieldPath('partidos', input.id!),
          deleteField(),
          'actualizado_en',
          serverTimestamp()
        );
      });
      patchCachedTorneoDoc(torneoId, (prev) => {
        const nextPartidos = { ...prev.partidos, [targetId]: snapMatch };
        delete nextPartidos[input.id!];
        return { ...prev, partidos: nextPartidos };
      });
      return { partido: snapMatch, replacedId: input.id };
    }

    // In-place update: omit immutable categoria_id, fase, copa_id, orden_llave per Firestore Rules
    const {
      categoria_id: _immutableCat,
      fase: _immutableFase,
      copa_id: _immutableCopa,
      orden_llave: _immutableOrden,
      ...updatable
    } = payload;
    void _immutableCat;
    void _immutableFase;
    void _immutableCopa;
    void _immutableOrden;

    const batch = writeBatch(db);
    batch.update(doc(db, 'partidos', targetId), updatable);
    batch.update(
      torneoSnapRef,
      new FieldPath('partidos', targetId),
      snapMatch,
      'actualizado_en',
      serverTimestamp()
    );
    await batch.commit();
    patchCachedTorneoDoc(torneoId, (prev) => ({
      ...prev,
      partidos: { ...prev.partidos, [targetId]: snapMatch },
    }));
    return { partido: snapMatch };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Ya existe un partido cargado') ||
        error.message.includes('Borrá las estadísticas antes de mover el partido'))
    ) {
      throw error;
    }
    handleFirestoreError(error, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deletePartido(
  partidoId: string,
  categoriaId: string,
  torneoId: string
): Promise<void> {
  const path = `partidos/${partidoId}`;
  try {
    const statsSnap = await getDocs(
      query(collection(db, 'estadisticas_partido'), where('partido_id', '==', partidoId), limit(100))
    );
    const batch = writeBatch(db);
    statsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'partidos', partidoId));
    batch.update(
      doc(db, 'public_snapshots', torneoId),
      new FieldPath('partidos', partidoId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
    if (!statsSnap.empty) {
      batch.update(
        doc(db, 'public_stats', categoriaId),
        new FieldPath('partidos', partidoId),
        deleteField(),
        'actualizado_en',
        serverTimestamp()
      );
    }
    await batch.commit();
    patchCachedTorneoDoc(torneoId, (prev) => {
      const nextPartidos = { ...prev.partidos };
      delete nextPartidos[partidoId];
      return { ...prev, partidos: nextPartidos };
    });
    invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(categoriaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Atomic Admin CRUD: Estadísticas de Partido (Base + public_stats/{categoriaId})
// -----------------------------------------------------------------------------
export async function fetchEstadisticasByPartido(
  partidoId: string
): Promise<EstadisticaPartido[]> {
  const path = 'estadisticas_partido';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('partido_id', '==', partidoId), limit(100))
    );
    return snap.docs.map((d) =>
      normalizeEstadisticaRaw(d.id, d.data() as Record<string, unknown>)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveEstadisticasPartido(params: {
  partidoId: string;
  categoriaId: string;
  entries: PublicStatLine[];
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
    if (!isValidPlayerStatLine(entry)) {
      throw new Error(
        'Valores de estadística fuera de rango: PTS (0..200), REB/AST/ROB/TAP (0..100), VAL (-50..200).'
      );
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
        rebotes: entry.rebotes,
        asistencias: entry.asistencias,
        robos: entry.robos,
        tapones: entry.tapones,
        valoracion: entry.valoracion,
      });
      mutations += 1;
    } else if (
      existing.puntos !== entry.puntos ||
      existing.rebotes !== entry.rebotes ||
      existing.asistencias !== entry.asistencias ||
      existing.robos !== entry.robos ||
      existing.tapones !== entry.tapones ||
      existing.valoracion !== entry.valoracion
    ) {
      batch.update(ref, {
        puntos: entry.puntos,
        rebotes: entry.rebotes,
        asistencias: entry.asistencias,
        robos: entry.robos,
        tapones: entry.tapones,
        valoracion: entry.valoracion,
      });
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

  const publicStatsRef = doc(db, 'public_stats', params.categoriaId);
  if (params.entries.length > 0) {
    const cleanLines: PublicStatLine[] = params.entries.map((e) => ({
      jugador_id: e.jugador_id,
      nombre_completo: e.nombre_completo,
      dorsal: e.dorsal,
      equipo_id: e.equipo_id,
      puntos: e.puntos,
      rebotes: e.rebotes,
      asistencias: e.asistencias,
      robos: e.robos,
      tapones: e.tapones,
      valoracion: e.valoracion,
    }));
    batch.set(
      publicStatsRef,
      {
        categoria_id: params.categoriaId,
        partidos: { [params.partidoId]: cleanLines },
        actualizado_en: serverTimestamp(),
      },
      { merge: true }
    );
  } else {
    batch.update(
      publicStatsRef,
      new FieldPath('partidos', params.partidoId),
      deleteField(),
      'actualizado_en',
      serverTimestamp()
    );
  }

  try {
    await batch.commit();
    invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(params.categoriaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearEstadisticasForPartido(
  partidoId: string,
  categoriaId: string,
  existingStats: EstadisticaPartido[]
): Promise<void> {
  if (existingStats.length === 0) return;
  const batch = writeBatch(db);
  for (const s of existingStats) {
    batch.delete(doc(db, 'estadisticas_partido', s.id));
  }
  batch.update(
    doc(db, 'public_stats', categoriaId),
    new FieldPath('partidos', partidoId),
    deleteField(),
    'actualizado_en',
    serverTimestamp()
  );
  try {
    await batch.commit();
    invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(categoriaId));
  } catch (error) {
    if (isNotFoundError(error)) {
      // Fallback if public_stats doc was not yet created
      const baseBatch = writeBatch(db);
      for (const s of existingStats) {
        baseBatch.delete(doc(db, 'estadisticas_partido', s.id));
      }
      await baseBatch.commit();
      invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(categoriaId));
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, 'estadisticas_partido');
  }
}

// -----------------------------------------------------------------------------
// Batch Commit Helper (<= 450 ops per batch, safely below Firestore's 500 cap)
// -----------------------------------------------------------------------------
async function commitOperationsInBatches(
  operations: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  onBatchCommitted?: (completed: number, total: number) => void
): Promise<void> {
  const total = operations.length;
  for (let i = 0; i < total; i += MAX_BATCH_OPS) {
    const chunk = operations.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      op(batch);
    }
    await batch.commit();
    onBatchCommitted?.(Math.min(i + chunk.length, total), total);
  }
}

// -----------------------------------------------------------------------------
// Rebuild Precomputed Public Documents (Paginated + 900 KB Pre-Write Check)
// -----------------------------------------------------------------------------
export async function rebuildPublicSnapshots(): Promise<{
  torneos: number;
  equipos: number;
  statsDocs: number;
}> {
  try {
    const [
      torneosDocs,
      categoriasDocs,
      zonasDocs,
      equiposDocs,
      inscripcionesDocs,
      partidosDocs,
      statsDocs,
      plantelesDocs,
    ] = await Promise.all([
      fetchAllDocsPaginated('torneos'),
      fetchAllDocsPaginated('categorias'),
      fetchAllDocsPaginated('zonas'),
      fetchAllDocsPaginated('equipos'),
      fetchAllDocsPaginated('inscripciones_equipos'),
      fetchAllDocsPaginated('partidos'),
      fetchAllDocsPaginated('estadisticas_partido'),
      fetchAllDocsPaginated('planteles_jugadores'),
    ]);

    const torneos: Torneo[] = torneosDocs.map((d) =>
      normalizeTorneoRaw(d.id, d.data() as Record<string, unknown>)
    );
    const categorias = categoriasDocs.map((d) =>
      normalizeCategoriaRaw(d.id, d.data() as Record<string, unknown>)
    );
    const zonas = zonasDocs.map((d) => ({ id: d.id, ...d.data() }) as Zona);
    const equipos = equiposDocs.map((d) =>
      normalizeEquipoRaw(d.id, d.data() as Record<string, unknown>)
    );
    const inscripciones = inscripcionesDocs.map(
      (d) => ({ id: d.id, ...d.data() }) as InscripcionEquipo
    );
    const partidos = partidosDocs.map((d) =>
      normalizePartidoRaw(d.id, d.data() as Record<string, unknown>)
    );
    const estadisticas = statsDocs.map((d) =>
      normalizeEstadisticaRaw(d.id, d.data() as Record<string, unknown>)
    );
    const planteles = plantelesDocs.map((d) => ({ id: d.id, ...d.data() }) as PlantelJugador);

    // Prepare all documents and check size (< 900 KB) BEFORE writing anything (A.3.2)
    const indexMap = buildPublicIndexMap(torneos);
    const equiposMap = buildPublicEquiposMap(equipos);

    const sizeChecks: Array<{ label: string; data: unknown }> = [
      { label: 'public_snapshots/_index', data: { torneos: indexMap } },
      { label: 'public_snapshots/_equipos', data: { equipos: equiposMap } },
    ];

    const torneoOutputs: Array<{
      id: string;
      firestoreTorneo: Record<string, unknown>;
      payload: ReturnType<typeof buildPublicTorneoPayload>;
    }> = [];

    for (const torneo of torneos) {
      if (isReservedPublicSnapshotId(torneo.id)) continue;
      const payload = buildPublicTorneoPayload({
        torneo,
        categorias,
        zonas,
        inscripciones,
        partidos,
      });
      sizeChecks.push({ label: `public_snapshots/${torneo.id}`, data: payload });
      torneoOutputs.push({
        id: torneo.id,
        firestoreTorneo: {
          ...payload.torneo,
          fecha_limite_lista: toFirestoreTimestampOrNull(payload.torneo.fecha_limite_lista),
        },
        payload,
      });
    }

    const statsOutputs = categorias.map((cat) => {
      const statsPayload = buildPublicStatsPayload({
        categoriaId: cat.id,
        estadisticas,
        planteles,
      });
      sizeChecks.push({ label: `public_stats/${cat.id}`, data: statsPayload });
      return { id: cat.id, payload: statsPayload };
    });

    for (const check of sizeChecks) {
      const bytes = estimateSerializedBytes(check.data);
      if (bytes > MAX_PUBLIC_DOC_BYTES) {
        const kb = Math.round(bytes / 1024);
        throw new Error(
          `Reconstrucción abortada sin escribir datos: ${check.label} pesa ~${kb} KB y supera el límite seguro de 900 KB por documento de Firestore.`
        );
      }
    }

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    ops.push((batch) => {
      batch.set(doc(db, 'public_snapshots', '_index'), {
        torneos: indexMap,
        actualizado_en: serverTimestamp(),
      });
    });

    ops.push((batch) => {
      batch.set(doc(db, 'public_snapshots', '_equipos'), {
        equipos: equiposMap,
        actualizado_en: serverTimestamp(),
      });
    });

    for (const item of torneoOutputs) {
      ops.push((batch) => {
        batch.set(doc(db, 'public_snapshots', item.id), {
          torneo: item.firestoreTorneo,
          categorias: item.payload.categorias,
          zonas: item.payload.zonas,
          inscripciones: item.payload.inscripciones,
          partidos: item.payload.partidos,
          actualizado_en: serverTimestamp(),
        });
      });
    }

    for (const item of statsOutputs) {
      ops.push((batch) => {
        batch.set(doc(db, 'public_stats', item.id), {
          ...item.payload,
          actualizado_en: serverTimestamp(),
        });
      });
    }

    await commitOperationsInBatches(ops);
    clearPublicCache();

    return {
      torneos: torneos.length,
      equipos: equipos.length,
      statsDocs: categorias.length,
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Reconstrucción abortada')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'public_snapshots');
  }
}

/**
 * Rebuilds ONLY `public_stats/{categoriaId}` from `estadisticas_partido` + `planteles_jugadores`
 * so delegate/admin player name or dorsal changes propagate cleanly to Lideres & boxscores (A.3.5).
 */
export async function rebuildPublicStatsOnly(): Promise<{ statsDocs: number }> {
  try {
    const [categoriasDocs, statsDocs, plantelesDocs] = await Promise.all([
      fetchAllDocsPaginated('categorias'),
      fetchAllDocsPaginated('estadisticas_partido'),
      fetchAllDocsPaginated('planteles_jugadores'),
    ]);

    const categorias = categoriasDocs.map((d) =>
      normalizeCategoriaRaw(d.id, d.data() as Record<string, unknown>)
    );
    const estadisticas = statsDocs.map((d) =>
      normalizeEstadisticaRaw(d.id, d.data() as Record<string, unknown>)
    );
    const planteles = plantelesDocs.map((d) => ({ id: d.id, ...d.data() }) as PlantelJugador);

    const outputs = categorias.map((cat) => {
      const payload = buildPublicStatsPayload({
        categoriaId: cat.id,
        estadisticas,
        planteles,
      });
      const bytes = estimateSerializedBytes(payload);
      if (bytes > MAX_PUBLIC_DOC_BYTES) {
        throw new Error(
          `Reconstrucción abortada sin escribir datos: public_stats/${cat.id} pesa ~${Math.round(bytes / 1024)} KB y supera el límite seguro de 900 KB.`
        );
      }
      return { id: cat.id, payload };
    });

    const ops = outputs.map(
      (item) => (batch: ReturnType<typeof writeBatch>) => {
        batch.set(doc(db, 'public_stats', item.id), {
          ...item.payload,
          actualizado_en: serverTimestamp(),
        });
      }
    );

    await commitOperationsInBatches(ops);
    for (const cat of categorias) {
      invalidatePublicCacheKey(PUBLIC_CACHE_KEYS.stats(cat.id));
    }
    return { statsDocs: categorias.length };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Reconstrucción abortada')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'public_stats');
  }
}

// -----------------------------------------------------------------------------
// Idempotent Seed Loader (Current Schema Only + Rebuilds Public Snapshots)
// -----------------------------------------------------------------------------
export async function seedDatabaseFromSpec(): Promise<{
  torneos: number;
  equipos: number;
  jugadores: number;
  partidos: number;
  estadisticas: number;
}> {
  const seed = buildSeedDataset();
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const t of seed.torneos) {
    const { id, fecha_limite_lista, ...rest } = t;
    ops.push((batch) => {
      batch.set(doc(db, 'torneos', id), {
        ...rest,
        fecha_limite_lista: toFirestoreTimestampOrNull(fecha_limite_lista),
      });
    });
  }
  for (const c of seed.categorias) {
    const { id, ...data } = c;
    ops.push((batch) => batch.set(doc(db, 'categorias', id), data));
  }
  for (const z of seed.zonas) {
    const { id, ...data } = z;
    ops.push((batch) => batch.set(doc(db, 'zonas', id), data));
  }
  for (const e of seed.equipos) {
    const { id, ...data } = e;
    ops.push((batch) => batch.set(doc(db, 'equipos', id), data));
  }
  for (const ins of seed.inscripciones) {
    const { id, ...data } = ins;
    ops.push((batch) => batch.set(doc(db, 'inscripciones_equipos', id), data));
  }
  for (const j of seed.jugadores) {
    const { id, ...data } = j;
    ops.push((batch) => batch.set(doc(db, 'jugadores', id), data));
  }
  for (const p of seed.planteles) {
    const { id, ...data } = p;
    ops.push((batch) => batch.set(doc(db, 'planteles_jugadores', id), data));
  }
  for (const priv of seed.plantelesPrivado) {
    const { id, ...data } = priv;
    ops.push((batch) => batch.set(doc(db, 'planteles_privado', id), data));
  }
  for (const m of seed.partidos) {
    const { id, ...data } = m;
    ops.push((batch) => batch.set(doc(db, 'partidos', id), data));
  }
  for (const s of seed.estadisticas) {
    const { id, ...data } = s;
    ops.push((batch) => batch.set(doc(db, 'estadisticas_partido', id), data));
  }

  try {
    // Seed delegate invitations only if they don't already exist (preserves admin overrides & immutable creado_por)
    for (const inv of seed.invitacionesDelegados) {
      const emailKey = normalizeEmailKey(inv.email);
      const invRef = doc(db, 'invitaciones_delegados', emailKey);
      const snap = await getDoc(invRef);
      if (!snap.exists()) {
        ops.push((batch) =>
          batch.set(invRef, {
            email: emailKey,
            equipo_id: inv.equipo_id,
            activo: true,
            creado_por: 'seed_system',
          })
        );
      }
    }

    await commitOperationsInBatches(ops);
    await rebuildPublicSnapshots();
    return {
      torneos: seed.torneos.length,
      equipos: seed.equipos.length,
      jugadores: seed.jugadores.length,
      partidos: seed.partidos.length,
      estadisticas: seed.estadisticas.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_batch');
  }
}

// -----------------------------------------------------------------------------
// Dev-Only Full Reset + Re-Seed (NEVER touches perfiles_usuario, system_config,
// or invitaciones_delegados)
// -----------------------------------------------------------------------------
const RESET_BASE_COLLECTIONS = [
  'estadisticas_partido',
  'partidos',
  'planteles_privado',
  'planteles_jugadores',
  'jugadores',
  'inscripciones_equipos',
  'zonas',
  'categorias',
  'equipos',
  'torneos',
] as const;

export async function resetDevDataWithSeed(
  onProgress?: (message: string) => void
): Promise<{
  deletedDocs: number;
  torneos: number;
  equipos: number;
  jugadores: number;
  partidos: number;
}> {
  try {
    onProgress?.('Relevando documentos actuales para borrado...');

    const refsToDelete: DocumentReference[] = [];
    const torneoIdsToDelete = new Set<string>();
    const categoriaIdsToDelete = new Set<string>();

    // Check _index as well so any orphaned public_snapshots/{torneoId} is also removed
    const currentIndex = await fetchPublicIndex(true);
    if (currentIndex) {
      for (const tid of Object.keys(currentIndex.torneos)) {
        torneoIdsToDelete.add(tid);
      }
    }

    for (const colName of RESET_BASE_COLLECTIONS) {
      const colDocs = await fetchAllDocsPaginated(colName);
      for (const d of colDocs) {
        refsToDelete.push(d.ref);
        if (colName === 'torneos') torneoIdsToDelete.add(d.id);
        if (colName === 'categorias') categoriaIdsToDelete.add(d.id);
      }
    }

    // Queue public_snapshots & public_stats deletions by known IDs (since list is blocked in rules)
    refsToDelete.push(doc(db, 'public_snapshots', '_index'));
    refsToDelete.push(doc(db, 'public_snapshots', '_equipos'));
    for (const tid of torneoIdsToDelete) {
      refsToDelete.push(doc(db, 'public_snapshots', tid));
    }
    for (const cid of categoriaIdsToDelete) {
      refsToDelete.push(doc(db, 'public_stats', cid));
    }

    onProgress?.(`Borrando ${refsToDelete.length} documentos en lotes de hasta ${MAX_BATCH_OPS}...`);

    const deleteOps = refsToDelete.map(
      (ref) => (batch: ReturnType<typeof writeBatch>) => batch.delete(ref)
    );
    await commitOperationsInBatches(deleteOps, (done, total) => {
      onProgress?.(`Borrando datos (${done}/${total})...`);
    });

    onProgress?.('Cargando datos de prueba y regenerando documentos públicos...');
    const seeded = await seedDatabaseFromSpec();
    clearPublicCache();

    onProgress?.('Reinicio completado.');
    return {
      deletedDocs: refsToDelete.length,
      ...seeded,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'dev_reset');
  }
}
