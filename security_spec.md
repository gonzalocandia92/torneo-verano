# Security Specification — LigaBase (Fase 2.2)

## 1. Data Invariants & Privacy Boundaries
1. **Public Portal (Zero-Auth Read, Zero PII, Precomputed Snapshots)**:
   - Public Portal reads strictly precomputed `public_snapshots/_index`, `public_snapshots/_equipos`, `public_snapshots/{torneoId}`, and on-demand `public_stats/{categoriaId}` + per-team `planteles_jugadores` (0 full-collection reads, 0 reads of `jugadores`, `planteles_privado`, or `estadisticas_partido`).
   - All Phase 2.2 public data (`tema_visual`, `max_jugadores_plantel`, `copas_playoff`, `copa_id`, `equipos.descripcion`, and 6-column boxscore stats) travels inside these precomputed public documents.
2. **Hardened Opaque Player IDs (PBKDF2-HMAC-SHA256)**:
   - `jugador_id` (`^jug_[a-f0-9]{20}$`) is derived via PBKDF2-HMAC-SHA256 (100,000 iterations, salt `ligabase:dni:pbkdf2:v2`). Public `planteles_jugadores` exposes ONLY non-PII fields (`nombre_completo`, `dorsal`, `es_confederado`, `habilitado`).
3. **Strict PII Isolation for `jugadores` & Team-Scoped `planteles_privado`**:
   - `jugadores` is strictly Admin-only for `get`, `list`, `update`, and `delete`. Delegates can NEVER read or search `jugadores` (they may only `create` a new player record atomically while enrolling a player into their own team).
   - `planteles_privado/{categoria_id}__{jugador_id}` enforces `resource.data.equipo_id == myEquipoId()` on both `get` and `list`.
4. **Delegate Onboarding via `invitaciones_delegados`**:
   - Admin manages `invitaciones_delegados/{normalized_email}` (`email`, `equipo_id`, `activo`, `creado_por`).
   - On first verified Google login, `perfiles_usuario/{uid}` `allow create` validates via `get()` that an active invitation exists for `request.auth.token.email.lower()`, forcing `rol == 'delegado'`, `activo == true`, and `equipo_id == invite.equipo_id`.
5. **Server-Enforced Roster Deadline & UI-Only Roster Quota (`max_jugadores_plantel`)**:
   - `torneos.fecha_limite_lista` (`Timestamp | null`) is enforced server-side against `request.time` for all delegate roster mutations.
   - **Known Accepted Limitation (Roster Quota)**: `torneos.max_jugadores_plantel` (int `0..100`, `null`/`0` = unlimited) is enforced **strictly in the UI** (disabling delegate additions at quota and requiring explicit admin confirmation to override). Firestore Rules intentionally do **not** enforce roster count limits because counting documents across `planteles_jugadores` cannot be expressed safely without maintaining a mutable counter collection. This is an explicitly accepted Phase 2.2 design decision.
6. **Delegate Team Profile Editing (`equipos` + `public_snapshots/_equipos` Atomic Consistency)**:
   - Active delegates (`isActiveDelegate()`) may `update` their own `equipos/{myEquipoId()}` document restricted strictly to `affectedKeys().hasOnly(['nombre', 'nombre_corto', 'escudo_url', 'descripcion'])`, preserving `color_primario` immutable and enforcing `isValidEquipo` (`descripcion` ≤ 300 chars, `escudo_url` `http(s)` ≤ 500 chars).
   - In the same `writeBatch`, active delegates may `update` `public_snapshots/_equipos` ONLY when:
     - `affectedKeys()` is strictly `['equipos', 'actualizado_en']`,
     - `myEquipoId()` already exists in `existing().equipos` and remains in `incoming().equipos` (no creating/deleting entries),
     - `incoming().equipos.diff(existing().equipos).affectedKeys()` has ONLY `[myEquipoId()]` (cannot touch other teams),
     - `id` and `color_primario` remain unchanged, and
     - `nombre`, `nombre_corto`, `escudo_url`, and `descripcion` match `getAfter(/databases/$(database)/documents/equipos/$(myEquipoId())).data` identically so delegates can never publish spoofed data to `_equipos`.
