/**
 * Security Rules Verification Suite (Phase 0 TDD — Dirty Dozen)
 * Run against Firebase Firestore Emulator when available:
 *   npx firebase emulators:exec "npx tsx --test firestore.rules.test.ts"
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rulesSource = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('Global default-deny safety net is present', () => {
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('PII collections (jugadores, perfiles_usuario) never allow public reads', () => {
  const jugadoresBlock = rulesSource.match(/match \/jugadores\/\{jugadorId\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(jugadoresBlock.includes('allow get: if isValidDni(jugadorId) && isAdmin();'));
  assert.ok(jugadoresBlock.includes('allow list: if isAdmin();'));

  const perfilesBlock = rulesSource.match(/match \/perfiles_usuario\/\{uid\}[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.ok(perfilesBlock.includes('request.auth.uid == uid || isAdmin()'));
  assert.ok(perfilesBlock.includes('allow list: if isAdmin();'));
});

test('Email spoofing is blocked via email_verified check', () => {
  assert.ok(rulesSource.includes('request.auth.token.email_verified == true'));
});

test('Basketball no-tie rule and self-match guard are enforced in rules', () => {
  assert.ok(rulesSource.includes('data.local_id != data.visitante_id'));
  assert.ok(rulesSource.includes('data.puntos_local != data.puntos_visitante'));
});

test('Composite key uniqueness is enforced for inscripciones and planteles', () => {
  assert.ok(rulesSource.includes("inscripcionId == (data.categoria_id + '__' + data.equipo_id)"));
  assert.ok(rulesSource.includes("plantelId == (data.categoria_id + '__' + data.jugador_id)"));
});
