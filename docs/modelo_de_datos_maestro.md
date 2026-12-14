# Modelo de Datos Maestro (Fases 1 a 4)

Este documento es la fuente de verdad para nombres de colecciones, campos, relaciones y restricciones. Refleja el **esquema real** del código (IDs determinísticos, `planteles_privado`, invitaciones de delegados, documentos públicos precalculados). Mantener estos nombres exactos entre fases evita migraciones destructivas.

Leyenda de fases: F1, F2 = ya implementadas · **F2.1** = documentos públicos y limpieza · **F2.2** = perfil de equipo, estadísticas completas, copas y tema · F3, F4 = pendientes.

---

## 1. Estructura Multi-Torneo

### `torneos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | string (PK) | F1 | No puede ser `_index` ni `_equipos` (reservados en `public_snapshots`) |
| `nombre` | string | F1 | Ej: "Torneo de Verano 2027" |
| `slug` | string (único) | F1 | Ej: `verano-2027` |
| `fecha_inicio` / `fecha_fin` | date (`YYYY-MM-DD`) | F1 | |
| `fecha_limite_lista` | **Timestamp**, nullable | F2 | Tope para edición de planteles por delegados. Siempre `Timestamp`, nunca string |
| `estado` | enum | F1 | `borrador`, `inscripcion`, `en_curso`, `finalizado` |
| `pts_victoria` / `pts_derrota` / `pts_wo` | int | F1 | Default `2` / `1` / `0` |
| `logo_url` | string, nullable | F1 | URL `https` (F2.3) |
| `max_jugadores_plantel` | int, nullable | F2.2 | 0–100. `null` o `0` = sin límite. **Solo se valida en la UI** |
| `tema_visual` | mapa | F2.2 | `{ color_primario, color_secundario, color_acento, banner_url }`. Colores `#RRGGBB`; `banner_url` URL `https` ≤ 500 o vacío (F2.3). Default `#DC2626`, `#1D4ED8`, `#EAB308` |

### `categorias`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | string (PK) | F1 | |
| `torneo_id` | FK → `torneos.id` | F1 | |
| `nombre` | string | F1 | Ej: "Torneo Masculino", "Torneo Femenino" |
| `formato` | enum | F1 | `todos_contra_todos`, `zonas_y_playoffs` |
| `copas_playoff` | mapa `{ copa_id: nombre }` | F2.2 / F2.3 | 0 a 4 entradas. Desde la F2.3 `copa_id` solo puede ser `oro`, `plata`, `bronce` o `playoffs` (las reglas no pueden iterar mapas); el nombre visible (1–30 caracteres) es libre. Ej: `{"oro":"Copa de Oro","plata":"Copa de Plata"}`. Un solo cuadro: `{"playoffs":"Playoffs"}` |

### `zonas`
`id`, `categoria_id` (FK), `nombre` (Ej: "Zona A", "Zona B", "Única"). Sin límite de cantidad de zonas por categoría (la cantidad de equipos todavía no está definida).

---

## 2. Padrón Global (persiste entre torneos)

### `equipos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | string (PK) | F1 | |
| `nombre` | string (2–100) | F1 | El delegado lo edita (F2.2) |
| `nombre_corto` | string (2–10) | F1 | El delegado lo edita (F2.2) |
| `escudo_url` | string, nullable | F1 | URL `https` ≤ 500 (F2.3; antes `http(s)`). **No hay subida de archivos.** El delegado lo edita (F2.2) |
| `color_primario` | string `#RRGGBB` | F1 | Solo admin |
| `descripcion` | string, máx. 300 | F2.2 | Introducción del equipo. El delegado la edita |

* Si una misma institución juega en femenino y masculino, conviene crear **dos equipos distintos** (cada uno con su delegado, descripción y escudo).

### `jugadores` (solo Admin: contiene PII)
| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | string | `jug_<20 hex>`: derivado del DNI normalizado con PBKDF2 (opaco, no es el DNI) |
| `dni` | string | Solo dígitos, 6–12 |
| `nombre`, `apellido` | string | |
| `fecha_nacimiento` | date | |
| `telefono` | string, nullable | |

---

## 3. Inscripciones y Planteles

### `inscripciones_equipos`
| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | string | `${categoria_id}__${equipo_id}` (garantiza `UNIQUE(categoria_id, equipo_id)`) |
| `categoria_id`, `equipo_id` | FK | |
| `zona_id` | FK, nullable | |
| `estado` | enum | `pendiente`, `aprobado`, `baja` |
| `monto_inscripcion_pactado` | número | F3. Default `0` |

### `planteles_jugadores` (público, sin PII)
| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | string | `${categoria_id}__${jugador_id}` (garantiza `UNIQUE(categoria_id, jugador_id)`) |
| `inscripcion_equipo_id`, `categoria_id`, `jugador_id` | FK | `jugador_id` es el ID opaco, nunca el DNI |
| `nombre_completo` | string | Desnormalizado para lectura pública |
| `dorsal` | int 0–99 | |
| `es_confederado` | boolean | Histórico por torneo |
| `habilitado` | boolean | |

