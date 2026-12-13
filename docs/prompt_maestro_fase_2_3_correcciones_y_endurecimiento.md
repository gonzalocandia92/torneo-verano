# Prompt Maestro — Fase 2.3: Correcciones y Endurecimiento (post revisión de código)

> **Origen:** revisión de código de `main` (commit `fdd368b`) hecha después de las Fases 2.1 y 2.2. Corrige defectos confirmados leyendo el código; **no agrega funcionalidades nuevas**.
> **Cómo usarlo:** hay dos prompts independientes. Pegá primero el **2.3-A** y validá el checklist de QA de la Fase 2.3. Después, **antes de cargar jugadores reales**, pegá el **2.3-B** (privacidad del DNI). El 2.3-B es un cambio invasivo: va en un commit aparte.
> **Qué NO incluye** (decisión consciente, ver el final del documento): cupo de plantel en reglas, App Check, el email del admin inicial, y la creación de documentos `jugadores` sueltos por delegados.

---

# Prompt 2.3-A — Correcciones y endurecimiento

## Prompt para copiar y pegar

Hacé las siguientes correcciones sobre el código actual. **No agregues funcionalidades nuevas.** Cada punto trae el síntoma y el criterio de aceptación. Al terminar corré `npm ci`, `npm run lint`, `npm test`, `npm run test:rules` y `npm run build`, y mostrá el diff de `firestore.rules`.

### A.1 Instalación y build
1. `npm ci` falla en un checkout limpio: `@firebase/rules-unit-testing@^6` exige `firebase@^13` y el proyecto usa `firebase@^11`. Bajá `@firebase/rules-unit-testing` a `^4.0.1` (su peer es `firebase ^11`), regenerá `package-lock.json` y comprobá que `npm ci` funciona **sin** `--legacy-peer-deps` ni `.npmrc` especial.
2. El paquete de producción pesa ~1 MB (256 KB comprimido). Cargá `AdminPanel` y `DelegatePortal` con `React.lazy` + `Suspense` (con un indicador de carga simple) para que el Portal Público no descargue el código de admin y delegado. Verificá con `npm run build` que se generan chunks separados.

### A.2 Reglas de Firestore
1. **`list` público abierto.** Hoy hay `allow list: if true` en `torneos`, `categorias`, `zonas`, `equipos`, `inscripciones_equipos`, `partidos` y `estadisticas_partido`. Cualquiera puede listar una colección completa y gastar las 50.000 lecturas diarias. Pasá `list` a `isAdmin()` en todas. Antes de cambiarlo, buscá todos los `getDocs`/`query` de esas colecciones y confirmá que solo los usan flujos de admin (reconstrucción de datos públicos, reinicio, `fetchEstadisticasByPartido`, `deletePartido`); si encontrás un flujo público o de delegado que las liste, migralo a los documentos públicos. Mantené `get` como está.
2. **`planteles_jugadores`:** `list` permitido solo con `request.query.limit <= 60`. Cambiá `fetchPlantelesByInscripcion` de `limit(100)` a `limit(60)`.
3. **URLs solo `https`.** `escudo_url`, `logo_url` y `banner_url` deben empezar con `https://` en las reglas (`isOptionalHttpUrl`, `isOptionalBannerUrl`) y en el validador del cliente (`isSafeHttpUrl`). Actualizá el seed para que use URLs `https`.
4. **`copas_playoff` con vocabulario fijo.** Las reglas no pueden iterar un mapa, así que hoy no validan claves ni nombres. Restringí las claves a `oro`, `plata`, `bronce` y `playoffs` (`copas_playoff.keys().hasOnly([...])`) y, para cada clave presente, que el valor sea un string de 1 a 30 caracteres (una condición explícita por clave). Mantené el máximo de 4 entradas.
   * El editor de copas del admin pasa a elegir el identificador de esa lista (no se genera más con `slugifyCopaId`) y permite editar solo el **nombre visible**. Eliminá `slugifyCopaId`.
   * `buildPlayoffBracket` debe exigir `copaId` (parámetro obligatorio): hoy, si falta, mezcla copas.
5. **`partidos`: revalidar en `update`.** Hoy solo el `create` comprueba los equipos. En `create` y en `update` exigí que `local_id` y `visitante_id` existan en `inscripciones_equipos`, que sean distintos, y que pertenezcan a la categoría del partido (`local_id.split('__')[0] == categoria_id`, ídem visitante).
6. **`isValidParciales`:** valida solo el cuarto 1. Validá cada elemento posible (hasta 8 cuartos, con guardas de tamaño) como entero entre 0 y 100.
7. Agregá los tests del emulador correspondientes (ver A.6).

