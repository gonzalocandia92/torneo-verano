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

test('Composite key uniqueness and HTTPS-only URLs are enforced', () => {
  assert.ok(rulesSource.includes("inscripcionId == (data.categoria_id + '__' + data.equipo_id)"));
  assert.ok(rulesSource.includes("plantelId == (data.categoria_id + '__' + data.jugador_id)"));
  assert.ok(
    rulesSource.includes(
      "'playoff__' + data.categoria_id + '__' + data.copa_id + '__' + data.fase + '__' + string(data.orden_llave)"
    )
  );
  assert.ok(rulesSource.includes("matches('^https://.+')"));
  assert.equal(rulesSource.includes('https?://'), false, 'http:// must never be allowed');
});

test('Playoff matches enforce valid copa_id in category, orden_llave bounds, and immutable fase/copa_id/orden_llave on update', () => {
  assert.ok(rulesSource.includes('function isValidPlayoffSlot(data, partidoId)'));
  assert.ok(rulesSource.includes('function hasValidPlayoffCopa(data)'));
  assert.ok(rulesSource.includes('incoming().fase == existing().fase'));
  assert.ok(rulesSource.includes("incoming().get('copa_id', null) == existing().get('copa_id', null)"));
  assert.ok(rulesSource.includes("incoming().get('orden_llave', null) == existing().get('orden_llave', null)"));
});

test('estadisticas_partido is publicly readable, Admin-only write, non-PII, and enforces all 6 basketball stats ranges including negative valoracion', () => {
  const validator =
    rulesSource.match(/function isValidEstadisticaPartido\(data, statId\)\s*\{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(validator.includes("'puntos', 'rebotes', 'asistencias', 'robos', 'tapones', 'valoracion'"));
  assert.ok(validator.includes('isValidJugadorId(data.jugador_id)'));
  assert.ok(validator.includes("statId == (data.partido_id + '__' + data.jugador_id)"));
  assert.ok(validator.includes('data.puntos is int && data.puntos >= 0 && data.puntos <= 200'));
  assert.ok(validator.includes('data.rebotes is int && data.rebotes >= 0 && data.rebotes <= 100'));
  assert.ok(validator.includes('data.valoracion is int && data.valoracion >= -50 && data.valoracion <= 200'));
  assert.equal(validator.includes('dni'), false);

  const matchBlock =
    rulesSource.match(/match \/estadisticas_partido\/\{statId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(matchBlock.includes('allow get: if isValidId(statId);'));
  assert.ok(matchBlock.includes('allow list: if isAdmin();'));
  assert.ok(matchBlock.includes('isValidEstadisticaPartido(incoming(), statId) && isAdmin()'));
  assert.ok(matchBlock.includes("'puntos', 'rebotes', 'asistencias', 'robos', 'tapones', 'valoracion'"));
});

test('Phase 2.3: base collections restrict list to Admin, planteles_jugadores caps public list <= 60, copas_playoff keys are fixed, and parciales/partidos are strictly validated', () => {
  for (const col of [
    'torneos',
    'categorias',
    'zonas',
    'equipos',
    'inscripciones_equipos',
    'partidos',
    'estadisticas_partido',
  ]) {
    const block =
      rulesSource.match(new RegExp(`match \\/${col}\\/\\{[^}]+\\}[\\s\\S]*?\\n    \\}`))?.[0] ?? '';
    assert.ok(block.includes('allow list: if isAdmin();'), `${col} must restrict list to isAdmin()`);
    assert.equal(block.includes('allow list: if true;'), false, `${col} must not allow public list`);
  }

  const plantelBlock =
    rulesSource.match(/match \/planteles_jugadores\/\{plantelId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(
    plantelBlock.includes('request.query.limit != null && request.query.limit <= 60'),
    'planteles_jugadores must enforce query limit <= 60 for non-admins'
  );

  assert.ok(rulesSource.includes("function isValidCopasPlayoff(copas)"));
  assert.ok(rulesSource.includes("['oro', 'plata', 'bronce', 'playoffs']"));
  assert.ok(rulesSource.includes('function isValidParcialElement(parciales, idx)'));
  assert.ok(rulesSource.includes("data.local_id.split('__')[0] == data.categoria_id"));
  assert.ok(rulesSource.includes("data.visitante_id.split('__')[0] == data.categoria_id"));
});

test('Phase 2.2 tournament theme, quota, category playoff cups, and delegate team profile atomic _equipos consistency are enforced', () => {
  assert.ok(rulesSource.includes('function isValidTemaVisual(tema)'));
  assert.ok(rulesSource.includes("isOptionalIntRange(data, 'max_jugadores_plantel', 0, 100)"));
  assert.ok(rulesSource.includes('isValidCopasPlayoff(data.copas_playoff)'));
  assert.ok(rulesSource.includes("isOptionalString(data, 'descripcion', 300)"));

  const equiposBlock =
    rulesSource.match(/match \/equipos\/\{equipoId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(equiposBlock.includes('isActiveDelegate()'));
  assert.ok(equiposBlock.includes('equipoId == myEquipoId()'));
  assert.ok(equiposBlock.includes('incoming().color_primario == existing().color_primario'));
  assert.ok(equiposBlock.includes("'nombre', 'nombre_corto', 'escudo_url', 'descripcion'"));

  const delegateSnapHelper =
    rulesSource.match(/function isValidDelegatePublicEquiposUpdate\(equipoId\)\s*\{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(delegateSnapHelper.includes('equipoId in existing().equipos'));
  assert.ok(delegateSnapHelper.includes('incoming().equipos.diff(existing().equipos).affectedKeys().hasOnly([equipoId])'));
  assert.ok(delegateSnapHelper.includes('getAfter(/databases/$(database)/documents/equipos/$(equipoId)).data'));
});

test('public_snapshots and public_stats allow public get, deny list, enforce map size caps, and block reserved tournament IDs', () => {
  assert.ok(rulesSource.includes("return id in ['_index', '_equipos'];"));
  assert.ok(rulesSource.includes('!isReservedPublicSnapshotId(torneoId)'));

  const snapBlock =
    rulesSource.match(/match \/public_snapshots\/\{docId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(snapBlock.includes('allow get: if isValidId(docId);'));
  assert.ok(snapBlock.includes('allow list: if false;'));
  assert.ok(snapBlock.includes('isValidPublicIndex(incoming())'));
  assert.ok(snapBlock.includes('isValidPublicEquipos(incoming())'));
  assert.ok(snapBlock.includes('isValidPublicTorneoSnapshot(incoming())'));
  assert.ok(snapBlock.includes('isValidDelegatePublicEquiposUpdate(myEquipoId())'));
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