### `planteles_privado` (espejo con PII, por equipo)
Mismo ID que `planteles_jugadores`. Campos: `inscripcion_equipo_id`, `categoria_id`, `equipo_id`, `jugador_id`, `dni`, `nombre`, `apellido`, `fecha_nacimiento`, `telefono`. Lo leen Admin y el delegado **de ese equipo** (consulta siempre con `where('equipo_id','==',miEquipo)`).

---

## 4. Partidos y Estadísticas

### `partidos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | string | F1 | Fase regular: libre. **Playoffs: `playoff__{categoria_id}__{copa_id}__{fase}__{orden_llave}`** (F2.2; antes sin `copa_id`) |
| `categoria_id` | FK | F1 | |
| `zona_id` | FK, nullable | F1 | `null` en playoffs |
| `fase` | enum | F1 | `regular`, `octavos`, `cuartos`, `semis`, `final`, `tercer_puesto` |
| `copa_id` | string, nullable | F2.2 | `null` en `regular`; obligatorio en playoffs y debe ser clave de `categorias.copas_playoff` |
| `numero_fecha` | int | F1 | |
| `orden_llave` | int, nullable | F2 | Octavos 1–8, cuartos 1–4, semis 1–2, final y 3er puesto 1. `UNIQUE(categoria_id, copa_id, fase, orden_llave)` por ID |
| `local_id`, `visitante_id` | FK → `inscripciones_equipos.id` | F1 | |
| `fecha_hora` | string `YYYY-MM-DDTHH:mm:ss` | F1 | **Sin zona horaria: se interpreta siempre como hora de Argentina** |
| `cancha` | string | F1 | |
| `estado` | enum | F1/F4 | `programado`, `en_vivo` (F4), `finalizado`, `postergado`, `wo_local`, `wo_visitante` |
| `puntos_local`, `puntos_visitante` | int, nullable | F1 | |
| `parciales_json` | mapa | F1 | `{"local":[18,20,15,22],"visitante":[15,19,18,20]}` |
| `cuarto_actual`, `faltas_equipo_*`, `tiempos_muertos_*` | int | F4 | |

### `estadisticas_partido`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | string | F2 | `${partido_id}__${jugador_id}` |
| `partido_id`, `categoria_id`, `jugador_id`, `equipo_id` | FK | F2 | Inmutables en `update` |
| `puntos` | int 0–200 | F2 | |
| `rebotes`, `asistencias`, `robos`, `tapones` | int 0–100 | F2.2 | Default `0` |
| `valoracion` | int **−50 a 200** | F2.2 | Carga manual; puede ser negativa |

### `eventos_partido` *(Fase 4)*
`id`, `partido_id`, `cuarto`, `inscripcion_equipo_id`, `jugador_id` (nullable), `tipo_evento`, `valor`, `timestamp_local`, `anulado`.

---

## 5. Documentos públicos precalculados (Fase 2.1)

El portal público **no lee las colecciones base**: lee estos documentos. Usan **mapas indexados por ID**. El admin los actualiza en el mismo `writeBatch` que el documento base; el botón "Reconstruir datos públicos" los regenera desde cero. Lectura pública por `get`; **`list` denegado**.

| Documento | Contenido | Quién escribe |
| :--- | :--- | :--- |
| `public_snapshots/_index` | `torneos: { id: {id, nombre, slug, estado, logo_url} }`, `actualizado_en` | Admin |
| `public_snapshots/{torneoId}` | `torneo`, `categorias`, `zonas`, `inscripciones`, `partidos` (mapas), `actualizado_en`. Sin equipos ni planteles | Admin |
| `public_snapshots/_equipos` | `equipos: { id: {id, nombre, nombre_corto, escudo_url, color_primario, descripcion} }`, `actualizado_en` | Admin; **delegado** solo su propia entrada, solo `nombre`, `nombre_corto`, `escudo_url`, `descripcion` (F2.2) |
| `public_stats/{categoriaId}` | `partidos: { partidoId: [ {jugador_id, nombre_completo, dorsal, equipo_id, puntos, rebotes, asistencias, robos, tapones, valoracion} ] }`, `actualizado_en` | Admin |

---

## 6. Gestión, Disciplina, Sponsors y Usuarios

### `perfiles_usuario` *(Fase 1)*
`id` (= UID de Auth), `email`, `nombre`, `rol` (`admin`, `delegado`, `planillero`), `equipo_id` (nullable), `activo`.

### `invitaciones_delegados` *(Fase 2)*
`id` (= email normalizado en minúsculas), `email`, `equipo_id`, `activo`, `creado_por` (UID del admin). El primer login de un delegado crea su perfil validando la invitación.

### `system_config/bootstrap` *(Fase 1)*
`firstAdminUid`, `initialized`. Define el primer admin.

### `movimientos_tesoreria` *(Fase 3)*
`id`, `torneo_id`, `tipo` (`ingreso`, `egreso`), `categoria_movimiento`, `inscripcion_equipo_id` (nullable), `monto`, `fecha`, `metodo_pago`, `descripcion`, `creado_por`.

### `sanciones` *(Fase 3)*
`id`, `torneo_id`, `jugador_id`, `inscripcion_equipo_id`, `fechas_suspension`, `fechas_cumplidas`, `motivo`, `activa`, `fecha_creacion`.

### `sponsors` *(Fase 3)*
`id`, `torneo_id`, `nombre`, `logo_url`, `link_url`, `nivel` (`principal`, `secundario`), `orden`, `activo`.