### A.3 Datos públicos: arranque y consistencia
1. **Falta de documentos públicos.** Si la base no tiene `public_snapshots/_index`, `_equipos` o el documento de algún torneo, los guardados del admin fallan con "not found" (usan `batch.update`), y `saveEquipo` / `saveTorneo` (alta) pueden crear un `_equipos` o `_index` con una sola entrada. Al abrir el Panel Admin, detectá si falta alguno de esos documentos: mostrá un aviso bloqueante *"Faltan datos públicos"* con el botón **"Reconstruir ahora"** y deshabilitá los guardados hasta que se reconstruyan.
2. **`rebuildPublicSnapshots` no debe truncar.** Hoy tiene topes (por ejemplo 2.000 líneas de estadísticas, 1.000 partidos) y sobrescribe los documentos públicos con datos incompletos. Paginá cada colección hasta agotarla (páginas de 500 con `startAfter`). Si una lectura falla o un documento resultante supera ~900 KB, **abortá sin escribir nada** y mostrá el error.
3. **Sin relectura tras guardar.** Quitá `loadAllSnapshots(true)` después de cada guardado del admin (hoy relee `2 + N_torneos` documentos). Aplicá el mismo parche al estado en memoria y a la caché de `sessionStorage`, como ya hace el flujo del delegado.
4. **No pisar lo que editó el delegado.** Al guardar un equipo, el admin debe leer la entrada actual de `_equipos` (1 lectura) y escribir **solo los campos que cambió** (ruta de campo `equipos.{id}.nombre`, etc.), no el objeto completo.
5. **Estadísticas públicas con nombre o dorsal viejo.** Cuando el admin cambia nombre o dorsal de un jugador (`syncPlayerDetailsAcrossRostersAdmin`), actualizá también las líneas de ese jugador en `public_stats/{categoriaId}` dentro de la misma operación. `saveEstadisticasPartido` no debe salir antes con `mutations === 0` si cambió el nombre o el dorsal. Agregá en el Panel Admin la acción **"Reconstruir estadísticas públicas"** (regenera solo `public_stats`) para recuperar el caso en que el cambio lo haya hecho un delegado, que no puede escribir `public_stats`.
6. **Quitá `testConnection()` de `src/lib/firebase.ts`.** Hace una lectura de `test/connection` en cada carga (sin regla, es una request denegada por visita) y rompe el objetivo de "0 lecturas con caché".

### A.4 Integridad de datos
1. **Borrados con guardas.** Hoy borrar deja datos huérfanos (incluida información personal en `planteles_privado` y `jugadores`). Bloqueá el borrado, en el servicio y en la UI, con un mensaje que diga qué falta quitar primero y cuántos hay:
   * torneo con categorías; categoría con zonas, inscripciones o partidos; zona con inscripciones o partidos asignados;
   * equipo con inscripciones, invitaciones de delegado o perfiles de delegado;
   * inscripción con partidos o planteles (contá planteles con `getCountFromServer`).
   Usá los conteos en memoria cuando existan.
2. **Mover un partido de playoff.** Cambiar copa, fase u orden cambia el ID y deja huérfanas las estadísticas. Bloquealo si el partido tiene estadísticas cargadas (mensaje: "Borrá las estadísticas antes de mover el partido"). Además, el documento público del partido debe escribirse con exactamente los mismos campos que el documento base.
3. **Reinicio de datos.** Si se interrumpe, los documentos públicos quedan vacíos: el aviso de A.3.1 debe cubrir ese caso. En la sección de delegados, marcá con una advertencia las invitaciones cuyo `equipo_id` ya no existe.
4. **Alta de jugador por el delegado** (`delegateAddOrUpdatePlantelJugador`): hoy un `permission-denied` se usa como control de flujo y el mensaje final siempre culpa a la fecha límite. Verificá explícitamente la fecha límite antes de escribir (mensaje claro de "lista cerrada"), y en el reintento mostrá el error real si vuelve a fallar.

