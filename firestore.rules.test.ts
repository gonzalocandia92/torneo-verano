/**
 * Security Rules Verification Suite (Audited Phase 1 Rules)
 * Run via:
 *   npx --yes tsx --test firestore.rules.test.ts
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
  assert.ok(isAdminBlock.includes("data.rol == 'admin'"));
  assert.ok(isAdminBlock.includes('data.activo == true'));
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
  assert.ok(perfilesBlock.includes('allow list: if isAdmin();'));
});

test('PII collection jugadores is Admin-only and keyed by opaque hashed jugadorId', () => {
  const jugadoresBlock =
    rulesSource.match(/match \/jugadores\/\{jugadorId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(jugadoresBlock.includes('allow get: if isValidJugadorId(jugadorId) && isAdmin();'));
  assert.ok(jugadoresBlock.includes('allow list: if isAdmin();'));
  assert.equal(jugadoresBlock.includes('if true'), false);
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
  assert.ok(rulesSource.includes("matches('^https?://.+')"));
});