7. **Playoffs by Cup (`copas_playoff` & `copa_id`)**:
   - `categorias.copas_playoff` is a bounded map (`size() <= 4`) mapping `copa_id` slugs (`^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 20 chars) to display names (1–30 chars).
   - Playoff matches (`octavos`, `cuartos`, `semis`, `tercer_puesto`, `final`) require a valid `copa_id` that exists in `categorias/{categoria_id}.copas_playoff` (verified via `getAfter`), and enforce `UNIQUE(categoria_id, copa_id, fase, orden_llave)` via deterministic document ID `playoff__{categoria_id}__{copa_id}__{fase}__{orden_llave}`.
   - Regular matches MUST have `copa_id == null` and `orden_llave == null`. `categoria_id`, `fase`, `copa_id`, and `orden_llave` are immutable on `update`. Only Admins can write playoff matches.
8. **Full Basketball Boxscore Stats (`estadisticas_partido` & `public_stats`)**:
   - `estadisticas_partido` enforces strict `hasOnly(['partido_id', 'categoria_id', 'jugador_id', 'equipo_id', 'puntos', 'rebotes', 'asistencias', 'robos', 'tapones', 'valoracion'])`, zero PII, Admin-only writes, `puntos` `0..200`, `rebotes`/`asistencias`/`robos`/`tapones` `0..100`, and `valoracion` `-50..200` (negative values allowed).
   - Precomputed `public_stats/{categoriaId}` stores `{ categoria_id, partidos, actualizado_en }` (`allow get`, `allow list: if false`, Admin-only write/delete) carrying all 6 stat columns per player for both the `Líderes` tab and the Match Detail boxscore modal (1 read per category, 0 reads of `estadisticas_partido`).
9. **Tournament Theme & Precomputed Snapshots (`public_snapshots`)**:
   - `torneos.tema_visual` validates `{ color_primario, color_secundario, color_acento, banner_url }` with `#RRGGBB` hex colors and optional `http(s)` `banner_url` (≤ 500 chars).
   - `public_snapshots/{docId}` blocks `list`, enforces map size caps (`torneos <= 100`, `equipos <= 400`, `categorias <= 50`, `zonas <= 200`, `inscripciones <= 300`, `partidos <= 800`), blocks reserved tournament IDs `_index` and `_equipos`, and restricts `torneo` keys inside `public_snapshots/{torneoId}`.

## 2. Adversarial Payloads Covered in `firestore.rules.emulator.test.ts`
1. Unauthenticated reads of `jugadores`, `planteles_privado`, `perfiles_usuario`, and `invitaciones_delegados` -> DENIED.
2. Delegate A writing (`create`/`update`/`delete`) to Delegate B's `planteles_jugadores` or `planteles_privado` -> DENIED.
3. Inactive delegate (`activo: false`) writing to their own team's roster or team profile -> DENIED.
4. Active delegate writing to their own team's roster after `torneos.fecha_limite_lista` (`Timestamp` in the past) -> DENIED (Admin still SUCCEEDS).
5. Delegate attempting to change `inscripcion_equipo_id`, `habilitado`, or own `rol`/`equipo_id`/`activo` -> DENIED.
6. User attempting to create `perfiles_usuario/{uid}` without an active invitation or with wrong `rol`/`equipo_id` -> DENIED.
7. Delegate attempting `get`/`list` on `jugadores` or another team's `planteles_privado` -> DENIED.
8. Delegate attempting `list` on `invitaciones_delegados` or `get` on another user's invitation -> DENIED.
9. Tournament config (`torneos`): Admin valid `tema_visual` + `max_jugadores_plantel` SUCCEEDS; invalid hex colors, non-`http(s)` `banner_url`, quota `< 0` or `> 100`, or unknown keys -> DENIED.
10. Playoffs by Cup (`partidos`): Oro & Plata sharing same `fase` + `orden_llave` with distinct IDs SUCCEED; non-existent `copa_id` in category, `copa_id` on regular match, ID missing `copa_id`, out-of-range `orden_llave`, or mutating `copa_id`/`fase`/`orden_llave` -> DENIED; Delegate & Anon writes -> DENIED.
11. Full 6-stat boxscores (`estadisticas_partido`): Negative `valoracion` (`-3`, `-50`) SUCCEEDS; `valoracion < -50` or `> 200`, `rebotes > 100`, missing required stat fields, extra/PII fields, or non-Admin writes -> DENIED.
12. Delegate Team Profile (`equipos` + `public_snapshots/_equipos`): Delegate A atomically updating own `nombre`/`nombre_corto`/`escudo_url`/`descripcion` + matching `_equipos` entry SUCCEEDS; Delegate A editing team B, mutating `color_primario`, publishing mismatched values to `_equipos`, touching another team's entry, creating/deleting `_equipos` entries, or inactive delegate / Anon -> DENIED.
13. Precomputed Public Docs (`public_snapshots` & `public_stats`): Anon `get` SUCCEEDS; `list` -> DENIED; reserved tournament IDs `_index`/`_equipos`, extra fields, and oversized maps -> DENIED.