### A.5 Interfaz
1. **Líderes vacío tras "Actualizar".** El efecto de `refreshVersion` vacía `statsCache`, pero el efecto que carga los líderes lee todavía el `statsCacheRef` viejo y no vuelve a pedir los datos. Tras "Actualizar", volvé a cargar las estadísticas de la categoría activa si la pestaña es Líderes o si hay un detalle de partido abierto.
2. **Filtros que se arrastran entre categorías.** Pasá `key={activeCategoria.id}` a `FixtureView`, `ScorersView`, `PlayoffsView`, `StandingsView` y `TeamsView`, o reseteá sus filtros al cambiar de categoría.
3. **Próximos Partidos:** un partido `programado` cuya hora ya pasó desaparece de la lista aunque siga en juego. Usá la ventana `[ahora − 3 h, ahora + 48 h]`. Mantené la regla de "próxima fecha con partidos" cuando la ventana queda vacía.
4. **`parseArgentinaFechaHora`:** agregá el ancla `$` a la expresión regular (hoy acepta sufijos como `Z` u offsets y los ignora) y validá que el día exista en ese mes (`2027-02-31` hoy se desplaza a marzo).
5. **Zona horaria de `fecha_limite_lista`:** verificá `toDatetimeLocalValue` / `fromDatetimeLocalValue`. Debe interpretar y mostrar el valor en hora de Argentina (UTC−3, sin horario de verano) aunque el navegador esté en otra zona. Si hoy depende de la zona del navegador, corregilo y agregá un test.
6. **Header del portal:** muestra "LigaBase" / "LB" fijos. Mostrá `torneo.nombre` y, si existe, `torneo.logo_url`.
7. **Contraste del acento sobre fondo blanco.** El tema garantiza contraste de texto sobre cada color de fondo, pero no del color de acento usado **como texto sobre blanco** (por ejemplo en `PlayoffsView`). Agregá en `theme.ts` una variante `acentoTexto` que oscurezca el acento hasta alcanzar contraste mínimo 4.5:1 sobre blanco y usala donde el acento se use como color de texto.
8. Confirmá con un test que `calculateScorersLeaderboard` ignora las líneas de partidos que no están `finalizado`.

### A.6 Tests
Agregá o actualizá, siempre con casos que fallarían si el código estuviera mal:
* **Emulador de reglas:**
  * anónimo no puede `list` ninguna de las colecciones base de A.2.1; sí puede `get` donde antes podía;
  * `list` de `planteles_jugadores` sin `limit` o con `limit` mayor a 60 → denegado; con `limit(60)` y filtro → permitido;
  * URL `http://` rechazada en equipo, torneo y banner; `https://` aceptada;
  * `copas_playoff` con clave fuera del vocabulario, nombre vacío o de más de 30 caracteres → rechazado;
  * partido con `local_id` de otra categoría, `local_id == visitante_id` o inscripción inexistente → rechazado, tanto en `create` como en `update`;
  * parciales con un cuarto fuera de rango (no solo el primero) → rechazado;
  * **lote grande de estadísticas:** un solo `writeBatch` con 2 equipos × 20 jugadores en `estadisticas_partido` más la entrada de `public_stats`, ejecutado como admin, **debe pasar** (verifica que no se supera el límite de accesos a documentos por lote; si falla, partí el guardado en lotes más chicos y documentalo).
* **Dominio:** ventana de Próximos Partidos (incluye partido iniciado hace 2 horas, excluye uno de hace 4), `parseArgentinaFechaHora` (rechaza `2027-02-31` y sufijo `Z`), conversión de `fecha_limite_lista`, contraste de `acentoTexto`, `buildPlayoffBracket` sin mezclar copas.
* Corré también los tests de Playwright y corregí los que dependan de lo cambiado.

### A.7 Documentación
Actualizá `security_spec.md` (nuevas restricciones de `list`, https, vocabulario de copas, límites conocidos) y `docs/modelo_de_datos_maestro.md` (vocabulario de copas, restricción `https`).

### Al finalizar
Resumí los cambios por sección (A.1 a A.7), indicá cuáles tests nuevos agregaste y mostrá el diff de `firestore.rules`. Si algún punto no se pudo cumplir tal cual, explicá por qué y qué hiciste en su lugar.

---

# Prompt 2.3-B — Privacidad del DNI (hacer antes de cargar jugadores reales)

## Contexto del problema
El identificador de jugador `jug_<20 hex>` se calcula a partir del DNI con PBKDF2 y una sal fija que está en el código del navegador (`src/domain/hash.ts`). Ese ID se publica en `planteles_jugadores`, `estadisticas_partido` y `public_stats`, junto con el nombre completo. Como los DNI posibles son unos 5·10⁷ y la sal es pública, cualquiera puede recorrerlos y recuperar el DNI de cada jugador (estimación: minutos a pocas horas con una GPU). Hay que desacoplar los IDs públicos del DNI.

## Prompt para copiar y pegar

