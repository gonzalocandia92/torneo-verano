# Security Specification — LigaBase (Fase 1 MVP — Audited)

## 1. Data Invariants & Privacy Boundaries
1. **Public Portal (Zero-Auth Read, Zero PII)**: `torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `planteles_jugadores`, and `partidos` are publicly readable without authentication so spectators can view fixtures, dynamically computed standings, and team rosters with the `CONF` badge.
2. **Strict PII Isolation & Opaque Public IDs**: `jugadores` (contains `dni`, `fecha_nacimiento`, `telefono`) and `perfiles_usuario` (contains `email` and `rol`) are strictly isolated. Unauthenticated users can NEVER read `jugadores` or `perfiles_usuario`. `jugadores/{jugadorId}` is Admin-only and keyed by a deterministic one-way SHA-256 hash of the normalized DNI (`^jug_[a-f0-9]{20}$`). Public `planteles_jugadores` documents expose ONLY non-PII fields (`inscripcion_equipo_id`, `categoria_id`, `jugador_id`, `nombre_completo`, `dorsal`, `es_confederado`, `habilitado`), ensuring raw DNI digits never appear in public network responses or document IDs.
3. **Strict RBAC Admin Writes**: Every write across all tournament collections checks `isAdmin()`, which exclusively validates `perfiles_usuario/{request.auth.uid}` (`rol == 'admin' && activo == true`) with `email_verified == true`. Even bootstrap emails have zero direct write bypass if their profile is missing or deactivated (`activo == false`).
4. **Controlled First-Admin Bootstrap**: Only verified emails explicitly allowlisted in `isBootstrapEmail()` can atomically create `system_config/bootstrap` (once) and their own initial `perfiles_usuario/{uid}` (`rol: 'admin'`, `activo: true`). Any other verified Google account is rejected both in `firestore.rules` and the frontend. Existing users can NEVER modify their own `rol` or `activo` fields.
5. **Transactional Relational & Uniqueness Invariants**:
   - `jugadores/{jugadorId}` enforces `UNIQUE(dni)` via deterministic hash ID (`^jug_[a-f0-9]{20}$`).
   - `inscripciones_equipos/{categoria_id}__{equipo_id}` enforces `UNIQUE(categoria_id, equipo_id)` atomically via transaction and validates parent `categorias` and `equipos`.
   - `planteles_jugadores/{categoria_id}__{jugador_id}` enforces `UNIQUE(categoria_id, jugador_id)` atomically via Firestore transaction, validates parent docs, and keeps `inscripcion_equipo_id` immutable on update so a player cannot be silently moved between teams.
   - `partidos` validates `local_id != visitante_id`, blocks ties on `finalizado`, and enforces score direction on W.O. (`wo_local => puntos_local > puntos_visitante`, `wo_visitante => puntos_visitante > puntos_local`).
6. **Strict Schema & Safe URL Validation**: Every write runs `isValid<Entity>(incoming())` with `hasAll`/`hasOnly` key guards, string `.size()` bounds, regex checks, and `^https?://.+` scheme enforcement on `logo_url` and `escudo_url`.

## 2. Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Torneo Creation**: Anonymous client calls `setDoc(doc(db, 'torneos', 'hack'), {...})` -> DENIED.
2. **Arbitrary Authenticated Google Account Write**: Verified non-admin Google account attempts to create `system_config/bootstrap`, `perfiles_usuario/{uid}` with `rol: 'admin'`, or write to `torneos` -> DENIED.
3. **Deactivated Bootstrap Admin Bypass**: Bootstrap email whose `perfiles_usuario/{uid}` has `activo: false` attempts to write to `partidos` -> DENIED (`isAdmin()` requires `activo == true`).
4. **Public PII Read (`jugadores`)**: Anonymous or non-admin client calls `getDoc`/`getDocs` on `jugadores` -> DENIED.
5. **Raw DNI Injection into Public Roster (`planteles_jugadores`)**: Admin writes `planteles_jugadores/cat_1__38111222` or includes `dni`/`telefono` -> DENIED by `isValidJugadorId()` and `hasOnly()`.
6. **Email Spoofing Admin Bypass**: Authenticated user with bootstrap email and `email_verified: false` attempts bootstrap -> DENIED.
7. **Own-Role Privilege Escalation Update**: Existing `delegado` user updates `perfiles_usuario/{uid}` changing `rol` to `'admin'` -> DENIED.
8. **Silent Cross-Team Roster Reassignment**: Admin updates `planteles_jugadores/{id}` modifying `inscripcion_equipo_id` -> DENIED (`incoming().inscripcion_equipo_id == existing().inscripcion_equipo_id`).
9. **Basketball Tie & Inverted W.O. Violation**: Admin saves `partidos/{id}` with `estado: 'finalizado'` and `70-70`, or `estado: 'wo_local'` with `0-20` -> DENIED.
10. **Self-Match Violation**: Admin creates `partidos/{id}` with `local_id == visitante_id` -> DENIED.
11. **XSS URL Scheme Injection**: Admin writes `escudo_url: 'javascript:alert(1)'` or `logo_url: 'data:text/html,...'` -> DENIED by `isOptionalHttpUrl()`.
12. **Composite Key Spoofing (`planteles_jugadores`)**: Admin creates `planteles_jugadores/fake_id` where `plantelId != categoria_id + '__' + jugador_id` -> DENIED.
