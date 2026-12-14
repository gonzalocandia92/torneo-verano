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
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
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
      torneo_id: 't1',
      nombre: 'Libre',
      formato: 'zonas_y_playoffs',
      copas_playoff: { oro: 'Copa de Oro', plata: 'Copa de Plata' },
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
      torneo_id: 't_exp',
      nombre: 'Libre Cerrada',
      formato: 'todos_contra_todos',
      copas_playoff: {},
    });

    await setDoc(doc(db, 'equipos', 'e1'), {
      nombre: 'Equipo 1',
      nombre_corto: 'EQ1',
      escudo_url: null,
      color_primario: '#112233',
      descripcion: null,
    });
    await setDoc(doc(db, 'equipos', 'e2'), {
      nombre: 'Equipo 2',
      nombre_corto: 'EQ2',
      escudo_url: null,
      color_primario: '#445566',
      descripcion: null,
    });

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
test('anon can read public data with bounded planteles list, but not jugadores, planteles_privado, invitaciones or perfiles', async () => {
  await assertSucceeds(getDocs(query(collection(asAnon(), 'planteles_jugadores'), limit(60))));
  await assertFails(getDocs(collection(asAnon(), 'planteles_jugadores')));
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
// Phase 2 · Paso 3 + Phase 2.2: Playoffs by Cup (Admin-Only & Unique Slot IDs)
// -----------------------------------------------------------------------------
test('playoffs: admin can create Oro & Plata with same fase/orden_llave; invalid copa_id, regular copa_id, or missing copa in ID is rejected', async () => {
  const adminDb = asAdmin();

  const validSemiOro = partido({
    fase: 'semis',
    copa_id: 'oro',
    orden_llave: 1,
    numero_fecha: 3,
    zona_id: null,
    estado: 'programado',
  });
  const validSemiPlata = partido({
    fase: 'semis',
    copa_id: 'plata',
    orden_llave: 1,
    numero_fecha: 3,
    zona_id: null,
    estado: 'programado',
  });

  // Deterministic slot IDs for BOTH Oro and Plata semis #1 coexist cleanly
  await assertSucceeds(setDoc(doc(adminDb, 'partidos', 'playoff__cat1__oro__semis__1'), validSemiOro));
  await assertSucceeds(setDoc(doc(adminDb, 'partidos', 'playoff__cat1__plata__semis__1'), validSemiPlata));

  // Old ID without copa_id or non-deterministic ID is rejected
  await assertFails(setDoc(doc(adminDb, 'partidos', 'playoff__cat1__semis__1'), validSemiOro));
  await assertFails(setDoc(doc(adminDb, 'partidos', 'random_semi_duplicate'), validSemiOro));

  // Non-existent copa_id in category's copas_playoff is rejected
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__bronce__semis__1'),
      partido({ fase: 'semis', copa_id: 'bronce', orden_llave: 1, estado: 'programado' })
    )
  );

  // Regular match with non-null copa_id or orden_llave is rejected
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'reg_with_copa'),
      partido({ fase: 'regular', copa_id: 'oro', orden_llave: null, estado: 'programado' })
    )
  );
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'reg_with_llave'),
      partido({ fase: 'regular', copa_id: null, orden_llave: 1, estado: 'programado' })
    )
  );

  // Out-of-range orden_llave for phase (e.g., semis > 2 or final > 1) is rejected
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__oro__semis__3'),
      partido({ fase: 'semis', copa_id: 'oro', orden_llave: 3, estado: 'programado' })
    )
  );
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__oro__final__2'),
      partido({ fase: 'final', copa_id: 'oro', orden_llave: 2, estado: 'programado' })
    )
  );

  // Admin can update playoff match score, but CANNOT mutate fase, copa_id, or orden_llave
  await assertSucceeds(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__oro__semis__1'), {
      estado: 'finalizado',
      puntos_local: 82,
      puntos_visitante: 76,
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__oro__semis__1'), { orden_llave: 2 })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__oro__semis__1'), { copa_id: 'plata' })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'partidos', 'playoff__cat1__oro__semis__1'), { fase: 'final' })
  );

  // Valid tercer_puesto and final succeed, and admin can delete
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__oro__tercer_puesto__1'),
      partido({ fase: 'tercer_puesto', copa_id: 'oro', orden_llave: 1, estado: 'programado' })
    )
  );
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', 'playoff__cat1__oro__final__1'),
      partido({ fase: 'final', copa_id: 'oro', orden_llave: 1, estado: 'programado' })
    )
  );
  await assertSucceeds(deleteDoc(doc(adminDb, 'partidos', 'playoff__cat1__oro__tercer_puesto__1')));
});

