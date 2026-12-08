/**
 * Behavioral Firestore rules tests (run against the emulator).
 *   npm run test:rules
 */
import test, { before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, getDocs, collection } from 'firebase/firestore';

let env: RulesTestEnvironment;

const ADMIN = 'adminuid';
const OTHER = 'otheruid';
const BOOT_EMAIL = 'gonzaloismael.cg@gmail.com';
const JUG = 'jug_0123456789abcdef0123';

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'torneo-rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
after(async () => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'perfiles_usuario', ADMIN), {
      email: 'a@x.com', nombre: 'A', rol: 'admin', activo: true,
    });
    await setDoc(doc(db, 'perfiles_usuario', OTHER), {
      email: 'o@x.com', nombre: 'O', rol: 'delegado', activo: true,
    });
    await setDoc(doc(db, 'categorias', 'cat1'), { torneo_id: 't1', nombre: 'Libre', formato: 'todos_contra_todos' });
    await setDoc(doc(db, 'equipos', 'e1'), { nombre: 'Equipo 1', nombre_corto: 'EQ1', color_primario: '#112233' });
    await setDoc(doc(db, 'inscripciones_equipos', 'cat1__e1'), { categoria_id: 'cat1', equipo_id: 'e1', estado: 'aprobado' });
    await setDoc(doc(db, 'inscripciones_equipos', 'cat1__e2'), { categoria_id: 'cat1', equipo_id: 'e2', estado: 'aprobado' });
    await setDoc(doc(db, 'jugadores', JUG), {
      dni: '12345678', nombre: 'Juan', apellido: 'Perez', fecha_nacimiento: '2000-01-01',
    });
    await setDoc(doc(db, 'planteles_jugadores', `cat1__${JUG}`), {
      inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: JUG,
      nombre_completo: 'Juan Perez', dorsal: 7, es_confederado: false, habilitado: true,
    });
  });
});

const asAdmin = () => env.authenticatedContext(ADMIN, { email: 'a@x.com', email_verified: true }).firestore();
const asOther = () => env.authenticatedContext(OTHER, { email: 'o@x.com', email_verified: true }).firestore();
const asAnon = () => env.unauthenticatedContext().firestore();

const partido = (extra: Record<string, unknown>) => ({
  categoria_id: 'cat1', fase: 'regular', numero_fecha: 1,
  local_id: 'cat1__e1', visitante_id: 'cat1__e2',
  fecha_hora: '2026-01-10T20:00', cancha: 'C1', ...extra,
});

test('anon can read public data but not jugadores or perfiles', async () => {
  await assertSucceeds(getDocs(collection(asAnon(), 'planteles_jugadores')));
  await assertFails(getDoc(doc(asAnon(), 'jugadores', JUG)));
  await assertFails(getDocs(collection(asAnon(), 'perfiles_usuario')));
});

test('non-admin cannot write; anon cannot write', async () => {
  await assertFails(setDoc(doc(asOther(), 'equipos', 'e9'), { nombre: 'Nuevo', nombre_corto: 'NU', color_primario: '#000000' }));
  await assertFails(setDoc(doc(asAnon(), 'equipos', 'e9'), { nombre: 'Nuevo', nombre_corto: 'NU', color_primario: '#000000' }));
});

test('verified non-bootstrap account cannot self-assign admin', async () => {
  const db = env.authenticatedContext('evil', { email: 'evil@x.com', email_verified: true }).firestore();
  await assertFails(setDoc(doc(db, 'perfiles_usuario', 'evil'), { email: 'evil@x.com', nombre: 'E', rol: 'admin', activo: true }));
});

test('bootstrap email can create first admin profile together with bootstrap doc', async () => {
  const db = env.authenticatedContext('boot', { email: BOOT_EMAIL, email_verified: true }).firestore();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'system_config', 'bootstrap'), { firstAdminUid: 'boot', initialized: true });
  batch.set(doc(db, 'perfiles_usuario', 'boot'), { email: BOOT_EMAIL, nombre: 'B', rol: 'admin', activo: true });
  await assertSucceeds(batch.commit());
});

test('bootstrap email without verified email is rejected', async () => {
  const db = env.authenticatedContext('boot', { email: BOOT_EMAIL, email_verified: false }).firestore();
  await assertFails(setDoc(doc(db, 'perfiles_usuario', 'boot'), { email: BOOT_EMAIL, nombre: 'B', rol: 'admin', activo: true }));
});

test('admin: planteles_jugadores rejects DNI-based ids and extra PII fields', async () => {
  const db = asAdmin();
  await assertFails(setDoc(doc(db, 'planteles_jugadores', 'cat1__12345678'), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: '12345678',
    nombre_completo: 'X Y', dorsal: 1, es_confederado: false, habilitado: true,
  }));
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG}`), { dni: '12345678' }));
});

test('admin: inscripcion_equipo_id is immutable on plantel update', async () => {
  const db = asAdmin();
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG}`), { inscripcion_equipo_id: 'cat1__e2' }));
  await assertSucceeds(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG}`), { dorsal: 10 }));
});

test('admin: match scores - ties blocked, W.O. direction enforced', async () => {
  const db = asAdmin();
  await assertFails(setDoc(doc(db, 'partidos', 'p1'), partido({ estado: 'finalizado', puntos_local: 70, puntos_visitante: 70 })));
  await assertSucceeds(setDoc(doc(db, 'partidos', 'p2'), partido({ estado: 'finalizado', puntos_local: 75, puntos_visitante: 68 })));
  await assertFails(setDoc(doc(db, 'partidos', 'p3'), partido({ estado: 'wo_local', puntos_local: 0, puntos_visitante: 20 })));
  await assertSucceeds(setDoc(doc(db, 'partidos', 'p4'), partido({ estado: 'wo_local', puntos_local: 20, puntos_visitante: 0 })));
  await assertFails(setDoc(doc(db, 'partidos', 'p5'), partido({ estado: 'wo_visitante', puntos_local: 20, puntos_visitante: 0 })));
});

test('admin: logo/escudo URLs must be http(s)', async () => {
  const db = asAdmin();
  const base = { nombre: 'Nuevo', nombre_corto: 'NU', color_primario: '#000000' };
  await assertFails(setDoc(doc(db, 'equipos', 'e9'), { ...base, escudo_url: 'javascript:alert(1)' }));
  await assertSucceeds(setDoc(doc(db, 'equipos', 'e9'), { ...base, escudo_url: 'https://x.com/a.png' }));
});