Implementá este cambio de privacidad. **No cambia lo que ve el usuario.** No hay datos reales: podés reiniciar los datos de prueba y actualizar el seed en lugar de escribir una migración.

### B.1 Diseño
* El ID derivado del DNI (`jug_<hex>`, a partir de ahora `dniKey`) pasa a usarse **solo en documentos privados**: `jugadores/{dniKey}` y `planteles_privado/{categoria_id}__{dniKey}`. Con eso se sigue garantizando por ID que un DNI aparece una sola vez por categoría.
* Cada fila de plantel recibe un **`pub_id` aleatorio** (`jp_` + 20 hex generados con `crypto.getRandomValues`), distinto por categoría e inscripción. Se guarda en `planteles_privado.pub_id`.
* Todo documento de lectura pública usa `pub_id` en lugar de `dniKey`:
  * `planteles_jugadores/{categoria_id}__{pub_id}` con `jugador_id = pub_id`;
  * `estadisticas_partido/{partido_id}__{pub_id}` con `jugador_id = pub_id`;
  * las líneas de `public_stats` (`jugador_id = pub_id`).
* `pub_id` no se puede derivar del DNI ni vincular entre categorías. Un jugador que juega en dos categorías tiene dos `pub_id` distintos.

### B.2 Cambios a realizar
1. **Servicio y dominio:** adaptá `tournamentService.ts`, `publicSnapshots.ts`, `scorers.ts`, `validation.ts`, los tipos y el seed. Cada alta de plantel crea en la misma transacción el `planteles_privado` (con `pub_id`) y el `planteles_jugadores` público; editar o borrar un jugador debe localizar el documento público por `categoria_id__pub_id` usando el `pub_id` del documento privado.
2. **Reglas:** `jugador_id` en documentos públicos debe cumplir `^jp_[a-f0-9]{20}$`; `planteles_jugadores` y `estadisticas_partido` usan el patrón de ID con `pub_id`; `planteles_privado` exige `pub_id` con ese formato y mantiene el ID con `dniKey`. Ningún documento público puede tener un campo con formato `jug_…`.
3. **Estadísticas y Líderes:** actualizá carga, `public_stats`, el detalle de partido y los líderes para usar `pub_id`. La planilla de partido y la carga de estadísticas deben resolver cada jugador por `pub_id`.
4. **Tests:**
   * ningún documento de las colecciones públicas ni de `public_snapshots` / `public_stats` contiene un valor con formato `jug_…` (test sobre el armado de snapshots y sobre el seed);
   * dos inscripciones de la misma persona en categorías distintas producen `pub_id` distintos;
   * reglas: un `jugador_id` público con formato `jug_…` es rechazado;
   * la unicidad "un DNI una vez por categoría" sigue funcionando (el segundo alta del mismo DNI en la misma categoría falla).
5. **Reinicio y seed:** reiniciá los datos de prueba y verificá que el seed funciona.
6. **Auditoría de DNI repetidos (admin):** las reglas no pueden comprobar que el `dniKey` realmente derive del DNI, así que un cliente modificado podría inscribir el mismo DNI dos veces en una categoría usando otro `dniKey`. Agregá en el Panel Admin la acción **"Detectar DNI repetidos"**, que lee `planteles_privado` bajo demanda y lista los DNI que aparecen más de una vez en una misma categoría. Es solo un informe, sin correcciones automáticas.
7. **Documentación:** actualizá `docs/modelo_de_datos_maestro.md` y `security_spec.md`: qué ID usa cada colección y por qué.

### Al finalizar
Informá qué colecciones usan `pub_id` y cuáles `dniKey`, mostrá el diff de `firestore.rules` y confirmá que ningún documento público contiene el ID derivado del DNI.

---

## Decisiones y límites conocidos (no incluidos en esta fase)
* **Cupo de plantel:** sigue validándose solo en la interfaz (decisión previa).
* **App Check:** reduciría el abuso de `get` sobre los documentos públicos, pero no está incluido. Si el consumo de lecturas crece, es la siguiente medida a evaluar.
* **Email del admin inicial en el código del navegador** (`firebase.ts`): expone un email, no credenciales. Se acepta por ahora.
* **Delegado que crea documentos `jugadores` sueltos:** puede consumir escrituras diarias. Riesgo bajo; revisar el consumo si se detecta uso anormal.
* **Estadísticas públicas tras cambios de nombre o dorsal hechos por un delegado:** el delegado no puede escribir `public_stats`; se corrige desde el admin con "Reconstruir estadísticas públicas".