test('playoffs: delegate and unauthenticated users cannot create, update, or delete playoff matches; public can read', async () => {
  const adminDb = asAdmin();
  const playoffId = 'playoff__cat1__oro__cuartos__1';
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', playoffId),
      partido({ fase: 'cuartos', copa_id: 'oro', orden_llave: 1, estado: 'programado' })
    )
  );

  // Public and delegates CAN read playoff matches
  await assertSucceeds(getDoc(doc(asAnon(), 'partidos', playoffId)));
  await assertSucceeds(getDoc(doc(asDelA(), 'partidos', playoffId)));

  // Active delegate CANNOT create, update, or delete playoff matches
  await assertFails(
    setDoc(
      doc(asDelA(), 'partidos', 'playoff__cat1__oro__cuartos__2'),
      partido({ fase: 'cuartos', copa_id: 'oro', orden_llave: 2, estado: 'programado' })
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
      doc(asAnon(), 'partidos', 'playoff__cat1__oro__cuartos__2'),
      partido({ fase: 'cuartos', copa_id: 'oro', orden_llave: 2, estado: 'programado' })
    )
  );
  await assertFails(updateDoc(doc(asAnon(), 'partidos', playoffId), { cancha: 'Hack' }));
  await assertFails(deleteDoc(doc(asAnon(), 'partidos', playoffId)));
});

// -----------------------------------------------------------------------------
// Phase 2 · Paso 4 + Phase 2.2: Full Basketball Stats (estadisticas_partido)
// -----------------------------------------------------------------------------
test('estadisticas_partido: anon can read; only admin writes 6 stats incl negative valoracion; delegates & anon denied', async () => {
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
    rebotes: 6,
    asistencias: 5,
    robos: 2,
    tapones: 1,
    valoracion: 26,
  };

  // Admin can create and update all 6 stats including negative valoracion (-3)
  await assertSucceeds(setDoc(doc(adminDb, 'estadisticas_partido', statId), validStat));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'estadisticas_partido', statId), {
      puntos: 4,
      rebotes: 2,
      asistencias: 0,
      robos: 0,
      tapones: 0,
      valoracion: -3,
    })
  );

  // Unauthenticated (anon) can `get` exact stat doc, CANNOT `list` estadisticas_partido (Admin can)
  await assertSucceeds(getDoc(doc(asAnon(), 'estadisticas_partido', statId)));
  await assertFails(
    getDocs(query(collection(asAnon(), 'estadisticas_partido'), where('categoria_id', '==', 'cat1')))
  );
  await assertSucceeds(
    getDocs(query(collection(adminDb, 'estadisticas_partido'), where('categoria_id', '==', 'cat1')))
  );

  // Active delegate CANNOT create, update, or delete estadisticas_partido
  await assertFails(
    setDoc(doc(asDelA(), 'estadisticas_partido', `${partidoId}__${JUG_2}`), {
      ...validStat,
      jugador_id: JUG_2,
      equipo_id: 'e2',
    })
  );
  await assertFails(updateDoc(doc(asDelA(), 'estadisticas_partido', statId), { puntos: 30 }));
  await assertFails(deleteDoc(doc(asDelA(), 'estadisticas_partido', statId)));

  // Anon CANNOT create, update, or delete estadisticas_partido
  await assertFails(
    setDoc(doc(asAnon(), 'estadisticas_partido', `${partidoId}__${JUG_2}`), {
      ...validStat,
      jugador_id: JUG_2,
      equipo_id: 'e2',
    })
  );
  await assertFails(updateDoc(doc(asAnon(), 'estadisticas_partido', statId), { puntos: 99 }));
  await assertFails(deleteDoc(doc(asAnon(), 'estadisticas_partido', statId)));

  // Admin can delete
  await assertSucceeds(deleteDoc(doc(adminDb, 'estadisticas_partido', statId)));
});

