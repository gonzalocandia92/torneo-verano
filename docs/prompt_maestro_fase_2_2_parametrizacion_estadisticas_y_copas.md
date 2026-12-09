# Prompt Maestro — Fase 2.2: Perfil de Equipo, Estadísticas Completas, Copas de Playoff, Próximos Partidos y Tema Visual

> **Uso:** Pegar en **Google AI Studio Apps** **después** de cerrar y validar la Fase 2.1 (optimización de lecturas). Esta fase asume que existen `public_snapshots/_index`, `public_snapshots/{torneoId}`, `public_snapshots/_equipos` y `public_stats/{categoriaId}`.

---

## Prompt para copiar y pegar

Sobre la aplicación actual (Fases 1, 2 y 2.1) vamos a implementar la **Fase 2.2**: perfil de equipo editable por el delegado, estadísticas completas de básquet, copas de playoff (Oro / Plata), bloque "Próximos Partidos", desempate FIBA con triple empate y tema visual por torneo.

Mantené intactas las funcionalidades y reglas de seguridad existentes. **Todo dato nuevo que el público vea debe viajar por los documentos públicos de la Fase 2.1** (no agregues lecturas de colecciones completas al portal público). No hay datos reales: podés tratar el esquema nuevo como el único válido, actualizar el Seed y reiniciar los datos de prueba.

Decisiones ya tomadas (no las cambies ni agregues parámetros que no figuren acá):
* El cupo de jugadores por plantel se valida **solo en la interfaz** (no en `firestore.rules`).
* Las 6 estadísticas (puntos, rebotes, asistencias, robos, tapones, valoración) están **siempre activas**; no hay interruptor por torneo.
* El delegado **siempre** puede editar el perfil de su equipo (no hay interruptor).
* Escudo y banner son **URLs** (no hay subida de archivos).
* La regla de confederados (máximo 3 en cancha, control manual) queda como está.

