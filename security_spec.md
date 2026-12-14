# Security Specification — LigaBase (Fase 2.3)

## 1. Data Invariants & Privacy Boundaries
1. **Public Portal (Zero-Auth Read, Zero PII, Precomputed Snapshots & Closed Collection Listing)**:
   - Public Portal reads strictly precomputed `public_snapshots/_index`, `public_snapshots/_equipos`, `public_snapshots/{torneoId}`, and on-demand `public_stats/{categoriaId}` + per-team `planteles_jugadores` (`limit <= 60`).
   - `allow list` on all 7 base collections (`torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `partidos`, `estadisticas_partido`) is strictly **`isAdmin()`** to prevent quota exhaustion on the Spark plan; `allow get` remains available for targeted lookups.
   - `planteles_jugadores` enforces `allow list: if isAdmin() || (request.query.limit != null && request.query.limit <= 60)` so public/delegate roster queries are always bounded.
2. **HTTPS-Only External URLs**:
   - `equipos.escudo_url`, `torneos.logo_url`, and `torneos.tema_visual.banner_url` strictly require `^https://.+` (plain `http://`, `javascript:`, `data:`, etc. are rejected in both rules and UI validation).
3. **Hardened Opaque Player IDs (PBKDF2-HMAC-SHA256)**:
   - `jugador_id` (`^jug_[a-f0-9]{20}$`) is derived via PBKDF2-HMAC-SHA256 (100,000 iterations, salt `ligabase:dni:pbkdf2:v2`). Public `planteles_jugadores` exposes ONLY non-PII fields (`nombre_completo`, `dorsal`, `es_confederado`, `habilitado`).
4. **Strict PII Isolation for `jugadores` & Team-Scoped `planteles_privado`**:
   - `jugadores` is strictly Admin-only for `get`, `list`, `update`, and `delete`. Delegates can NEVER read or search `jugadores` (they may only `create` a new player record atomically while enrolling a player into their own team).
   - `planteles_privado/{categoria_id}__{jugador_id}` enforces `resource.data.equipo_id == myEquipoId()` on both `get` and `list`.
5. **Delegate Onboarding via `invitaciones_delegados`**:
   - Admin manages `invitaciones_delegados/{normalized_email}` (`email`, `equipo_id`, `activo`, `creado_por`).
   - On first verified Google login, `perfiles_usuario/{uid}` `allow create` validates via `get()` that an active invitation exists for `request.auth.token.email.lower()`, forcing `rol == 'delegado'`, `activo == true`, and `equipo_id == invite.equipo_id`.
6. **Server-Enforced Roster Deadline & UI-Only Roster Quota (`max_jugadores_plantel`)**:
   - `torneos.fecha_limite_lista` (`Timestamp | null`) is enforced server-side against `request.time` for all delegate roster mutations.
   - **Known Accepted Limitation (Roster Quota)**: `torneos.max_jugadores_plantel` (int `0..100`, `null`/`0` = unlimited) is enforced **strictly in the UI** (disabling delegate additions at quota and requiring explicit admin confirmation to override).
7. **Delegate Team Profile Editing (`equipos` + `public_snapshots/_equipos` Atomic Consistency)**:
   - Active delegates (`isActiveDelegate()`) may `update` their own `equipos/{myEquipoId()}` document restricted strictly to `affectedKeys().hasOnly(['nombre', 'nombre_corto', 'escudo_url', 'descripcion'])`, preserving `color_primario` immutable and enforcing `isValidEquipo` (`descripcion` ≤ 300 chars, `escudo_url` `https://` ≤ 500 chars).
   - In the same `writeBatch`, active delegates may `update` `public_snapshots/_equipos` ONLY on their own existing team entry with exact field parity verified via `getAfter(/databases/$(database)/documents/equipos/$(myEquipoId())).data`.
8. **Playoffs by Cup (`copas_playoff` Fixed Vocabulary & `partidos` Integrity)**:
   - `categorias.copas_playoff` is a bounded map (`size() <= 4`) restricted strictly to the fixed keys `['oro', 'plata', 'bronce', 'playoffs']`, with every present value validated as a string of 1–30 characters.
   - Playoff matches require `copa_id in ['oro', 'plata', 'bronce', 'playoffs']` declared in `categorias/{categoria_id}.copas_playoff` (verified via `getAfter`), and enforce `UNIQUE(categoria_id, copa_id, fase, orden_llave)` via deterministic document ID `playoff__{categoria_id}__{copa_id}__{fase}__{orden_llave}`.
   - Both `create` and `update` on `partidos` validate `local_id != visitante_id`, that `local_id` and `visitante_id` carry the prefix `categoria_id + '__'` (exact 2-part composite ID), and that both inscriptions exist (`exists`/`existsAfter`).
   - `parciales_json` validates every element index `0..7` (int `0..100`) for both `local` and `visitante`.
9. **Full Basketball Boxscore Stats (`estadisticas_partido` & `public_stats`)**:
   - `estadisticas_partido` enforces strict `hasOnly(['partido_id', 'categoria_id', 'jugador_id', 'equipo_id', 'puntos', 'rebotes', 'asistencias', 'robos', 'tapones', 'valoracion'])`, zero PII, Admin-only list/writes, `puntos` `0..200`, `rebotes`/`asistencias`/`robos`/`tapones` `0..100`, and `valoracion` `-50..200`.
   - Precomputed `public_stats/{categoriaId}` stores `{ categoria_id, partidos, actualizado_en }` (`allow get`, `allow list: if false`, Admin-only write/delete).

## 2. Adversarial Payloads Covered in `firestore.rules.emulator.test.ts`
1. Unauthenticated reads of `jugadores`, `planteles_privado`, `perfiles_usuario`, and `invitaciones_delegados` -> DENIED.
2. Unauthenticated/delegate `list` on all 7 base collections (`torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `partidos`, `estadisticas_partido`) -> DENIED; Admin `list` -> SUCCEEDS.
3. Unauthenticated `list` on `planteles_jugadores` without `limit` or with `limit(61)` -> DENIED; `limit(60)` -> SUCCEEDS.
4. `http://` URLs in `escudo_url`, `logo_url`, and `tema_visual.banner_url` -> DENIED; `https://` -> SUCCEEDS.
5. `categorias.copas_playoff` with unknown key (`estimulo`), non-string value, empty string, or >30-char name -> DENIED; valid keys from `['oro', 'plata', 'bronce', 'playoffs']` -> SUCCEEDS.
6. `partidos` `create` and `update` with `local_id`/`visitante_id` from another category or non-existent inscription -> DENIED.
7. `partidos.parciales_json` with invalid values at index `>= 1` (e.g., negative, `> 100`, or non-int in Q2/Q3/Q4) -> DENIED.
8. Large atomic stats batch (2 teams × 20 players = 40 docs in `estadisticas_partido` + 1 doc in `public_stats` in one `writeBatch`) -> SUCCEEDS.
9. Delegate isolation, deadline enforcement, team profile atomic `_equipos` parity, playoff slot uniqueness, and `public_snapshots` size caps -> ALL VERIFIED.
