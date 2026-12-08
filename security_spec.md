# Security Specification — LigaBase (Fase 1 MVP)

## 1. Data Invariants & Privacy Boundaries
1. **Public Portal (Zero-Auth Read)**: `torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `planteles_jugadores`, and `partidos` are publicly readable without authentication so spectators can view fixtures, dynamically computed standings, and team rosters with the `CONF` badge.
2. **Strict PII Isolation**: `jugadores` (contains `dni`, `fecha_nacimiento`, `telefono`) and `perfiles_usuario` (contains `email` and `rol`) are strictly isolated. Unauthenticated users can NEVER read `jugadores` or `perfiles_usuario`. `jugadores` is Admin-only; `perfiles_usuario/{uid}` is readable only by the owner (`request.auth.uid == uid`) or an active verified Admin.
3. **Admin-Only Mutations**: All tournament administration collections (`torneos`, `categorias`, `zonas`, `equipos`, `jugadores`, `inscripciones_equipos`, `planteles_jugadores`, `partidos`) can ONLY be created, updated, or deleted by an authenticated, email-verified Admin (`isAdmin()`).
4. **Anti-Privilege-Escalation**: Non-admin users can NEVER self-assign `rol: 'admin'` unless atomically claiming the one-time `system_config/bootstrap` sentinel when no admin exists yet (`!exists(/databases/$(database)/documents/system_config/bootstrap)` and `existsAfter(...)`). Existing users can NEVER modify their own `rol` or `activo` fields.
5. **Relational & Uniqueness Invariants**:
   - `jugadores/{dni}` uses normalized digits-only `dni` as document ID (`UNIQUE(dni)`).
   - `inscripciones_equipos/{categoria_id}__{equipo_id}` enforces `UNIQUE(categoria_id, equipo_id)` and checks `exists()` on parent `categorias` and `equipos`.
   - `planteles_jugadores/{categoria_id}__{jugador_id}` enforces `UNIQUE(categoria_id, jugador_id)` and checks `exists()` on parent `inscripciones_equipos`, `categorias`, and `jugadores`.
   - `partidos` validates `local_id != visitante_id` and blocks ties when `estado == 'finalizado'` (`puntos_local != puntos_visitante`).
6. **Strict Schema & Boundary Limits**: Every write runs `isValid<Entity>(incoming())` with `hasAll`/`hasOnly` key guards, string `.size()` bounds, regex checks, and `isValidId()` path hardening.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Torneo Creation**: Anonymous client calls `setDoc(doc(db, 'torneos', 'hack'), {...})` -> DENIED.
2. **Public PII Read (`jugadores`)**: Anonymous client calls `getDoc(doc(db, 'jugadores', '38111222'))` -> DENIED.
3. **Public PII List (`perfiles_usuario`)**: Non-admin authenticated user calls `getDocs(collection(db, 'perfiles_usuario'))` -> DENIED.
4. **Email Spoofing Admin Bypass**: Authenticated user with `email: 'gonzaloismael.cg@gmail.com'` and `email_verified: false` attempts to write to `torneos` -> DENIED.
5. **Self-Assigned Admin Escalation**: Non-admin user tries to create `perfiles_usuario/{uid}` with `rol: 'admin'` after `system_config/bootstrap` already exists -> DENIED.
6. **Own-Role Privilege Escalation Update**: Existing `delegado` user updates `perfiles_usuario/{uid}` changing `rol` to `'admin'` -> DENIED.
7. **Shadow Field Injection**: Admin sends `{ nombre: 'T1', ..., isSuperHack: true }` to `torneos` -> DENIED by `hasOnly()`.
8. **ID Poisoning**: Admin writes to `equipos/{200-char-invalid-chars}` -> DENIED by `isValidId()`.
9. **Basketball Tie Score Violation**: Admin saves `partidos/{id}` with `estado: 'finalizado'`, `puntos_local: 70`, `puntos_visitante: 70` -> DENIED.
10. **Self-Match Violation**: Admin creates `partidos/{id}` with `local_id == visitante_id` -> DENIED.
11. **Invalid DNI Format**: Admin creates `jugadores/38.111.222` with dots or mismatched `data.dni != jugadorId` -> DENIED.
12. **Composite Key Spoofing (`planteles_jugadores`)**: Admin creates `planteles_jugadores/fake_id` where `plantelId != categoria_id + '__' + jugador_id` -> DENIED.
