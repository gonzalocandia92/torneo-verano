# Modelo de Datos Maestro (Fases 1 a 4)

Este documento es la fuente de verdad para nombres de tablas, columnas, relaciones y restricciones. Mantener estos nombres exactos entre fases evita migraciones destructivas en Google AI Studio Apps.

---

## 1. Estructura Multi-Torneo

### `torneos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | Identificador único |
| `nombre` | VARCHAR | F1 | Ej: "Torneo de Verano 2027" |
| `slug` | VARCHAR (UNIQUE) | F1 | Ej: `verano-2027` |
| `fecha_inicio` | DATE | F1 | |
| `fecha_fin` | DATE | F1 | |
| `fecha_limite_lista` | TIMESTAMP | F2 | Tope para edición de delegados (nullable) |
| `estado` | ENUM | F1 | `borrador`, `inscripcion`, `en_curso`, `finalizado` |
| `pts_victoria` | INT | F1 | Default: `2` |
| `pts_derrota` | INT | F1 | Default: `1` |
| `pts_wo` | INT | F1 | Default: `0` |
| `logo_url` | TEXT | F1 | Nullable |

### `categorias`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `torneo_id` | FK → `torneos.id` | F1 | |
| `nombre` | VARCHAR | F1 | Ej: "Primera Masculino", "Femenino", "+35" |
| `formato` | ENUM | F1 | `todos_contra_todos`, `zonas_y_playoffs` |

### `zonas`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `categoria_id` | FK → `categorias.id` | F1 | |
| `nombre` | VARCHAR | F1 | Ej: "Zona A", "Zona B", "Única" |

---

## 2. Padrón Global (Persiste entre torneos)

### `equipos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `nombre` | VARCHAR | F1 | Ej: "Club Regatas" |
| `nombre_corto` | VARCHAR(10) | F1 | Ej: "REG" (para tablas en mobile) |
| `escudo_url` | TEXT | F1 | Nullable |
| `color_primario` | VARCHAR(7) | F1 | Hexadecimal, ej: `#1A5276` |

### `jugadores`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `dni` | VARCHAR (UNIQUE) | F1 | Solo dígitos, sin puntos ni espacios |
| `nombre` | VARCHAR | F1 | |
| `apellido` | VARCHAR | F1 | |
| `fecha_nacimiento` | DATE | F1 | |
| `telefono` | VARCHAR | F1 | Nullable |

---

## 3. Inscripciones y Planteles

### `inscripciones_equipos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `categoria_id` | FK → `categorias.id` | F1 | |
| `zona_id` | FK → `zonas.id` | F1 | Nullable |
| `equipo_id` | FK → `equipos.id` | F1 | |
| `estado` | ENUM | F1 | `pendiente`, `aprobado`, `baja` |
| `monto_inscripcion_pactado` | DECIMAL | F3 | Default: `0` |

* **Restricción:** `UNIQUE (categoria_id, equipo_id)`

### `planteles_jugadores`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `inscripcion_equipo_id` | FK → `inscripciones_equipos.id` | F1 | |
| `categoria_id` | FK → `categorias.id` | F1 | Denormalizado para validar DNI por categoría |
| `jugador_id` | FK → `jugadores.id` | F1 | |
| `dorsal` | INT | F1 | 0 a 99 |
| `es_confederado` | BOOLEAN | F1 | Default: `false` (histórico por torneo) |
| `habilitado` | BOOLEAN | F1 | Default: `true` |

* **Restricción:** `UNIQUE (categoria_id, jugador_id)`

---

## 4. Partidos, Estadísticas y Eventos

### `partidos`
| Campo | Tipo | Fase | Notas |
| :--- | :--- | :--- | :--- |
| `id` | UUID / INT (PK) | F1 | |
| `categoria_id` | FK → `categorias.id` | F1 | |
| `zona_id` | FK → `zonas.id` | F1 | Nullable en Playoffs |
| `fase` | ENUM | F1 | `regular`, `octavos`, `cuartos`, `semis`, `final`, `tercer_puesto` |
| `numero_fecha` | INT | F1 | Número de jornada o juego en serie |
| `orden_llave` | INT | F2 | Posición en el cuadro de Playoffs (nullable) |
| `local_id` | FK → `inscripciones_equipos.id` | F1 | |
| `visitante_id` | FK → `inscripciones_equipos.id` | F1 | |
| `fecha_hora` | TIMESTAMP | F1 | |
| `cancha` | VARCHAR | F1 | |
| `estado` | ENUM | F1/F4 | `programado`, `en_vivo` (F4), `finalizado`, `postergado`, `wo_local`, `wo_visitante` |
| `puntos_local` | INT | F1 | Nullable hasta iniciar/finalizar |
| `puntos_visitante` | INT | F1 | Nullable hasta iniciar/finalizar |
| `parciales_json` | JSON | F1 | `{"local":[18,20,15,22],"visitante":[15,19,18,20]}` |
| `cuarto_actual` | INT | F4 | Default: `1` |
| `faltas_equipo_local` | INT | F4 | Default: `0` |
| `faltas_equipo_visitante` | INT | F4 | Default: `0` |
| `tiempos_muertos_local` | INT | F4 | Default: `0` |
| `tiempos_muertos_visitante` | INT | F4 | Default: `0` |

### `estadisticas_partido` *(Fase 2)*
| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | UUID / INT (PK) | |
| `partido_id` | FK → `partidos.id` | |
| `jugador_id` | FK → `jugadores.id` | |
| `inscripcion_equipo_id` | FK → `inscripciones_equipos.id` | |
| `puntos` | INT | |

### `eventos_partido` *(Fase 4)*
| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `id` | UUID / INT (PK) | |
| `partido_id` | FK → `partidos.id` | |
| `cuarto` | INT | 1, 2, 3, 4, 5 (suplementario)... |
| `inscripcion_equipo_id` | FK → `inscripciones_equipos.id` | |
| `jugador_id` | FK → `jugadores.id` | Nullable (ej. tiempo muerto) |
| `tipo_evento` | ENUM | `punto_1`, `punto_2`, `punto_3`, `falta_personal`, `falta_tecnica`, `falta_antideportiva`, `tiempo_muerto`, `ingreso_cancha`, `salida_cancha` |
| `valor` | INT | `1`, `2`, `3` o `0` |
| `timestamp_local` | TIMESTAMP | Para sincronización offline |
| `anulado` | BOOLEAN | Default: `false` (para botón Deshacer) |

---

## 5. Gestión, Disciplina, Sponsors y Usuarios

### `perfiles_usuario` *(Fase 1)*
`id` (PK = Auth ID), `email` (UNIQUE), `nombre`, `rol` (`admin`, `delegado`, `planillero`), `equipo_id` (FK nullable), `activo` (boolean).

### `movimientos_tesoreria` *(Fase 3)*
`id`, `torneo_id` (FK), `tipo` (`ingreso`, `egreso`), `categoria_movimiento`, `inscripcion_equipo_id` (FK nullable), `monto` (decimal), `fecha` (date), `metodo_pago`, `descripcion`, `creado_por` (FK).

### `sanciones` *(Fase 3)*
`id`, `torneo_id` (FK), `jugador_id` (FK), `inscripcion_equipo_id` (FK), `fechas_suspension` (int), `fechas_cumplidas` (int), `motivo`, `activa` (boolean), `fecha_creacion` (timestamp).

### `sponsors` *(Fase 3)*
`id`, `torneo_id` (FK), `nombre`, `logo_url`, `link_url`, `nivel` (`principal`, `secundario`), `orden` (int), `activo` (boolean).