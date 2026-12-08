# Prompt: Optimización de lecturas de Firestore y limpieza de esquema

Estamos en desarrollo y no hay datos reales ni producción. Hacé esta tarea de **optimización de lecturas de Firestore** (plan Spark, 50.000 lecturas por día) y de **limpieza de esquema**. No agregues funcionalidades nuevas. Hacela después de cerrar el Paso 3 (Playoffs) y antes del Paso 4.

## A. Eliminar migraciones y compatibilidad con datos viejos
1. Eliminá `migrateLegacyDniRecords` y su llamada en `AdminPanel`. Sin botón manual.
2. Quitá todo el código de compatibilidad con esquemas anteriores: IDs con DNI crudo o SHA-256, `fecha_limite_lista` como string, campos como `jugador_nombre` o `jugador_apellido` en planteles, y cualquier conversión de formato al leer. El esquema actual es el único válido.
3. Eliminá los helpers y tests que existían solo por esas migraciones.

## B. Reset de datos de desarrollo
1. Agregá en el Panel Admin una acción **"Reiniciar datos de prueba"**, solo para admin, con confirmación explícita (escribir `REINICIAR`) y un aviso visible de que es solo para desarrollo.
2. Debe borrar: `torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `planteles_jugadores`, `planteles_privado`, `jugadores`, `partidos`, `public_snapshots` y, cuando existan, `estadisticas_partido`.
3. **Nunca debe borrar** `perfiles_usuario`, `system_config` ni `invitaciones_delegados`.
4. Después del borrado debe volver a cargar el Seed y regenerar los snapshots públicos.
5. Borrá en lotes de máximo 500 operaciones y mostrá el progreso.

## C. Actualizar las semillas
1. Actualizá `seedData.ts` y `seedDatabaseFromSpec` para generar solo el esquema vigente: IDs `jug_<hex>` con PBKDF2, `planteles_jugadores` públicos sin PII, `planteles_privado` con `equipo_id`, `fecha_limite_lista` como `Timestamp` y partidos de playoffs con `orden_llave` (sin duplicados por categoría y fase).
2. El Seed también debe crear los `public_snapshots` (punto D).
3. El Seed debe ser idempotente: correrlo dos veces no duplica documentos.

## D. Reducir lecturas
1. **Snapshot público.** Creá `public_snapshots/{torneoId}` con torneos, categorías, zonas, equipos, inscripciones y partidos (sin planteles), y `public_snapshots/_index` con la lista liviana de torneos. Cada documento debe pesar menos de 1 MiB, y debe haber una validación de tamaño y campos en las reglas.
2. Lectura pública y escritura solo admin. El admin regenera el snapshot al guardar torneos, categorías, zonas, equipos, inscripciones y partidos.
3. **Portal público.** `fetchPublicSnapshot` lee solo el snapshot (2 lecturas). Los planteles se cargan al abrir un equipo, con `where('inscripcion_equipo_id','==',X)`. Si una vista muestra cantidad de jugadores o confederados por equipo, guardá esos contadores en el snapshot.
4. **Admin.** `handleRefreshAll` no debe releer colecciones completas: actualizá el estado local o recargá solo el snapshot. `fetchAllJugadores` se carga solo al abrir la pestaña de Equipos y Planteles, y se reutiliza.
5. **Delegado.** Tras editar, recargá solo `planteles_privado` de su equipo. No recargues el snapshot público.
6. **Caché.** Guardá el snapshot en `sessionStorage` con TTL de 5 minutos y un botón "Actualizar".
7. No uses `onSnapshot` en el portal público.

## E. Reglas y tests
- Agregá las reglas de `public_snapshots` y su validación.
- Tests en `firestore.rules.emulator.test.ts`: anónimo lee, solo admin escribe, rechaza campos inválidos, delegado y público no escriben.
- Un test de dominio que verifique que `calculateStandings` y el snapshot ignoran los partidos de playoffs en la tabla.
- Corré `npm run lint`, `npm test` y `npm run test:rules`.

## Al finalizar
Informá las lecturas aproximadas por visita pública, por apertura del Admin y por guardado, antes y después. Resumí los archivos que borraste y mostrá el diff de `firestore.rules`.

---
Nota: el reset de datos es solo para desarrollo. Ocultalo o eliminalo antes de publicar la app a usuarios reales.
