# Security Specification — LigaBase (Fase 2 · Paso 1: Delegados)

## 1. Data Invariants & Privacy Boundaries
1. **Public Portal (Zero-Auth Read, Zero PII)**: `torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `planteles_jugadores`, and `partidos` are publicly readable without authentication.
2. **Hardened Opaque Player IDs (PBKDF2-HMAC-SHA256)**: `jugador_id` (`^jug_[a-f0-9]{20}$`) is derived with Web Crypto PBKDF2-HMAC-SHA256 (100,000 iterations, salt `ligabase:dni:pbkdf2:v2`), replacing plain SHA-256 to raise offline rainbow-table cost by 100,000x on Starter-tier Firebase (with a single-function async upgrade path to a Cloud Function HMAC-SHA256 endpoint on Blaze plan). Public `planteles_jugadores` exposes ONLY non-PII fields (`nombre_completo`, `dorsal`, `es_confederado`, `habilitado`).
3. **Strict PII Isolation for `jugadores` & Team-Scoped `planteles_privado`**:
   - `jugadores` is strictly Admin-only for `get`, `list`, `update`, and `delete`. Delegates can NEVER read or search `jugadores` (they may only `create` a new player record atomically while enrolling a player into their own team; existing global players are reused without reading or modifying `jugadores`).
   - To let delegates see personal data (`nombre`, `apellido`, `dni`) ONLY for players on their own roster without opening `jugadores`, we maintain a team-scoped mirror collection `planteles_privado/{categoria_id}__{jugador_id}` containing `equipo_id`. Firestore Rules enforce `resource.data.equipo_id == myEquipoId()` on both `get` and `list`, so delegates can ONLY query `where('equipo_id', '==', myEquipoId)` and are blocked from reading any other team's PII.
4. **Delegate Onboarding via `invitaciones_delegados`**:
   - Admin manages `invitaciones_delegados/{normalized_email}` (`email`, `equipo_id`, `activo`, `creado_por`).
   - `list`, `create`, `update`, `delete` are Admin-only; `get` allows Admin or the verified user matching that exact email key so their browser can read their assigned `equipo_id` on first login (zero enumeration of other invitations).
   - On first Google login, `perfiles_usuario/{uid}` `allow create` validates via `get()` that an active invitation exists for `request.auth.token.email.lower()`, forcing `rol == 'delegado'`, `activo == true`, and `equipo_id == invite.equipo_id`. Users without an active invitation cannot self-create any profile.
5. **Server-Enforced Roster Deadline (`torneos.fecha_limite_lista` as `Timestamp`)**:
   - `torneos.fecha_limite_lista` is stored as a Firestore `Timestamp` (or `null`).
   - Delegate writes (`create`, `update`, `delete`) on `planteles_jugadores` and `planteles_privado` verify `request.time <= torneo.fecha_limite_lista` (when non-null). Past the deadline, delegates are read-only in both UI and Firestore Rules; Admin always retains full edit rights.
6. **Immutability & Role Isolation**:
   - `isAdmin()` validates exclusively `perfiles_usuario/{uid}` (`rol == 'admin' && activo == true`).
   - Delegates cannot change `inscripcion_equipo_id`, `habilitado`, their own `rol`, `activo`, or `equipo_id`.
7. **Playoffs Slot Uniqueness & Write Permissions (`partidos`)**:
   - Only active Admins (`isAdmin()`) can create, update, or delete playoff matches (`octavos`, `cuartos`, `semis`, `tercer_puesto`, `final`); public and delegates have read-only access.
   - `UNIQUE(categoria_id, fase, orden_llave)` is enforced atomically in Firestore Rules via deterministic document ID `playoff__{categoria_id}__{fase}__{orden_llave}`, strict `orden_llave` phase bounds (`octavos` 1..8, `cuartos` 1..4, `semis` 1..2, `tercer_puesto` 1, `final` 1), and immutability of `categoria_id`, `fase`, and `orden_llave` on `update`.
8. **Public Scorers Stats (`estadisticas_partido` & `public_stats`)**:
   - Base `estadisticas_partido` keeps strict schema `hasOnly(['partido_id', 'categoria_id', 'jugador_id', 'equipo_id', 'puntos'])`, Admin-only writes, and zero PII.
   - Precomputed `public_stats/{categoriaId}` stores `{ categoria_id, partidos, actualizado_en }` (strict `hasOnly`, `partidos.size() <= 400`, `allow get`, `allow list: if false`, Admin-only write/delete) so the Goleadores tab costs 1 read per category.
9. **Precomputed Public Snapshots (`public_snapshots`) & Reserved IDs**:
   - `public_snapshots/_index` (`torneos.size() <= 100`), `public_snapshots/_equipos` (`equipos.size() <= 400`), and `public_snapshots/{torneoId}` (`categorias <= 50`, `zonas <= 200`, `inscripciones <= 300`, `partidos <= 800`) allow public `get`, forbid `list` (`allow list: if false`), and restrict create/update/delete strictly to active Admins (`isAdmin()`).
   - Tournament IDs `_index` and `_equipos` are explicitly rejected on `/torneos/{torneoId}` to prevent document ID collision with reserved snapshot docs.
   - No `equipos` or `planteles` are duplicated inside `public_snapshots/{torneoId}` (zero PII, < 1 MiB worst case).

## 2. Adversarial Payloads Covered in `firestore.rules.emulator.test.ts`
1. Unauthenticated reads of `jugadores`, `planteles_privado`, `perfiles_usuario`, and `invitaciones_delegados` -> DENIED.
2. Delegate A writing (`create`/`update`/`delete`) to Delegate B's `planteles_jugadores` or `planteles_privado` -> DENIED.
3. Inactive delegate (`activo: false`) writing to their own team's roster -> DENIED.
4. Active delegate writing to their own team's roster after `torneos.fecha_limite_lista` (`Timestamp` in the past) -> DENIED (Admin still SUCCEEDS).
5. Delegate attempting to change `inscripcion_equipo_id` on a roster doc, or changing their own `rol` / `equipo_id` / `activo` in `perfiles_usuario` -> DENIED.
6. User attempting to create `perfiles_usuario/{uid}` without an invitation, with an inactive invitation, or choosing a different `rol` or `equipo_id` than the invitation -> DENIED.
7. Delegate attempting `get` or `list` on `jugadores` or on another team's `planteles_privado` -> DENIED (while reading own team's `planteles_privado` SUCCEEDS).
8. Delegate attempting to `list` `invitaciones_delegados` or `get` another user's invitation -> DENIED.
9. Playoffs: Admin creating/updating/deleting valid playoff matches SUCCEEDS while invalid deterministic IDs, out-of-range `orden_llave`, or mutating `orden_llave`/`fase` in-place -> DENIED; Delegate and unauthenticated users attempting to create/update/delete playoff matches -> DENIED (public `get`/`list` SUCCEEDS).
10. Goleadores (`estadisticas_partido`): Anon `get`/`list` SUCCEEDS; Admin `create`/`update`/`delete` SUCCEEDS; Delegate and Anon writes -> DENIED; extra/PII fields (`dni`, `nombre`, `extra`), negative/float/string/>200 `puntos`, bad IDs, and immutable key updates -> DENIED.
11. Precomputed Public Docs (`public_snapshots` & `public_stats`): Anon `get` SUCCEEDS; Anon & Admin `list` -> DENIED; Admin valid create/update/delete SUCCEEDS; invalid top-level fields (`planteles`, `extra`) and map sizes exceeding limits -> DENIED; Delegate & Anon writes -> DENIED; creating `/torneos/_index` or `/torneos/_equipos` -> DENIED.

