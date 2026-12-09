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
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

const ADMIN = 'adminuid';
const DEL_A = 'delauid';
const DEL_B = 'delbuid';
const DEL_INACTIVE = 'delinactiveuid';
const BOOT_EMAIL = 'gonzaloismael.cg@gmail.com';
const JUG_1 = 'jug_d8ab8e2842838ce9ca81';
const JUG_2 = 'jug_f51e5504b94a38af06ff';
const JUG_NEW = 'jug_5bd25ac537073407ee27';
const JUG_EXISTING_GLOBAL = 'jug_e88e6f5358bc157bdfa7';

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
      email: 'a@x.com', nombre: 'Admin', rol: 'admin', equipo_id: null, activo: true,
    });
    await setDoc(doc(db, 'perfiles_usuario', DEL_A), {
      email: 'dela@x.com', nombre: 'Delegado A', rol: 'delegado', equipo_id: 'e1', activo: true,
    });
    await setDoc(doc(db, 'perfiles_usuario', DEL_B), {
      email: 'delb@x.com', nombre: 'Delegado B', rol: 'delegado', equipo_id: 'e2', activo: true,
    });
    await setDoc(doc(db, 'perfiles_usuario', DEL_INACTIVE), {
      email: 'inactive@x.com', nombre: 'Inactivo', rol: 'delegado', equipo_id: 'e1', activo: false,
    });

    // Tournament 1: open deadline (future Timestamp)
    await setDoc(doc(db, 'torneos', 't1'), {
      nombre: 'Torneo Abierto',
      slug: 'torneo-abierto',
      fecha_inicio: '2026-01-01',
      fecha_fin: '2026-12-31',
      fecha_limite_lista: Timestamp.fromMillis(Date.now() + 86_400_000),
      estado: 'en_curso',
      pts_victoria: 2,
      pts_derrota: 1,
      pts_wo: 0,
      logo_url: null,
    });
    await setDoc(doc(db, 'categorias', 'cat1'), {
      torneo_id: 't1', nombre: 'Libre', formato: 'todos_contra_todos',
    });

    // Tournament 2: expired deadline (past Timestamp)
    await setDoc(doc(db, 'torneos', 't_exp'), {
      nombre: 'Torneo Cerrado',
      slug: 'torneo-cerrado',
      fecha_inicio: '2026-01-01',
      fecha_fin: '2026-12-31',
      fecha_limite_lista: Timestamp.fromMillis(Date.now() - 3_600_000),
      estado: 'en_curso',
      pts_victoria: 2,
      pts_derrota: 1,
      pts_wo: 0,
      logo_url: null,
    });
    await setDoc(doc(db, 'categorias', 'cat_exp'), {
      torneo_id: 't_exp', nombre: 'Libre Cerrada', formato: 'todos_contra_todos',
    });

    await setDoc(doc(db, 'equipos', 'e1'), { nombre: 'Equipo 1', nombre_corto: 'EQ1', color_primario: '#112233' });
    await setDoc(doc(db, 'equipos', 'e2'), { nombre: 'Equipo 2', nombre_corto: 'EQ2', color_primario: '#445566' });

    await setDoc(doc(db, 'inscripciones_equipos', 'cat1__e1'), { categoria_id: 'cat1', equipo_id: 'e1', estado: 'aprobado' });
    await setDoc(doc(db, 'inscripciones_equipos', 'cat1__e2'), { categoria_id: 'cat1', equipo_id: 'e2', estado: 'aprobado' });
    await setDoc(doc(db, 'inscripciones_equipos', 'cat_exp__e1'), { categoria_id: 'cat_exp', equipo_id: 'e1', estado: 'aprobado' });

    await setDoc(doc(db, 'jugadores', JUG_1), {
      dni: '38111222', nombre: 'Juan', apellido: 'Perez', fecha_nacimiento: '2000-01-01',
    });
    await setDoc(doc(db, 'jugadores', JUG_2), {
      dni: '39222333', nombre: 'Pedro', apellido: 'Gomez', fecha_nacimiento: '1999-05-05',
    });
    await setDoc(doc(db, 'jugadores', JUG_EXISTING_GLOBAL), {
      dni: '37666777', nombre: 'Franco', apellido: 'Diaz', fecha_nacimiento: '1993-07-04',
    });

    await setDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), {
      inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: JUG_1,
      nombre_completo: 'Juan Perez', dorsal: 7, es_confederado: false, habilitado: true,
    });
    await setDoc(doc(db, 'planteles_privado', `cat1__${JUG_1}`), {
      inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', equipo_id: 'e1', jugador_id: JUG_1,
      dni: '38111222', nombre: 'Juan', apellido: 'Perez', fecha_nacimiento: '2000-01-01', telefono: null,
    });

    await setDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_2}`), {
      inscripcion_equipo_id: 'cat1__e2', categoria_id: 'cat1', jugador_id: JUG_2,
      nombre_completo: 'Pedro Gomez', dorsal: 9, es_confederado: true, habilitado: true,
    });
    await setDoc(doc(db, 'planteles_privado', `cat1__${JUG_2}`), {
      inscripcion_equipo_id: 'cat1__e2', categoria_id: 'cat1', equipo_id: 'e2', jugador_id: JUG_2,
      dni: '39222333', nombre: 'Pedro', apellido: 'Gomez', fecha_nacimiento: '1999-05-05', telefono: null,
    });

    await setDoc(doc(db, 'planteles_jugadores', `cat_exp__${JUG_1}`), {
      inscripcion_equipo_id: 'cat_exp__e1', categoria_id: 'cat_exp', jugador_id: JUG_1,
      nombre_completo: 'Juan Perez', dorsal: 7, es_confederado: false, habilitado: true,
    });
    await setDoc(doc(db, 'planteles_privado', `cat_exp__${JUG_1}`), {
      inscripcion_equipo_id: 'cat_exp__e1', categoria_id: 'cat_exp', equipo_id: 'e1', jugador_id: JUG_1,
      dni: '38111222', nombre: 'Juan', apellido: 'Perez', fecha_nacimiento: '2000-01-01', telefono: null,
    });
  });
});

const asAdmin = () => env.authenticatedContext(ADMIN, { email: 'a@x.com', email_verified: true }).firestore();
const asDelA = () => env.authenticatedContext(DEL_A, { email: 'dela@x.com', email_verified: true }).firestore();
const asDelB = () => env.authenticatedContext(DEL_B, { email: 'delb@x.com', email_verified: true }).firestore();
const asDelInactive = () => env.authenticatedContext(DEL_INACTIVE, { email: 'inactive@x.com', email_verified: true }).firestore();
const asAnon = () => env.unauthenticatedContext().firestore();

const partido = (extra: Record<string, unknown>) => ({
  categoria_id: 'cat1', fase: 'regular', numero_fecha: 1,
  local_id: 'cat1__e1', visitante_id: 'cat1__e2',
  fecha_hora: '2026-01-10T20:00', cancha: 'C1', ...extra,
});

// -----------------------------------------------------------------------------
// Phase 1 Core Regression Tests
// -----------------------------------------------------------------------------
test('anon can read public data but not jugadores, planteles_privado, invitaciones or perfiles', async () => {
  await assertSucceeds(getDocs(collection(asAnon(), 'planteles_jugadores')));
  await assertFails(getDoc(doc(asAnon(), 'jugadores', JUG_1)));
  await assertFails(getDocs(collection(asAnon(), 'planteles_privado')));
  await assertFails(getDocs(collection(asAnon(), 'invitaciones_delegados')));
  await assertFails(getDocs(collection(asAnon(), 'perfiles_usuario')));
});

test('non-admin cannot write global collections; anon cannot write', async () => {
  await assertFails(setDoc(doc(asDelA(), 'equipos', 'e9'), { nombre: 'Nuevo', nombre_corto: 'NU', color_primario: '#000000' }));
  await assertFails(setDoc(doc(asAnon(), 'equipos', 'e9'), { nombre: 'Nuevo', nombre_corto: 'NU', color_primario: '#000000' }));
});

test('verified non-bootstrap account cannot self-assign admin or create profile without invite', async () => {
  const db = env.authenticatedContext('evil', { email: 'evil@x.com', email_verified: true }).firestore();
  await assertFails(setDoc(doc(db, 'perfiles_usuario', 'evil'), {
    email: 'evil@x.com', nombre: 'E', rol: 'admin', activo: true,
  }));
  await assertFails(setDoc(doc(db, 'perfiles_usuario', 'evil'), {
    email: 'evil@x.com', nombre: 'E', rol: 'delegado', equipo_id: 'e1', activo: true,
  }));
});

test('bootstrap email can create first admin profile together with bootstrap doc', async () => {
  const db = env.authenticatedContext('boot', { email: BOOT_EMAIL, email_verified: true }).firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'system_config', 'bootstrap'), { firstAdminUid: 'boot', initialized: true });
  batch.set(doc(db, 'perfiles_usuario', 'boot'), { email: BOOT_EMAIL, nombre: 'B', rol: 'admin', activo: true });
  await assertSucceeds(batch.commit());
});

test('bootstrap email without verified email is rejected', async () => {
  const db = env.authenticatedContext('boot', { email: BOOT_EMAIL, email_verified: false }).firestore();
  await assertFails(setDoc(doc(db, 'perfiles_usuario', 'boot'), {
    email: BOOT_EMAIL, nombre: 'B', rol: 'admin', activo: true,
  }));
});

test('admin: planteles_jugadores rejects DNI-based ids and extra PII fields', async () => {
  const db = asAdmin();
  await assertFails(setDoc(doc(db, 'planteles_jugadores', 'cat1__12345678'), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: '12345678',
    nombre_completo: 'X Y', dorsal: 1, es_confederado: false, habilitado: true,
  }));
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), { dni: '38111222' }));
});

test('admin: inscripcion_equipo_id is immutable on plantel update', async () => {
  const db = asAdmin();
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), { inscripcion_equipo_id: 'cat1__e2' }));
  await assertSucceeds(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), { dorsal: 10 }));
});

test('admin: match scores - ties blocked, W.O. direction enforced', async () => {
  const db = asAdmin();
  await assertFails(setDoc(doc(db, 'partidos', 'p1'), partido({ estado: 'finalizado', puntos_local: 70, puntos_visitante: 70 })));
  await assertSucceeds(setDoc(doc(db, 'partidos', 'p2'), partido({ estado: 'finalizado', puntos_local: 75, puntos_visitante: 68 })));
  await assertFails(setDoc(doc(db, 'partidos', 'p3'), partido({ estado: 'wo_local', puntos_local: 0, puntos_visitante: 20 })));
  await assertSucceeds(setDoc(doc(db, 'partidos', 'p4'), partido({ estado: 'wo_local', puntos_local: 20, puntos_visitante: 0 })));
  await assertFails(setDoc(doc(db, 'partidos', 'p5'), partido({ estado: 'wo_visitante', puntos_local: 20, puntos_visitante: 0 })));
});

test('admin: logo/escudo URLs must be http(s) and fecha_limite_lista must be Timestamp', async () => {
  const db = asAdmin();
  const base = { nombre: 'Nuevo', nombre_corto: 'NU', color_primario: '#000000' };
  await assertFails(setDoc(doc(db, 'equipos', 'e9'), { ...base, escudo_url: 'javascript:alert(1)' }));
  await assertSucceeds(setDoc(doc(db, 'equipos', 'e9'), { ...base, escudo_url: 'https://x.com/a.png' }));

  // Reject string fecha_limite_lista, accept Timestamp
  await assertFails(updateDoc(doc(db, 'torneos', 't1'), { fecha_limite_lista: '2026-05-01T20:00:00Z' }));
  await assertSucceeds(updateDoc(doc(db, 'torneos', 't1'), {
    fecha_limite_lista: Timestamp.fromMillis(Date.now() + 172_800_000),
  }));
});

// -----------------------------------------------------------------------------
// Phase 2 · Paso 1: Delegados, Invitaciones, Privacidad DNI y Fecha Límite
// -----------------------------------------------------------------------------
test('delegate onboarding: requires active invite and enforces exact rol + equipo_id', async () => {
  const adminDb = asAdmin();
  await assertSucceeds(setDoc(doc(adminDb, 'invitaciones_delegados', 'nuevo@x.com'), {
    email: 'nuevo@x.com', equipo_id: 'e1', activo: true, creado_por: ADMIN,
  }));
  await assertSucceeds(setDoc(doc(adminDb, 'invitaciones_delegados', 'revocado@x.com'), {
    email: 'revocado@x.com', equipo_id: 'e1', activo: false, creado_por: ADMIN,
  }));

  // Delegate cannot list invitaciones_delegados or read another user's invite
  await assertFails(getDocs(collection(asDelA(), 'invitaciones_delegados')));
  await assertFails(getDoc(doc(asDelA(), 'invitaciones_delegados', 'nuevo@x.com')));
  await assertFails(setDoc(doc(asDelA(), 'invitaciones_delegados', 'hack@x.com'), {
    email: 'hack@x.com', equipo_id: 'e1', activo: true, creado_por: DEL_A,
  }));

  // Invited user can read own invite, cannot pick wrong rol or wrong equipo_id
  const invitedDb = env.authenticatedContext('newuid', { email: 'Nuevo@x.com', email_verified: true }).firestore();
  await assertSucceeds(getDoc(doc(invitedDb, 'invitaciones_delegados', 'nuevo@x.com')));
  await assertFails(setDoc(doc(invitedDb, 'perfiles_usuario', 'newuid'), {
    email: 'nuevo@x.com', nombre: 'Nuevo', rol: 'admin', equipo_id: 'e1', activo: true,
  }));
  await assertFails(setDoc(doc(invitedDb, 'perfiles_usuario', 'newuid'), {
    email: 'nuevo@x.com', nombre: 'Nuevo', rol: 'delegado', equipo_id: 'e2', activo: true,
  }));
  await assertSucceeds(setDoc(doc(invitedDb, 'perfiles_usuario', 'newuid'), {
    email: 'nuevo@x.com', nombre: 'Nuevo', rol: 'delegado', equipo_id: 'e1', activo: true,
  }));

  // Inactive invite cannot create profile
  const revokedDb = env.authenticatedContext('revuid', { email: 'revocado@x.com', email_verified: true }).firestore();
  await assertFails(setDoc(doc(revokedDb, 'perfiles_usuario', 'revuid'), {
    email: 'revocado@x.com', nombre: 'Rev', rol: 'delegado', equipo_id: 'e1', activo: true,
  }));
});

test('delegate A cannot write to team B roster (create, update, delete)', async () => {
  const db = asDelA();

  // Cannot update or delete B's existing roster entries
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_2}`), { dorsal: 55 }));
  await assertFails(deleteDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_2}`)));
  await assertFails(updateDoc(doc(db, 'planteles_privado', `cat1__${JUG_2}`), { nombre: 'Hack' }));
  await assertFails(deleteDoc(doc(db, 'planteles_privado', `cat1__${JUG_2}`)));

  // Cannot create a new player under B's inscripcion_equipo_id
  const batch = writeBatch(db);
  batch.set(doc(db, 'jugadores', JUG_NEW), {
    dni: '40333444', nombre: 'Tomas', apellido: 'Silva', fecha_nacimiento: '1997-03-09', telefono: null,
  });
  batch.set(doc(db, 'planteles_jugadores', `cat1__${JUG_NEW}`), {
    inscripcion_equipo_id: 'cat1__e2', categoria_id: 'cat1', jugador_id: JUG_NEW,
    nombre_completo: 'Tomas Silva', dorsal: 11, es_confederado: false, habilitado: true,
  });
  await assertFails(batch.commit());
});

test('inactive delegate cannot write to own team roster', async () => {
  const db = asDelInactive();
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), { dorsal: 88 }));
  await assertFails(updateDoc(doc(db, 'planteles_privado', `cat1__${JUG_1}`), { nombre: 'Cambio' }));
  await assertFails(deleteDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`)));
  await assertFails(setDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_EXISTING_GLOBAL}`), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: JUG_EXISTING_GLOBAL,
    nombre_completo: 'Franco Diaz', dorsal: 5, es_confederado: true, habilitado: true,
  }));
});

test('delegate cannot write after fecha_limite_lista; admin still can', async () => {
  const delDb = asDelA();
  await assertFails(updateDoc(doc(delDb, 'planteles_jugadores', `cat_exp__${JUG_1}`), { dorsal: 23 }));
  await assertFails(updateDoc(doc(delDb, 'planteles_privado', `cat_exp__${JUG_1}`), { nombre: 'Tarde' }));
  await assertFails(deleteDoc(doc(delDb, 'planteles_jugadores', `cat_exp__${JUG_1}`)));
  await assertFails(setDoc(doc(delDb, 'planteles_jugadores', `cat_exp__${JUG_EXISTING_GLOBAL}`), {
    inscripcion_equipo_id: 'cat_exp__e1', categoria_id: 'cat_exp', jugador_id: JUG_EXISTING_GLOBAL,
    nombre_completo: 'Franco Diaz', dorsal: 5, es_confederado: false, habilitado: true,
  }));

  // Admin bypasses deadline and can always edit
  const adminDb = asAdmin();
  await assertSucceeds(updateDoc(doc(adminDb, 'planteles_jugadores', `cat_exp__${JUG_1}`), { dorsal: 23 }));
});

test('delegate cannot change inscripcion_equipo_id, habilitado, own rol, or own equipo_id', async () => {
  const db = asDelA();
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), { inscripcion_equipo_id: 'cat1__e2' }));
  await assertFails(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), { habilitado: false }));
  await assertFails(updateDoc(doc(db, 'perfiles_usuario', DEL_A), { rol: 'admin' }));
  await assertFails(updateDoc(doc(db, 'perfiles_usuario', DEL_A), { equipo_id: 'e2' }));
  await assertFails(updateDoc(doc(db, 'perfiles_usuario', DEL_A), { activo: false }));
  await assertSucceeds(updateDoc(doc(db, 'perfiles_usuario', DEL_A), { nombre: 'Delegado A Editado' }));
});

test('delegate privacy: cannot read jugadores or other team planteles_privado; can read own team planteles_privado', async () => {
  const db = asDelA();
  // jugadores is completely unreadable for delegates
  await assertFails(getDoc(doc(db, 'jugadores', JUG_1)));
  await assertFails(getDoc(doc(db, 'jugadores', JUG_2)));
  await assertFails(getDocs(collection(db, 'jugadores')));

  // planteles_privado: cannot list all or read team B
  await assertFails(getDocs(collection(db, 'planteles_privado')));
  await assertFails(getDocs(query(collection(db, 'planteles_privado'), where('equipo_id', '==', 'e2'))));
  await assertFails(getDoc(doc(db, 'planteles_privado', `cat1__${JUG_2}`)));

  // planteles_privado: CAN read own team e1
  await assertSucceeds(getDoc(doc(db, 'planteles_privado', `cat1__${JUG_1}`)));
  await assertSucceeds(getDocs(query(collection(db, 'planteles_privado'), where('equipo_id', '==', 'e1'))));

  // Delegate B cannot read team A's planteles_privado
  await assertFails(getDoc(doc(asDelB(), 'planteles_privado', `cat1__${JUG_1}`)));
});

test('active delegate CAN enroll new player, reuse existing global player, and edit own roster before deadline', async () => {
  const db = asDelA();

  // 1. Atomic enrollment of brand-new player into own team e1
  const batchNew = writeBatch(db);
  batchNew.set(doc(db, 'jugadores', JUG_NEW), {
    dni: '40333444', nombre: 'Tomas', apellido: 'Silva', fecha_nacimiento: '1997-03-09', telefono: null,
  });
  batchNew.set(doc(db, 'planteles_jugadores', `cat1__${JUG_NEW}`), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: JUG_NEW,
    nombre_completo: 'Tomas Silva', dorsal: 11, es_confederado: true, habilitado: true,
  });
  batchNew.set(doc(db, 'planteles_privado', `cat1__${JUG_NEW}`), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', equipo_id: 'e1', jugador_id: JUG_NEW,
    dni: '40333444', nombre: 'Tomas', apellido: 'Silva', fecha_nacimiento: '1997-03-09', telefono: null,
  });
  await assertSucceeds(batchNew.commit());

  // 2. Reuse already-existing global player without reading or updating jugadores
  const batchReuse = writeBatch(db);
  batchReuse.set(doc(db, 'planteles_jugadores', `cat1__${JUG_EXISTING_GLOBAL}`), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', jugador_id: JUG_EXISTING_GLOBAL,
    nombre_completo: 'Franco Diaz', dorsal: 5, es_confederado: true, habilitado: true,
  });
  batchReuse.set(doc(db, 'planteles_privado', `cat1__${JUG_EXISTING_GLOBAL}`), {
    inscripcion_equipo_id: 'cat1__e1', categoria_id: 'cat1', equipo_id: 'e1', jugador_id: JUG_EXISTING_GLOBAL,
    dni: '37666777', nombre: 'Franco', apellido: 'Diaz', fecha_nacimiento: '1993-07-04', telefono: null,
  });
  await assertSucceeds(batchReuse.commit());

  // 3. Edit dorsal & es_confederado on own player before deadline
  await assertSucceeds(updateDoc(doc(db, 'planteles_jugadores', `cat1__${JUG_1}`), {
    dorsal: 14, es_confederado: true,
  }));

  // 4. Delete own player before deadline removes BOTH planteles_jugadores and planteles_privado
  const batchDelete = writeBatch(db);
  batchDelete.delete(doc(db, 'planteles_jugadores', `cat1__${JUG_NEW}`));
  batchDelete.delete(doc(db, 'planteles_privado', `cat1__${JUG_NEW}`));
  await assertSucceeds(batchDelete.commit());

  // Verify both documents were actually removed
  const adminDb = asAdmin();
  const deletedPublic = await assertSucceeds(getDoc(doc(adminDb, 'planteles_jugadores', `cat1__${JUG_NEW}`)));
  const deletedPrivate = await assertSucceeds(getDoc(doc(adminDb, 'planteles_privado', `cat1__${JUG_NEW}`)));
  if (deletedPublic.exists() || deletedPrivate.exists()) {
    throw new Error('Expected both planteles_jugadores and planteles_privado to be deleted');
  }

  // 5. Admin batch deletion also removes both planteles_jugadores and planteles_privado
  const adminDelBatch = writeBatch(adminDb);
  adminDelBatch.delete(doc(adminDb, 'planteles_jugadores', `cat1__${JUG_EXISTING_GLOBAL}`));
  adminDelBatch.delete(doc(adminDb, 'planteles_privado', `cat1__${JUG_EXISTING_GLOBAL}`));
  await assertSucceeds(adminDelBatch.commit());
});

// -----------------------------------------------------------------------------
// Phase 2 · Paso 3: Playoffs (Admin-Only Writes & Unique Slot Enforcement)
// -----------------------------------------------------------------------------
test('playoffs: admin can create, update score, and delete valid playoff matches; invalid slot ID or orden_llave is rejected', async () => {
  const adminDb = asAdmin();

  const validSemi = partido({
    fase: 'semis',
    orden_llave: 1,
    numero_fecha: 3,
    zona_id: null,
    estado: 'programado',
  });

  // Deterministic slot ID succeeds
  await assertSucceeds(setDoc(doc(adminDb, 'partidos', 'playoff__cat1__semis__1'), validSemi));

  // Non-deterministic ID attempting to bypass UNIQUE(categoria_id, fase, orden_llave) is rejected
  await assertFails(setDoc(doc(adminDb, 'partidos', 'random_semi_duplicate'), validSemi));

  // Mismatched orden_llave vs doc ID is rejected
  await assertFails(setDoc(doc(adminDb, 'partidos', 'playoff__cat1__semis__2'), validSemi));

  // Missing orden_llave on playoff phase is rejected
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__final__1'),
      partido({ fase: 'final', orden_llave: null, estado: 'programado' })
    )
  );

  // Out-of-range orden_llave for phase (e.g., semis > 2 or final > 1) is rejected
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__semis__3'),
      partido({ fase: 'semis', orden_llave: 3, estado: 'programado' })
    )
  );
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__final__2'),
      partido({ fase: 'final', orden_llave: 2, estado: 'programado' })
    )
  );

  // Regular match with non-null orden_llave is rejected
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'reg_with_llave'),
      partido({ fase: 'regular', orden_llave: 1, estado: 'programado' })
    )
  );

  // Admin can update playoff match score, but CANNOT mutate fase or orden_llave in place
  await assertSucceeds(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__semis__1'), {
      estado: 'finalizado',
      puntos_local: 82,
      puntos_visitante: 76,
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__semis__1'), { orden_llave: 2 })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__semis__1'), { fase: 'final' })
  );

  // Valid tercer_puesto and final succeed, and admin can delete
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__tercer_puesto__1'),
      partido({ fase: 'tercer_puesto', orden_llave: 1, estado: 'programado' })
    )
  );
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__final__1'),
      partido({ fase: 'final', orden_llave: 1, estado: 'programado' })
    )
  );
  await assertSucceeds(deleteDoc(doc(adminDb, 'partidos', 'playoff__cat1__tercer_puesto__1')));
});

test('playoffs: delegate and unauthenticated users cannot create, update, or delete playoff matches; public can read', async () => {
  const adminDb = asAdmin();
  const playoffId = 'playoff__cat1__cuartos__1';
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', playoffId),
      partido({ fase: 'cuartos', orden_llave: 1, estado: 'programado' })
    )
  );

  // Public and delegates CAN read playoff matches
  await assertSucceeds(getDoc(doc(asAnon(), 'partidos', playoffId)));
  await assertSucceeds(getDoc(doc(asDelA(), 'partidos', playoffId)));

  // Active delegate CANNOT create, update, or delete playoff matches
  await assertFails(
    setDoc(
      doc(asDelA(), 'partidos', 'playoff__cat1__cuartos__2'),
      partido({ fase: 'cuartos', orden_llave: 2, estado: 'programado' })
    )
  );
  await assertFails(
    updateDoc(doc(asDelA(), 'partidos', playoffId), {
      estado: 'finalizado',
      puntos_local: 80,
      puntos_visitante: 70,
    })
  );
  await assertFails(deleteDoc(doc(asDelA(), 'partidos', playoffId)));

  // Anon CANNOT create, update, or delete playoff matches
  await assertFails(
    setDoc(
      doc(asAnon(), 'partidos', 'playoff__cat1__cuartos__2'),
      partido({ fase: 'cuartos', orden_llave: 2, estado: 'programado' })
    )
  );
  await assertFails(updateDoc(doc(asAnon(), 'partidos', playoffId), { cancha: 'Hack' }));
  await assertFails(deleteDoc(doc(asAnon(), 'partidos', playoffId)));
});

// -----------------------------------------------------------------------------
// Phase 2 · Paso 4: Goleadores (estadisticas_partido)
// -----------------------------------------------------------------------------
test('estadisticas_partido: anon can read; only admin can create/update/delete; delegates and anon denied writes', async () => {
  const adminDb = asAdmin();
  const partidoId = 'p_stats_1';
  const statId = `${partidoId}__${JUG_1}`;

  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', partidoId),
      partido({ estado: 'finalizado', puntos_local: 78, puntos_visitante: 72 })
    )
  );

  const validStat = {
    partido_id: partidoId,
    categoria_id: 'cat1',
    jugador_id: JUG_1,
    equipo_id: 'e1',
    puntos: 22,
  };

  // Admin can create and update puntos
  await assertSucceeds(setDoc(doc(adminDb, 'estadisticas_partido', statId), validStat));
  await assertSucceeds(updateDoc(doc(adminDb, 'estadisticas_partido', statId), { puntos: 24 }));

  // Unauthenticated (anon) can get and list filtered by categoria_id
  await assertSucceeds(getDoc(doc(asAnon(), 'estadisticas_partido', statId)));
  await assertSucceeds(
    getDocs(query(collection(asAnon(), 'estadisticas_partido'), where('categoria_id', '==', 'cat1')))
  );

  // Active delegate CANNOT create, update, or delete estadisticas_partido
  await assertFails(
    setDoc(doc(asDelA(), 'estadisticas_partido', `${partidoId}__${JUG_2}`), {
      partido_id: partidoId,
      categoria_id: 'cat1',
      jugador_id: JUG_2,
      equipo_id: 'e2',
      puntos: 15,
    })
  );
  await assertFails(updateDoc(doc(asDelA(), 'estadisticas_partido', statId), { puntos: 30 }));
  await assertFails(deleteDoc(doc(asDelA(), 'estadisticas_partido', statId)));

  // Anon CANNOT create, update, or delete estadisticas_partido
  await assertFails(
    setDoc(doc(asAnon(), 'estadisticas_partido', `${partidoId}__${JUG_2}`), {
      partido_id: partidoId,
      categoria_id: 'cat1',
      jugador_id: JUG_2,
      equipo_id: 'e2',
      puntos: 10,
    })
  );
  await assertFails(updateDoc(doc(asAnon(), 'estadisticas_partido', statId), { puntos: 99 }));
  await assertFails(deleteDoc(doc(asAnon(), 'estadisticas_partido', statId)));

  // Admin can delete
  await assertSucceeds(deleteDoc(doc(adminDb, 'estadisticas_partido', statId)));
});

test('estadisticas_partido: rejects extra/PII fields, negative or out-of-range/non-int points, bad IDs, and immutable key mutations', async () => {
  const adminDb = asAdmin();
  const partidoId = 'p_stats_val';
  const statId = `${partidoId}__${JUG_1}`;

  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', partidoId),
      partido({ estado: 'finalizado', puntos_local: 80, puntos_visitante: 70 })
    )
  );

  const base = {
    partido_id: partidoId,
    categoria_id: 'cat1',
    jugador_id: JUG_1,
    equipo_id: 'e1',
    puntos: 18,
  };

  // Extra fields (including PII like dni or nombre) are rejected
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, dni: '38111222' }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, extra: 'nope' }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, nombre: 'Juan' }));

  // Negative, float, string, and >200 points are rejected
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: -1 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: 12.5 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: '18' }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: 201 }));

  // Non-deterministic doc ID and raw DNI jugador_id are rejected
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', 'random_stat_id'), base));
  await assertFails(
    setDoc(doc(adminDb, 'estadisticas_partido', `${partidoId}__38111222`), {
      ...base,
      jugador_id: '38111222',
    })
  );

  // Valid 0 points succeeds; update cannot set negative, add extra field, or mutate keys
  await assertSucceeds(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: 0 }));
  await assertFails(updateDoc(doc(adminDb, 'estadisticas_partido', statId), { puntos: -5 }));
  await assertFails(updateDoc(doc(adminDb, 'estadisticas_partido', statId), { dni: '38111222' }));
  await assertFails(updateDoc(doc(adminDb, 'estadisticas_partido', statId), { equipo_id: 'e2' }));
  await assertFails(updateDoc(doc(adminDb, 'estadisticas_partido', statId), { categoria_id: 'cat_exp' }));
});

// -----------------------------------------------------------------------------
// Phase 2.1: Precomputed Public Docs (public_snapshots & public_stats)
// -----------------------------------------------------------------------------
test('public_snapshots & public_stats: anon get succeeds, list denied, only admin writes, delegate & anon denied writes', async () => {
  const adminDb = asAdmin();
  const now = Timestamp.now();

  const validIndex = {
    torneos: {
      t1: { id: 't1', nombre: 'Torneo Abierto', slug: 'torneo-abierto', estado: 'en_curso', logo_url: null },
    },
    actualizado_en: now,
  };
  const validEquipos = {
    equipos: {
      e1: { id: 'e1', nombre: 'Equipo 1', nombre_corto: 'EQ1', escudo_url: null, color_primario: '#112233' },
    },
    actualizado_en: now,
  };
  const validTorneoSnap = {
    torneo: { id: 't1', nombre: 'Torneo Abierto', slug: 'torneo-abierto', estado: 'en_curso' },
    categorias: { cat1: { id: 'cat1', torneo_id: 't1', nombre: 'Libre', formato: 'todos_contra_todos' } },
    zonas: {},
    inscripciones: { cat1__e1: { id: 'cat1__e1', categoria_id: 'cat1', equipo_id: 'e1', estado: 'aprobado' } },
    partidos: {},
    actualizado_en: now,
  };
  const validStats = {
    categoria_id: 'cat1',
    partidos: {
      p1: [{ jugador_id: JUG_1, nombre_completo: 'Juan Perez', dorsal: 7, equipo_id: 'e1', puntos: 18 }],
    },
    actualizado_en: now,
  };

  // Admin can create and update all public snapshot & stats docs
  await assertSucceeds(setDoc(doc(adminDb, 'public_snapshots', '_index'), validIndex));
  await assertSucceeds(setDoc(doc(adminDb, 'public_snapshots', '_equipos'), validEquipos));
  await assertSucceeds(setDoc(doc(adminDb, 'public_snapshots', 't1'), validTorneoSnap));
  await assertSucceeds(setDoc(doc(adminDb, 'public_stats', 'cat1'), validStats));

  await assertSucceeds(updateDoc(doc(adminDb, 'public_snapshots', 't1'), {
    'partidos.p1': { id: 'p1', categoria_id: 'cat1', estado: 'programado' },
    actualizado_en: Timestamp.now(),
  }));
  await assertSucceeds(updateDoc(doc(adminDb, 'public_stats', 'cat1'), {
    'partidos.p2': [{ jugador_id: JUG_2, nombre_completo: 'Pedro Gomez', dorsal: 9, equipo_id: 'e2', puntos: 12 }],
    actualizado_en: Timestamp.now(),
  }));

  // Anon can `get` exact docs, CANNOT `list` either collection
  await assertSucceeds(getDoc(doc(asAnon(), 'public_snapshots', '_index')));
  await assertSucceeds(getDoc(doc(asAnon(), 'public_snapshots', '_equipos')));
  await assertSucceeds(getDoc(doc(asAnon(), 'public_snapshots', 't1')));
  await assertSucceeds(getDoc(doc(asAnon(), 'public_stats', 'cat1')));
  await assertFails(getDocs(collection(asAnon(), 'public_snapshots')));
  await assertFails(getDocs(collection(asAnon(), 'public_stats')));
  await assertFails(getDocs(collection(adminDb, 'public_snapshots')));
  await assertFails(getDocs(collection(adminDb, 'public_stats')));

  // Delegate CANNOT write or delete public_snapshots or public_stats
  await assertFails(setDoc(doc(asDelA(), 'public_snapshots', '_index'), validIndex));
  await assertFails(updateDoc(doc(asDelA(), 'public_snapshots', '_equipos'), { actualizado_en: Timestamp.now() }));
  await assertFails(setDoc(doc(asDelA(), 'public_snapshots', 't1'), validTorneoSnap));
  await assertFails(deleteDoc(doc(asDelA(), 'public_snapshots', 't1')));
  await assertFails(setDoc(doc(asDelA(), 'public_stats', 'cat1'), validStats));
  await assertFails(deleteDoc(doc(asDelA(), 'public_stats', 'cat1')));

  // Anon CANNOT write or delete public_snapshots or public_stats
  await assertFails(setDoc(doc(asAnon(), 'public_snapshots', '_index'), validIndex));
  await assertFails(setDoc(doc(asAnon(), 'public_snapshots', 't1'), validTorneoSnap));
  await assertFails(setDoc(doc(asAnon(), 'public_stats', 'cat1'), validStats));

  // Admin CAN delete public_snapshots & public_stats (for Reset / tournament deletion)
  await assertSucceeds(deleteDoc(doc(adminDb, 'public_snapshots', 't1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'public_stats', 'cat1')));
});

test('public_snapshots & torneos: rejects reserved tournament IDs, invalid fields, and maps exceeding size caps', async () => {
  const adminDb = asAdmin();
  const now = Timestamp.now();

  // Reserved tournament IDs _index and _equipos cannot be created in /torneos
  const validTorneoPayload = {
    nombre: 'Torneo Reservado',
    slug: 'torneo-reservado',
    fecha_inicio: '2026-01-01',
    fecha_fin: '2026-12-31',
    fecha_limite_lista: null,
    estado: 'en_curso',
    pts_victoria: 2,
    pts_derrota: 1,
    pts_wo: 0,
    logo_url: null,
  };
  await assertFails(setDoc(doc(adminDb, 'torneos', '_index'), validTorneoPayload));
  await assertFails(setDoc(doc(adminDb, 'torneos', '_equipos'), validTorneoPayload));

  // Extra fields (e.g. planteles or equipos inside tournament snapshot) are rejected
  await assertFails(setDoc(doc(adminDb, 'public_snapshots', 't1'), {
    torneo: { id: 't1' },
    categorias: {},
    zonas: {},
    inscripciones: {},
    partidos: {},
    planteles: {},
    actualizado_en: now,
  }));
  await assertFails(setDoc(doc(adminDb, 'public_snapshots', '_index'), {
    torneos: {},
    extra: true,
    actualizado_en: now,
  }));
  await assertFails(setDoc(doc(adminDb, 'public_stats', 'cat1'), {
    categoria_id: 'cat1',
    partidos: {},
    dni: '38111222',
    actualizado_en: now,
  }));
  // Mismatched categoria_id in public_stats rejected
  await assertFails(setDoc(doc(adminDb, 'public_stats', 'cat1'), {
    categoria_id: 'cat_other',
    partidos: {},
    actualizado_en: now,
  }));

  // Maps exceeding size limits are rejected (torneos > 100, categorias > 50, public_stats.partidos > 400)
  const tooManyTorneos: Record<string, unknown> = {};
  for (let i = 0; i <= 100; i += 1) {
    tooManyTorneos[`t_${i}`] = { id: `t_${i}` };
  }
  await assertFails(setDoc(doc(adminDb, 'public_snapshots', '_index'), {
    torneos: tooManyTorneos,
    actualizado_en: now,
  }));

  const tooManyCats: Record<string, unknown> = {};
  for (let i = 0; i <= 50; i += 1) {
    tooManyCats[`c_${i}`] = { id: `c_${i}` };
  }
  await assertFails(setDoc(doc(adminDb, 'public_snapshots', 't1'), {
    torneo: { id: 't1' },
    categorias: tooManyCats,
    zonas: {},
    inscripciones: {},
    partidos: {},
    actualizado_en: now,
  }));

  const tooManyStatsPartidos: Record<string, unknown> = {};
  for (let i = 0; i <= 400; i += 1) {
    tooManyStatsPartidos[`p_${i}`] = [];
  }
  await assertFails(setDoc(doc(adminDb, 'public_stats', 'cat1'), {
    categoria_id: 'cat1',
    partidos: tooManyStatsPartidos,
    actualizado_en: now,
  }));
});