test('estadisticas_partido: rejects extra/PII fields, out-of-range stats (>100 rebotes, valoracion <-50), bad IDs, and immutable key mutations', async () => {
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
    rebotes: 5,
    asistencias: 3,
    robos: 1,
    tapones: 1,
    valoracion: 19,
  };

  // Extra fields (including PII like dni or nombre) are rejected
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, dni: '38111222' }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, extra: 'nope' }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, nombre: 'Juan' }));

  // Out-of-range / wrong-type stats are rejected
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: -1 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: 201 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, rebotes: 101 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, rebotes: -1 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, asistencias: 101 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, valoracion: -51 }));
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, valoracion: 201 }));

  // Missing required new stat fields rejected
  await assertFails(
    setDoc(doc(adminDb, 'estadisticas_partido', statId), {
      partido_id: partidoId,
      categoria_id: 'cat1',
      jugador_id: JUG_1,
      equipo_id: 'e1',
      puntos: 10,
    })
  );

  // Non-deterministic doc ID and raw DNI jugador_id are rejected
  await assertFails(setDoc(doc(adminDb, 'estadisticas_partido', 'random_stat_id'), base));
  await assertFails(
    setDoc(doc(adminDb, 'estadisticas_partido', `${partidoId}__38111222`), {
      ...base,
      jugador_id: '38111222',
    })
  );

  // Valid negative valoracion (-50) succeeds; invalid updates rejected
  await assertSucceeds(
    setDoc(doc(adminDb, 'estadisticas_partido', statId), { ...base, puntos: 0, valoracion: -50 })
  );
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

// -----------------------------------------------------------------------------
// Phase 2.2: Tournament Theme/Quota & Delegate Team Profile + _equipos Consistency
// -----------------------------------------------------------------------------
test('torneos: admin can save valid tema_visual & max_jugadores_plantel; invalid hex, non-http url, out-of-range quota, or extra keys rejected', async () => {
  const adminDb = asAdmin();

  const validTema = {
    color_primario: '#DC2626',
    color_secundario: '#1D4ED8',
    color_acento: '#EAB308',
    banner_url: 'https://example.com/banner.jpg',
  };

  await assertSucceeds(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      max_jugadores_plantel: 20,
      tema_visual: validTema,
    })
  );

  // Invalid hex color rejected
  await assertFails(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      tema_visual: { ...validTema, color_primario: 'red' },
    })
  );

  // Non-http(s) banner_url rejected
  await assertFails(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      tema_visual: { ...validTema, banner_url: 'javascript:alert(1)' },
    })
  );

  // Unknown key inside tema_visual or torneo rejected
  await assertFails(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      tema_visual: { ...validTema, extra_theme_key: '#000000' },
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      campo_desconocido: true,
    })
  );

  // Out-of-range max_jugadores_plantel (< 0 or > 100) rejected
  await assertFails(updateDoc(doc(adminDb, 'torneos', 't1'), { max_jugadores_plantel: -1 }));
  await assertFails(updateDoc(doc(adminDb, 'torneos', 't1'), { max_jugadores_plantel: 101 }));
});

