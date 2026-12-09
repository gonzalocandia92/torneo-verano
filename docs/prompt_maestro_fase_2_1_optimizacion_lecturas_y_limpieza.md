# Prompt Maestro — Fase 2.1: Optimización de Lecturas de Firestore y Limpieza de Esquema

> **Uso:** Pegar en **Google AI Studio Apps** sobre el proyecto actual (Fases 1 y 2 cerradas, incluidos Playoffs y Goleadores). Reemplaza a `docs/prompt_optimizacion_lecturas_y_limpieza.md`, que hay que borrar.
> **Orden:** Esta fase va **antes** de la Fase 2.2. Todo lo nuevo de la 2.2 (tema, copas, descripción de equipos, estadísticas completas) viaja por los documentos que se crean acá.

---

## Prompt para copiar y pegar

Estamos en desarrollo y no hay datos reales ni producción. Hacé esta tarea de **optimización de lecturas de Firestore** (plan Spark: 50.000 lecturas y 20.000 escrituras por día) y de **limpieza de esquema**. **No agregues funcionalidades nuevas** (salvo el botón de reinicio de datos de prueba y el botón "Actualizar" del portal público, pedidos abajo).

Hoy el portal público lee 7 colecciones completas en cada visita (torneos, categorías, zonas, equipos, inscripciones, **todos los planteles** y partidos), del orden de 300 a 450 lecturas por visita. El objetivo es bajar eso a 3 lecturas.

### A. Eliminar migraciones y compatibilidad con datos viejos
1. Eliminá `migrateLegacyDniRecords`, su llamada en `AdminPanel` y su llamada dentro de `seedDatabaseFromSpec`. Sin botón manual.
2. Quitá todo el código de compatibilidad con esquemas anteriores: IDs con DNI crudo o SHA-256, `fecha_limite_lista` como string, campos `jugador_nombre` / `jugador_apellido` en planteles, y cualquier conversión de formato "por si viene viejo". El esquema actual es el único válido.
   * Se **conserva** la conversión `Timestamp` ⇄ ISO que necesita la UI para `fecha_limite_lista`: eso no es compatibilidad, es parte del esquema vigente.
3. Eliminá los helpers y tests que existían solo por esas migraciones.