### 1. Extensión del modelo de datos
* **`torneos`**: `max_jugadores_plantel` (int, 0–100, `null`/`0` = sin límite; ej. `20`) y `tema_visual` (mapa) con `color_primario`, `color_secundario`, `color_acento` (hex `#RRGGBB`) y `banner_url` (URL `http(s)` ≤ 500 caracteres, o vacío). Valores por defecto: `#DC2626`, `#1D4ED8`, `#EAB308`.
* **`categorias`**: `copas_playoff`, un **mapa** `{ [copa_id]: nombre }` de 0 a 4 entradas. `copa_id` es un slug (`^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 20 caracteres) y el nombre un texto de 1 a 30 caracteres. Ejemplos: `{ "oro": "Copa de Oro", "plata": "Copa de Plata" }`, o `{ "playoffs": "Playoffs" }` para un único cuadro. Una categoría `todos_contra_todos` puede tener `{}`.
* **`equipos`**: `descripcion` (texto, máx. 300 caracteres, opcional).
* **`partidos`**: `copa_id` (string, nullable). Debe ser `null` en fase `regular` y **obligatorio** en fases eliminatorias, y tiene que ser una clave de `categorias.copas_playoff` de esa categoría.
  * **ID determinístico de playoff**: pasa a ser `playoff__{categoria_id}__{copa_id}__{fase}__{orden_llave}`. Así Oro y Plata pueden tener cada una su "semis 1" sin colisionar. Actualizá `makePlayoffPartidoId`, la regla `isValidPlayoffSlot` y los tests. `copa_id`, `fase` y `orden_llave` son inmutables en `update`.
* **`estadisticas_partido`**: además de `puntos`, agregar `rebotes`, `asistencias`, `robos`, `tapones` (enteros 0–100) y `valoracion` (entero **de −50 a 200**; puede ser negativa). Todos obligatorios con valor `0` por defecto al guardar. `puntos` sigue en 0–200.
* **`public_stats/{categoriaId}`**: cada línea de `partidos.{partidoId}` suma `rebotes`, `asistencias`, `robos`, `tapones` y `valoracion`.
* Actualizá **todos** los validadores de `firestore.rules` (`isValidTorneo`, `isValidCategoria`, `isValidEquipo`, `isValidPartido`, `isValidEstadisticaPartido` y los `affectedKeys().hasOnly([...])` de cada `update`) para aceptar solo estos campos nuevos, con sus rangos y longitudes. Un campo no listado debe seguir siendo rechazado.
* Los documentos públicos de la 2.1 incorporan estos campos: `tema_visual` y `max_jugadores_plantel` en `torneo`, `copas_playoff` en cada categoría, `copa_id` en cada partido y `descripcion` en cada equipo de `_equipos`. Actualizá la validación de claves de esos documentos en las reglas.

### 2. Panel Admin: configuración del torneo y copas
* En crear/editar **Torneo**, sección **"Configuración y apariencia"**:
  * Tres selectores de color (primario, secundario, acento) con vista previa, y campo de URL de la foto/banner de portada.
  * Campo numérico **"Máximo de jugadores por plantel"** (vacío o 0 = sin límite).
* En crear/editar **Categoría**: editor de copas de playoff (agregar/quitar, máximo 4). El `copa_id` se genera automáticamente desde el nombre (sin tildes, minúsculas, guiones) y no se puede cambiar una vez que hay partidos en esa copa.
* En el **Fixture**, al crear un partido eliminatorio hay que elegir la **copa** (de las de la categoría); validar que el cruce no repita `copa + fase + orden_llave`.
* **Ayuda de clasificados (solo lectura, opcional):** en la vista de playoffs del admin, un panel que muestre por zona las posiciones actuales y la sugerencia "1° y 2° de cada zona → Copa de Oro; 3° y 4° → Copa de Plata". Es informativo: los cruces se siguen cargando a mano.
* Cada guardado actualiza el documento público correspondiente en el mismo batch (regla de la Fase 2.1).

### 3. Delegado: pestaña "Mi equipo" y cupo en la lista de buena fe
* **Mi equipo:** el delegado edita **nombre**, **nombre corto** (2 a 10 caracteres), **escudo (URL)** e **introducción** (`descripcion`, contador de caracteres hasta 300) de su equipo, con vista previa de cómo se ve en el portal. No edita el color ni ningún otro equipo.
* **Guardado atómico:** un único `writeBatch` actualiza `equipos/{id}` **y** la entrada `equipos.{id}` de `public_snapshots/_equipos`. Sin lecturas adicionales. Después de guardar, el delegado ve el cambio de inmediato (actualizá su estado local y la entrada de caché de `_equipos`), y el público lo ve al refrescar o al vencer la caché de 5 minutos.
* **Reglas** (en `firestore.rules`):
  * `equipos/{equipoId}`: además del admin, permitir `update` a un delegado activo cuando `equipoId == myEquipoId()`, con `affectedKeys().hasOnly(['nombre','nombre_corto','escudo_url','descripcion'])` y `isValidEquipo`.
  * `public_snapshots/_equipos`: permitir `update` a un delegado activo solo si cambia únicamente `equipos` y `actualizado_en`; que `incoming().equipos.diff(existing().equipos).affectedKeys().hasOnly([myEquipoId()])`; que esa entrada ya exista; y que los campos `nombre`, `nombre_corto`, `escudo_url` y `descripcion` de la entrada coincidan con `getAfter(/databases/$(database)/documents/equipos/$(myEquipoId())).data`, para que nadie pueda publicar datos distintos de los guardados. El delegado no puede crear ni borrar entradas, ni tocar `color_primario`.
* **Cupo de plantel (solo UI):** si el torneo tiene `max_jugadores_plantel > 0`, mostrar en la Lista de Buena Fe el contador **"Jugadores inscriptos: 14 / 20"** (por inscripción/categoría) y **deshabilitar "Agregar jugador"** al llegar al tope con un mensaje claro. El admin puede superar el tope **con una confirmación explícita** y un aviso visible. Documentá en `security_spec.md` que el cupo no se valida en las reglas (limitación conocida y aceptada por ahora).

### 4. Estadísticas completas
* **Carga (Admin):** el formulario de resultado post-partido muestra, para cada jugador de los dos planteles, las columnas **PTS, REB, AST, ROB, TAP, VAL** (la actual "Cargar puntos por jugador" se amplía). Validar los rangos; `VAL` acepta negativos. Guardar escribe `estadisticas_partido` y la entrada del partido en `public_stats/{categoriaId}` en el mismo batch (máximo 500 operaciones por batch).
* **Detalle de partido (público):** al tocar un partido finalizado se abre un detalle con el marcador, los parciales y la tabla de estadísticas de ambos equipos. Se arma con `public_stats` (ya cargado para la pestaña o 1 lectura), **sin leer `estadisticas_partido`**.
* **Pestaña "Líderes"** (reemplaza a "Goleadores"; `PublicTab` pasa de `'goleadores'` a `'lideres'`): filtros **Puntos | Rebotes | Asistencias | Robos | Tapones | Valoración**, con alternador **Total | Promedio** (promedio por partido jugado). Orden: valor elegido desc → el otro valor desc → partidos jugados asc → nombre. Se excluyen los jugadores con total 0 en esa estadística, **excepto** en Valoración, donde entran todos los que jugaron. Solo cuentan partidos `finalizado`.

### 5. Playoffs por copas y "Próximos Partidos"
* **Playoffs (público):** si la categoría tiene más de una copa, un selector (control segmentado, por ejemplo *Copa de Oro | Copa de Plata*) arriba de la pestaña, con un cuadro de llaves independiente por copa. Con una sola copa no se muestra el selector. Si una copa no tiene cruces, mostrar "Todavía no hay cruces cargados".
* **Próximos Partidos (portada pública):** bloque destacado arriba del fixture, sin lecturas adicionales (usa los partidos del snapshot):
  * Muestra los partidos `programado` de la categoría seleccionada que empiezan en las **próximas 48 horas**; si no hay, los de la **próxima fecha con partidos programados**.
  * `fecha_hora` se guarda como texto sin zona horaria (`YYYY-MM-DDTHH:mm:ss`): interpretala **siempre como hora de Argentina (`America/Argentina/Buenos_Aires`)**, y calculá "ahora" en esa zona con `Intl`, sin depender de la zona del dispositivo.
  * Cada tarjeta muestra día, hora, cancha, categoría y, en playoffs, copa y fase. Ordenados por hora. Si no hay nada programado, el bloque se oculta.

### 6. Desempate FIBA con triple empate (y más)
Reemplazá el desempate actual de `calculateStandings` (hoy: PTS → DIF → PF generales y recién después el cruce directo) por el criterio FIBA, **recursivo**:

1. Ordenar por PTS general descendente. Los equipos con igual PTS forman un **grupo empatado**.
2. Para cada grupo de 2 o más equipos, armar una **mini-tabla** solo con los partidos de fase regular jugados **entre esos equipos** (incluyendo W.O.), y ordenar por: PTS de la mini-tabla → DIF de la mini-tabla → PF de la mini-tabla.
3. Si el criterio separa al grupo en subgrupos más chicos, los equipos que siguen exactamente empatados dentro de un subgrupo se resuelven **volviendo al paso 2 solo con los equipos de ese subgrupo** (con una mini-tabla nueva, que usa únicamente los partidos entre ellos).
4. Si un grupo no se puede dividir más (la mini-tabla no lo separa, o los equipos no se enfrentaron), desempatar por **DIF general → PF general → orden alfabético** (este último solo para que el resultado sea determinístico).
5. Los partidos de playoffs **nunca** entran en la tabla.

Tests de dominio obligatorios (reemplazan al test actual de "Head-to-Head cuando PTS, DIF y PF son idénticos"): doble empate; triple empate que la mini-tabla ordena por completo; triple empate circular (A>B>C>A) que cae al DIF general; empate de 4 equipos cuya mini-tabla deja un subgrupo de 2 que se resuelve con el cruce directo entre ellos; empate donde los equipos no jugaron entre sí; W.O. dentro de la mini-tabla.

### 7. Tema visual por torneo
* Inyectá `torneo.tema_visual` como variables CSS (`--color-primario`, `--color-secundario`, `--color-acento`) en la raíz del Portal Público, con los colores por defecto si faltan. Cambiar de torneo cambia el tema. Con Tailwind v4 podés referenciarlas como `bg-[var(--color-primario)]` o declararlas en `@theme`.
* Usos: header y tab activo (primario), encabezados de tabla y badges de fase (secundario), Copa de Oro, líderes y detalles destacados (acento). Fondo general claro `#F8FAFC`, tarjetas blancas, texto oscuro.
* Calculá el color de texto (blanco u oscuro) según la luminancia de cada color de fondo para garantizar contraste, sea cual sea el color elegido por el admin.
* **Banner de portada:** si `banner_url` está cargado, mostrar un hero compacto con la foto y un degradado oscuro suave bajo el nombre del torneo. Si la imagen falla al cargar, ocultar el hero sin romper la página. `loading="lazy"` si corresponde.
* Los escudos con URL inválida o rota caen al avatar de iniciales/color existente.

### 8. Reglas, seeds y tests
* Actualizá `seedData.ts` y `seedDatabaseFromSpec` con `docs/datos_de_prueba_seed_data.md` (torneo con tema rojo/azul/amarillo, categorías Masculino y Femenino con Copa de Oro y Plata, descripciones, estadísticas completas y partidos de "mañana"), siempre idempotente, y regenerá los documentos públicos.
* Tests de reglas en `firestore.rules.emulator.test.ts`:
  * Admin crea/actualiza torneo con `tema_visual` y `max_jugadores_plantel` válidos; se rechazan colores inválidos, URL no `http(s)`, tope fuera de rango y claves desconocidas.
  * Playoff con `copa_id` inexistente en la categoría, `copa_id` en partido regular, o ID sin copa → rechazado. Oro y Plata con la misma fase y `orden_llave` → ambos válidos.
  * `estadisticas_partido` con `valoracion` negativa válida; rebotes > 100 o campos extra → rechazado.
  * Delegado A edita `nombre`, `escudo_url` y `descripcion` de **su** equipo y la entrada correspondiente de `_equipos` → permitido. Delegado A edita el equipo B, o `color_primario`, o publica en `_equipos` valores distintos de los de `equipos/{id}`, o toca otra entrada, o crea/borra entradas → denegado. Delegado inactivo o público → denegado.
* Corré `npm run lint`, `npm test`, `npm run test:rules` y los tests de Playwright. Actualizá `security_spec.md`.

### Al finalizar
Resumí los archivos modificados, mostrá el diff de `firestore.rules` e informá las lecturas aproximadas por visita pública (portada, Líderes, abrir un equipo, abrir el detalle de un partido) y por guardado del admin y del delegado.