test('delegate team profile: active delegate A updates own equipos/e1 + matching _equipos atomically; tampering, team B, color_primario, inactive, or anon denied', async () => {
  const adminDb = asAdmin();
  const now = Timestamp.now();

  // Seed public_snapshots/_equipos with e1 and e2
  await assertSucceeds(
    setDoc(doc(adminDb, 'public_snapshots', '_equipos'), {
      equipos: {
        e1: {
          id: 'e1',
          nombre: 'Equipo 1',
          nombre_corto: 'EQ1',
          escudo_url: null,
          color_primario: '#112233',
          descripcion: null,
        },
        e2: {
          id: 'e2',
          nombre: 'Equipo 2',
          nombre_corto: 'EQ2',
          escudo_url: null,
          color_primario: '#445566',
          descripcion: null,
        },
      },
      actualizado_en: now,
    })
  );

  const delA = asDelA();

  // 1. Valid atomic batch updating equipos/e1 + matching public_snapshots/_equipos.equipos.e1 SUCCEEDS
  const validBatch = writeBatch(delA);
  validBatch.update(doc(delA, 'equipos', 'e1'), {
    nombre: 'Club Regatas Editado',
    nombre_corto: 'REG',
    escudo_url: 'https://example.com/escudo.png',
    descripcion: 'Base juvenil y juego rápido.',
  });
  validBatch.update(doc(delA, 'public_snapshots', '_equipos'), {
    'equipos.e1': {
      id: 'e1',
      nombre: 'Club Regatas Editado',
      nombre_corto: 'REG',
      escudo_url: 'https://example.com/escudo.png',
      color_primario: '#112233',
      descripcion: 'Base juvenil y juego rápido.',
    },
    actualizado_en: Timestamp.now(),
  });
  await assertSucceeds(validBatch.commit());

  // 2. Delegate A editing team B (equipos/e2) DENIED
  await assertFails(updateDoc(doc(delA, 'equipos', 'e2'), { nombre: 'Hack Equipo 2' }));

  // 3. Delegate A changing color_primario on own team DENIED
  await assertFails(updateDoc(doc(delA, 'equipos', 'e1'), { color_primario: '#FF0000' }));

  // 4. Delegate A publishing mismatched values to _equipos (spoofing public doc vs equipos/e1) DENIED
  const spoofBatch = writeBatch(delA);
  spoofBatch.update(doc(delA, 'equipos', 'e1'), { nombre: 'Nombre Real' });
  spoofBatch.update(doc(delA, 'public_snapshots', '_equipos'), {
    'equipos.e1': {
      id: 'e1',
      nombre: 'Nombre Falso En Publico',
      nombre_corto: 'REG',
      escudo_url: 'https://example.com/escudo.png',
      color_primario: '#112233',
      descripcion: 'Base juvenil y juego rápido.',
    },
    actualizado_en: Timestamp.now(),
  });
  await assertFails(spoofBatch.commit());

  // 5. Delegate A touching another team's entry in _equipos DENIED
  await assertFails(
    updateDoc(doc(delA, 'public_snapshots', '_equipos'), {
      'equipos.e2': {
        id: 'e2',
        nombre: 'Hack',
        nombre_corto: 'HCK',
        escudo_url: null,
        color_primario: '#445566',
        descripcion: null,
      },
      actualizado_en: Timestamp.now(),
    })
  );

  // 6. Delegate A creating or deleting entries in _equipos DENIED
  await assertFails(
    updateDoc(doc(delA, 'public_snapshots', '_equipos'), {
      'equipos.e3': {
        id: 'e3',
        nombre: 'Fake 3',
        nombre_corto: 'FK3',
        escudo_url: null,
        color_primario: '#000000',
        descripcion: null,
      },
      actualizado_en: Timestamp.now(),
    })
  );
  await assertFails(
    updateDoc(doc(delA, 'public_snapshots', '_equipos'), {
      'equipos.e1': deleteField(),
      actualizado_en: Timestamp.now(),
    })
  );

  // 7. Inactive delegate & unauthenticated user DENIED
  const delInactive = asDelInactive();
  await assertFails(updateDoc(doc(delInactive, 'equipos', 'e1'), { descripcion: 'Inactivo' }));
  await assertFails(updateDoc(doc(asAnon(), 'equipos', 'e1'), { descripcion: 'Anon' }));
});

// -----------------------------------------------------------------------------
// Phase 2.3: Hardening — Closed Public List, Limit<=60, HTTPS-only, Strict Maps/Partidos/Parciales & 40-doc Stats Batch
// -----------------------------------------------------------------------------
test('A.2.1: list on all 7 base collections is denied for anon and delegate, allowed for admin', async () => {
  const cols = [
    'torneos',
    'categorias',
    'zonas',
    'equipos',
    'inscripciones_equipos',
    'partidos',
    'estadisticas_partido',
  ] as const;

  for (const colName of cols) {
    await assertFails(getDocs(collection(asAnon(), colName)));
    await assertFails(getDocs(collection(asDelA(), colName)));
    await assertSucceeds(getDocs(collection(asAdmin(), colName)));
  }

  // Point `get` remains allowed for public
  await assertSucceeds(getDoc(doc(asAnon(), 'torneos', 't1')));
  await assertSucceeds(getDoc(doc(asAnon(), 'equipos', 'e1')));
});