### B. Reinicio de datos de prueba (solo desarrollo)
1. En el Panel Admin agregá la acción **"Reiniciar datos de prueba"**, solo para admin, con confirmación explícita (escribir `REINICIAR`) y un aviso visible: *"Solo para desarrollo. Borra todos los datos del torneo."*
2. Debe borrar: `torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `planteles_jugadores`, `planteles_privado`, `jugadores`, `partidos`, `estadisticas_partido`, `public_snapshots` y `public_stats`.
3. **Nunca** debe borrar `perfiles_usuario`, `system_config` ni `invitaciones_delegados`. (Los IDs de equipos del seed son determinísticos, así que las invitaciones siguen apuntando a equipos válidos tras volver a cargar el seed.)
4. Después del borrado debe volver a cargar el Seed y regenerar todos los documentos públicos (sección D).
5. Borrá en lotes de máximo 500 operaciones y mostrá el progreso. Aclará en el aviso que el reinicio **consume lecturas** (hay que listar para borrar) y que no debe usarse de forma repetida.

### C. Semillas
1. Actualizá `seedData.ts` y `seedDatabaseFromSpec` para generar solo el esquema vigente: IDs `jug_<hex>` con PBKDF2, `planteles_jugadores` públicos sin PII, `planteles_privado` con `equipo_id`, `fecha_limite_lista` como `Timestamp`, y partidos de playoffs con `orden_llave` (sin duplicados por categoría y fase).
2. El Seed también debe crear todos los documentos públicos de la sección D, usando la misma función de reconstrucción que usa el admin.
3. El Seed debe ser **idempotente**: correrlo dos veces no duplica documentos.

### D. Reducir lecturas: documentos públicos precalculados

**D.1 Estructura.** Usá **mapas indexados por ID** (no arrays) dentro de cada documento. Así se puede actualizar una sola entrada con una ruta de campo (`FieldPath`) sin releer ni reescribir el documento completo, y las reglas pueden validar qué entradas cambian. Al leer, el cliente convierte los mapas a arrays para que `calculateStandings`, `calculateScorersLeaderboard`, etc. sigan recibiendo las mismas estructuras de dominio.

* `public_snapshots/_index` → `{ torneos: { [torneoId]: { id, nombre, slug, estado, logo_url } }, actualizado_en }`. Lista liviana para el selector de torneo.
* `public_snapshots/{torneoId}` → `{ torneo: {...}, categorias: {...}, zonas: {...}, inscripciones: {...}, partidos: {...}, actualizado_en }`. **Sin equipos y sin planteles.**
* `public_snapshots/_equipos` → `{ equipos: { [equipoId]: { id, nombre, nombre_corto, escudo_url, color_primario } }, actualizado_en }`. Un único documento con el padrón de equipos de todos los torneos. Está separado del snapshot del torneo a propósito: en la Fase 2.2 el **delegado** va a poder actualizar la entrada de su propio equipo, y el admin no debe pisar ese cambio al guardar un partido.
* `public_stats/{categoriaId}` → `{ categoria_id, partidos: { [partidoId]: [ { jugador_id, nombre_completo, dorsal, equipo_id, puntos } ] }, actualizado_en }`. Un documento por categoría con las líneas de estadísticas de cada partido, ya con nombre y dorsal desnormalizados. En la 2.2 se le agregan columnas.
* No guardes contadores de jugadores/confederados por equipo en el snapshot (se desactualizarían cuando el delegado edite). Si una vista de lista (por ejemplo `TeamsView`) los muestra, quitalos de la lista: se muestran en el perfil del equipo, que ya lee el plantel al abrirse.
* Cada documento debe pesar bastante menos de 1 MiB. Poné topes de cantidad de entradas por mapa en las reglas (ver E) calculados para el peor caso razonable.

**D.2 Escritura (solo admin, en el mismo batch).** Toda operación del admin sobre torneos, categorías, zonas, equipos, inscripciones, partidos o estadísticas escribe el documento base **y** el parche del documento público correspondiente en un único `writeBatch` (atómico). Usá `updateDoc`/`batch.update` con `new FieldPath('partidos', id)` y `deleteField()` al borrar, más `actualizado_en: serverTimestamp()`. Al crear un torneo se crea su snapshot con `set`.
* Implementá `rebuildPublicSnapshots()` (reconstrucción completa desde las colecciones base). La usan el Seed, el reinicio y un botón **"Reconstruir datos públicos"** en el Panel Admin, que sirve de recuperación si alguna vez un documento público queda desfasado.
* Al guardar estadísticas de un partido se escriben los documentos `estadisticas_partido` y la entrada `partidos.{partidoId}` de `public_stats/{categoriaId}`, en el mismo batch. Si se borra el partido o sus estadísticas, se borra la entrada.

**D.3 Portal público.**
* `fetchPublicSnapshot` lee `_index`, `{torneoId}` del torneo activo y `_equipos`: **3 lecturas**. Cambiar de torneo suma 1 lectura (cacheable).
* Los planteles se cargan **al abrir un equipo**, con `where('inscripcion_equipo_id','==',X)`, y se guardan en memoria durante la sesión.
* La pestaña de goleadores lee `public_stats/{categoriaId}` (1 lectura, solo al abrir la pestaña). Refactorizá `calculateScorersLeaderboard` para que reciba esas líneas (más los partidos `finalizado` del snapshot) en lugar de `estadisticas_partido` + planteles. Mantené la función pura y actualizá sus tests.
* **Caché:** guardá cada documento leído en `sessionStorage` con TTL de 5 minutos y un botón **"Actualizar"** visible (con la hora de `actualizado_en`). La clave debe incluir una versión (`ligabase:public:v1:...`) para poder invalidarla. Si `sessionStorage` falla, la app sigue funcionando sin caché.
* **No uses `onSnapshot`** en el portal público.

**D.4 Panel Admin.**
* Al abrir, el admin carga `_index`, `_equipos` y los documentos de torneo listados en `_index` (2 + cantidad de torneos lecturas), y los convierte al mismo formato de estado que usa hoy. No relee las colecciones base.
* `handleRefreshAll` no debe releer colecciones completas: tras cada guardado actualiza el estado local (el batch ya dejó el documento público al día) o, si hace falta, recarga solo esos documentos.
* `fetchAllJugadores` se carga **solo al abrir la pestaña "Equipos y Planteles"** y se reutiliza mientras la pestaña siga montada.
* Los planteles (públicos y privados) se cargan **por equipo, al expandirlo**, y no todos juntos. La planilla de partido y la carga de estadísticas por jugador leen solo los planteles de los dos equipos del partido.

**D.5 Delegado.**
* Usa los mismos documentos públicos (cacheados) para torneos, categorías, inscripciones y equipos, y `planteles_privado` de su equipo con `where('equipo_id','==',myEquipoId)`.
* Tras editar, recarga **solo** `planteles_privado` de su equipo. No recarga el snapshot público.

### E. Reglas y tests
1. Reglas de `public_snapshots` y `public_stats`:
   * `get` público; `list` **denegado**; escritura solo admin (por ahora). Los IDs `_index` y `_equipos` están reservados: ningún torneo puede llamarse así.
   * Validación de campos de primer nivel con `keys().hasOnly([...])` y topes de tamaño por mapa con `.size()` (por ejemplo `partidos <= 800`, `inscripciones <= 300`, `categorias <= 50`, `zonas <= 200`, `equipos <= 400`, entradas de `public_stats.partidos <= 400`). Calculá los topes para que el peor caso quede por debajo de 1 MiB.
2. Reglas de borrado para admin en las colecciones que se limpian en el reinicio.
3. Tests en `firestore.rules.emulator.test.ts`: anónimo lee (`get`) y no puede hacer `list`; solo admin escribe; se rechazan campos inválidos y mapas por encima del tope; delegado y público no escriben; nombres de documento reservados.
4. Test de dominio: `calculateStandings` y el snapshot **ignoran los partidos de playoffs** en la tabla de posiciones.
5. Test de dominio: el leaderboard calculado desde las líneas de `public_stats` da el mismo resultado que el cálculo anterior con los mismos datos.
6. Actualizá los tests de Playwright (`e2e/`) que dependan de la estructura anterior.
7. Actualizá `security_spec.md` con los documentos nuevos y sus invariantes.
8. Corré `npm run lint`, `npm test` y `npm run test:rules`.

### Al finalizar
Informá las **lecturas aproximadas** por visita pública, por apertura del Admin y por guardado de un partido, antes y después. Resumí los archivos que borraste y mostrá el diff de `firestore.rules`.

---
Nota: el reinicio de datos es solo para desarrollo. Ocultalo o eliminalo antes de publicar la app a usuarios reales.
