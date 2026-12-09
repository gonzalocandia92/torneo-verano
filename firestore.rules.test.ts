/**
 * Static Security Rules Verification Suite (Phase 1 + Phase 2 Paso 1)
 * Run via: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rulesSource = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('Global default-deny safety net is present', () => {
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('isAdmin strictly validates perfiles_usuario (rol == admin && activo == true) with zero bypass', () => {
  const isAdminBlock =
    rulesSource.match(/function isAdmin\(\)\s*\{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(isAdminBlock.includes("rol == 'admin'"));
  assert.ok(isAdminBlock.includes('activo == true'));
  assert.equal(
    isAdminBlock.includes('isBootstrap'),
    false,
    'isAdmin() must never bypass perfiles_usuario check via bootstrap email'
  );
});

test('Bootstrap creation is strictly restricted to allowlisted verified email', () => {
  const bootBlock =
    rulesSource.match(/match \/system_config\/\{docId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(bootBlock.includes('isBootstrapEmail()'));
  assert.ok(bootBlock.includes('allow update, delete: if false;'));

  const perfilesBlock =
    rulesSource.match(/match \/perfiles_usuario\/\{uid\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(perfilesBlock.includes('isBootstrapEmail()'));
  assert.ok(perfilesBlock.includes('hasActiveDelegateInvite()'));
  assert.ok(perfilesBlock.includes('allow list: if isAdmin();'));
});

test('PII collection jugadores never allows reads by public or delegates', () => {
  const jugadoresBlock =
    rulesSource.match(/match \/jugadores\/\{jugadorId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(jugadoresBlock.includes('allow get: if isValidJugadorId(jugadorId) && isAdmin();'));
  assert.ok(jugadoresBlock.includes('allow list: if isAdmin();'));
  assert.equal(jugadoresBlock.includes('if true'), false);
});

test('Team-scoped planteles_privado restricts delegate reads/writes strictly to myEquipoId()', () => {
  const privBlock =
    rulesSource.match(/match \/planteles_privado\/\{plantelId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(privBlock.includes('existing().equipo_id == myEquipoId()'));
  assert.ok(privBlock.includes('resource.data.equipo_id == myEquipoId()'));
  assert.ok(privBlock.includes('isBeforeRosterDeadline'));
});

test('invitaciones_delegados restricts writes and listing to Admin only', () => {
  const invBlock =
    rulesSource.match(/match \/invitaciones_delegados\/\{inviteId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(invBlock.includes('allow list: if isAdmin();'));
  assert.ok(invBlock.includes('isValidInvitacionDelegado(incoming(), inviteId) && isAdmin()'));
});

test('fecha_limite_lista is validated as Timestamp and compared with request.time', () => {
  assert.ok(rulesSource.includes("isOptionalTimestamp(data, 'fecha_limite_lista')"));
  assert.ok(rulesSource.includes('request.time <= torneoForCategoria(categoriaId).fecha_limite_lista'));
});

test('Public planteles_jugadores enforces opaque jugadorId, non-PII nombre_completo only, and immutable team assignment', () => {
  const plantelValidator =
    rulesSource.match(/function isValidPlantelJugador\(data, plantelId\)\s*\{[\s\S]*?\n    \}/)?.[0] ??
    '';
  assert.ok(plantelValidator.includes('isValidJugadorId(data.jugador_id)'));
  assert.ok(plantelValidator.includes("'nombre_completo'"));
  assert.equal(plantelValidator.includes('dni'), false);
  assert.equal(plantelValidator.includes('telefono'), false);
  assert.equal(plantelValidator.includes('fecha_nacimiento'), false);

  const plantelBlock =
    rulesSource.match(/match \/planteles_jugadores\/\{plantelId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(plantelBlock.includes('incoming().inscripcion_equipo_id == existing().inscripcion_equipo_id'));
});

test('Email spoofing is blocked via email_verified check', () => {
  assert.ok(rulesSource.includes('request.auth.token.email_verified == true'));
});

test('Basketball no-tie, self-match, and strict W.O. score direction rules are enforced', () => {
  assert.ok(rulesSource.includes('data.local_id != data.visitante_id'));
  assert.ok(rulesSource.includes('data.puntos_local != data.puntos_visitante'));
  assert.ok(rulesSource.includes("data.estado == 'wo_local'"));
  assert.ok(rulesSource.includes('data.puntos_local > data.puntos_visitante'));
  assert.ok(rulesSource.includes("data.estado == 'wo_visitante'"));
  assert.ok(rulesSource.includes('data.puntos_visitante > data.puntos_local'));
});

test('Composite key uniqueness and safe HTTP(S) URLs are enforced', () => {
  assert.ok(rulesSource.includes("inscripcionId == (data.categoria_id + '__' + data.equipo_id)"));
  assert.ok(rulesSource.includes("plantelId == (data.categoria_id + '__' + data.jugador_id)"));
  assert.ok(
    rulesSource.includes(
      "partidoId == ('playoff__' + data.categoria_id + '__' + data.fase + '__' + string(data.orden_llave))"
    )
  );
  assert.ok(rulesSource.includes("matches('^https?://.+')"));
});

test('Playoff matches enforce valid orden_llave bounds and immutable fase/orden_llave on update', () => {
  assert.ok(rulesSource.includes('function isValidPlayoffSlot(data, partidoId)'));
  assert.ok(rulesSource.includes('incoming().fase == existing().fase'));
  assert.ok(rulesSource.includes("incoming().get('orden_llave', null) == existing().get('orden_llave', null)"));
});

test('estadisticas_partido is publicly readable, Admin-only write, non-PII, and enforces points range and composite ID', () => {
  const validator =
    rulesSource.match(/function isValidEstadisticaPartido\(data, statId\)\s*\{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(validator.includes("hasOnly(['partido_id', 'categoria_id', 'jugador_id', 'equipo_id', 'puntos'])"));
  assert.ok(validator.includes('isValidJugadorId(data.jugador_id)'));
  assert.ok(validator.includes("statId == (data.partido_id + '__' + data.jugador_id)"));
  assert.ok(validator.includes('data.puntos is int && data.puntos >= 0 && data.puntos <= 200'));
  assert.equal(validator.includes('dni'), false);

  const matchBlock =
    rulesSource.match(/match \/estadisticas_partido\/\{statId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(matchBlock.includes('allow list: if true;'));
  assert.ok(matchBlock.includes('isValidEstadisticaPartido(incoming(), statId) && isAdmin()'));
  assert.ok(matchBlock.includes("affectedKeys().hasOnly(['puntos'])"));
});

test('public_snapshots and public_stats allow public get, deny list, restrict writes/deletes to Admin, enforce map size caps, and block reserved tournament IDs', () => {
  assert.ok(rulesSource.includes("return id in ['_index', '_equipos'];"));
  assert.ok(rulesSource.includes('!isReservedPublicSnapshotId(torneoId)'));

  const snapBlock =
    rulesSource.match(/match \/public_snapshots\/\{docId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(snapBlock.includes('allow get: if isValidId(docId);'));
  assert.ok(snapBlock.includes('allow list: if false;'));
  assert.ok(snapBlock.includes('isValidPublicIndex(incoming())'));
  assert.ok(snapBlock.includes('isValidPublicEquipos(incoming())'));
  assert.ok(snapBlock.includes('isValidPublicTorneoSnapshot(incoming())'));
  assert.ok(snapBlock.includes('allow delete: if isVerified() && isValidId(docId) && isAdmin();'));

  const statsBlock =
    rulesSource.match(/match \/public_stats\/\{categoriaId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(statsBlock.includes('allow get: if isValidId(categoriaId);'));
  assert.ok(statsBlock.includes('allow list: if false;'));
  assert.ok(statsBlock.includes('isValidPublicStats(incoming(), categoriaId) && isAdmin()'));
  assert.ok(statsBlock.includes('allow delete: if isVerified() && isValidId(categoriaId) && isAdmin();'));

  // Size caps keep documents comfortably under 1 MiB
  assert.ok(rulesSource.includes('data.torneos.size() <= 100'));
  assert.ok(rulesSource.includes('data.equipos.size() <= 400'));
  assert.ok(rulesSource.includes('data.categorias.size() <= 50'));
  assert.ok(rulesSource.includes('data.zonas.size() <= 200'));
  assert.ok(rulesSource.includes('data.inscripciones.size() <= 300'));
  assert.ok(rulesSource.includes('data.partidos.size() <= 800'));
  assert.ok(rulesSource.includes('data.partidos.size() <= 400'));
});