test('A.2.2: planteles_jugadores list enforces limit <= 60 for non-admins and allows >60 for admin', async () => {
  await assertFails(getDocs(collection(asAnon(), 'planteles_jugadores')));
  await assertFails(getDocs(query(collection(asAnon(), 'planteles_jugadores'), limit(61))));
  await assertSucceeds(getDocs(query(collection(asAnon(), 'planteles_jugadores'), limit(60))));
  await assertSucceeds(getDocs(query(collection(asDelA(), 'planteles_jugadores'), limit(60))));
  await assertFails(getDocs(query(collection(asDelA(), 'planteles_jugadores'), limit(61))));
  await assertSucceeds(getDocs(query(collection(asAdmin(), 'planteles_jugadores'), limit(500))));
});

test('A.2.3: http:// URLs are rejected in equipos.escudo_url, torneos.logo_url, and tema_visual.banner_url; https:// succeeds', async () => {
  const adminDb = asAdmin();
  const baseEq = { nombre: 'Club Test', nombre_corto: 'CLT', color_primario: '#112233' };
  await assertFails(setDoc(doc(adminDb, 'equipos', 'e_http'), { ...baseEq, escudo_url: 'http://example.com/a.png' }));
  await assertSucceeds(setDoc(doc(adminDb, 'equipos', 'e_https'), { ...baseEq, escudo_url: 'https://example.com/a.png' }));

  await assertFails(updateDoc(doc(adminDb, 'torneos', 't1'), { logo_url: 'http://example.com/logo.png' }));
  await assertSucceeds(updateDoc(doc(adminDb, 'torneos', 't1'), { logo_url: 'https://example.com/logo.png' }));

  await assertFails(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      tema_visual: {
        color_primario: '#DC2626',
        color_secundario: '#1D4ED8',
        color_acento: '#EAB308',
        banner_url: 'http://example.com/banner.jpg',
      },
    })
  );
  await assertSucceeds(
    updateDoc(doc(adminDb, 'torneos', 't1'), {
      tema_visual: {
        color_primario: '#DC2626',
        color_secundario: '#1D4ED8',
        color_acento: '#EAB308',
        banner_url: 'https://example.com/banner.jpg',
      },
    })
  );
});

test('A.2.4: categorias.copas_playoff rejects unknown keys, non-string values, empty or >30-char labels; accepts fixed keys', async () => {
  const adminDb = asAdmin();
  const baseCat = { torneo_id: 't1', nombre: 'Test Cat', formato: 'zonas_y_playoffs' };

  await assertFails(
    setDoc(doc(adminDb, 'categorias', 'cat_bad_key'), {
      ...baseCat,
      copas_playoff: { estimulo: 'Copa Estímulo' },
    })
  );
  await assertFails(
    setDoc(doc(adminDb, 'categorias', 'cat_bad_type'), {
      ...baseCat,
      copas_playoff: { oro: 123 },
    })
  );
  await assertFails(
    setDoc(doc(adminDb, 'categorias', 'cat_empty_val'), {
      ...baseCat,
      copas_playoff: { oro: '' },
    })
  );
  await assertFails(
    setDoc(doc(adminDb, 'categorias', 'cat_long_val'), {
      ...baseCat,
      copas_playoff: { oro: 'A'.repeat(31) },
    })
  );
  await assertSucceeds(
    setDoc(doc(adminDb, 'categorias', 'cat_valid_copas'), {
      ...baseCat,
      copas_playoff: {
        oro: 'Copa de Oro',
        plata: 'Copa de Plata',
        bronce: 'Copa de Bronce',
        playoffs: 'Playoffs Generales',
      },
    })
  );
});

test('A.2.5: partidos rejects cross-category or non-existent local_id/visitante_id on both create and update', async () => {
  const adminDb = asAdmin();

  // Create with local_id from another category (cat_exp__e1 inside cat1) -> DENIED
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'p_cross_cat'),
      partido({ local_id: 'cat_exp__e1', visitante_id: 'cat1__e2', estado: 'programado' })
    )
  );
  // Create with non-existent inscription (cat1__e999) -> DENIED
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'p_missing_ins'),
      partido({ local_id: 'cat1__e1', visitante_id: 'cat1__e999', estado: 'programado' })
    )
  );

  // Valid create succeeds
  await assertSucceeds(
    setDoc(doc(adminDb, 'partidos', 'p_valid_ref'), partido({ estado: 'programado' }))
  );

  // Update changing local_id to another category or non-existent inscription -> DENIED
  await assertFails(updateDoc(doc(adminDb, 'partidos', 'p_valid_ref'), { local_id: 'cat_exp__e1' }));
  await assertFails(updateDoc(doc(adminDb, 'partidos', 'p_valid_ref'), { visitante_id: 'cat1__e999' }));
});

test('A.2.6: partidos.parciales_json validates every quarter element (0..100 int) including indices 1..7', async () => {
  const adminDb = asAdmin();

  // Invalid negative in index 1 -> DENIED
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'p_bad_q2'),
      partido({
        estado: 'finalizado',
        puntos_local: 60,
        puntos_visitante: 55,
        parciales_json: { local: [20, -1, 20, 21], visitante: [15, 15, 15, 10] },
      })
    )
  );
  // Invalid >100 in index 2 -> DENIED
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'p_bad_q3'),
      partido({
        estado: 'finalizado',
        puntos_local: 150,
        puntos_visitante: 60,
        parciales_json: { local: [20, 20, 101, 9], visitante: [15, 15, 15, 15] },
      })
    )
  );
  // Invalid string element in index 3 -> DENIED
  await assertFails(
    setDoc(
      doc(adminDb, 'partidos', 'p_bad_q4'),
      partido({
        estado: 'finalizado',
        puntos_local: 70,
        puntos_visitante: 60,
        parciales_json: { local: [20, 20, 15, '15'], visitante: [15, 15, 15, 15] },
      })
    )
  );
  // Valid 4 quarters + 1 OT succeeds
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', 'p_valid_ot'),
      partido({
        estado: 'finalizado',
        puntos_local: 85,
        puntos_visitante: 81,
        parciales_json: { local: [18, 20, 19, 17, 11], visitante: [20, 18, 17, 19, 7] },
      })
    )
  );
});

test('A.6: single WriteBatch with 40 estadisticas_partido docs (2x20 players) + 1 public_stats doc succeeds under rules limits', async () => {
  const adminDb = asAdmin();
  const partidoId = 'p_large_batch';
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'partidos', partidoId),
      partido({ estado: 'finalizado', puntos_local: 92, puntos_visitante: 88 })
    )
  );

  const batch = writeBatch(adminDb);
  const publicLines: Array<Record<string, unknown>> = [];

  for (let i = 0; i < 40; i += 1) {
    const hex = i.toString(16).padStart(20, 'a');
    const jugId = `jug_${hex}`;
    const equipoId = i < 20 ? 'e1' : 'e2';
    const statId = `${partidoId}__${jugId}`;

    batch.set(doc(adminDb, 'estadisticas_partido', statId), {
      partido_id: partidoId,
      categoria_id: 'cat1',
      jugador_id: jugId,
      equipo_id: equipoId,
      puntos: (i % 15) + 1,
      rebotes: i % 8,
      asistencias: i % 6,
      robos: i % 3,
      tapones: i % 2,
      valoracion: (i % 20) - 2,
    });

    publicLines.push({
      jugador_id: jugId,
      nombre_completo: `Jugador ${i + 1}`,
      dorsal: i % 99,
      equipo_id: equipoId,
      puntos: (i % 15) + 1,
      rebotes: i % 8,
      asistencias: i % 6,
      robos: i % 3,
      tapones: i % 2,
      valoracion: (i % 20) - 2,
    });
  }

  batch.set(doc(adminDb, 'public_stats', 'cat1'), {
    categoria_id: 'cat1',
    partidos: { [partidoId]: publicLines },
    actualizado_en: Timestamp.now(),
  });

  await assertSucceeds(batch.commit());
});



