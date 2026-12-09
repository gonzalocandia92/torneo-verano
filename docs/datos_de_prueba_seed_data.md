# Datos de Prueba (Seed Data)

Datos ficticios para poblar la aplicación y probar el tema rojo/azul/amarillo, las dos ramas (Masculino y Femenino), las Copas de Oro/Plata, las estadísticas completas, el perfil de equipo y el bloque "Próximos Partidos".

El Seed debe ser **idempotente** (IDs determinísticos, sobrescribe en vez de duplicar) y debe generar también los documentos públicos (`public_snapshots/*`, `public_stats/*`).

---

## 1. Torneo y configuración
* **Torneo:** `Torneo de Verano 2027` (`slug`: `verano-2027`, estado `en_curso`, pts `2 / 1 / 0`).
* `fecha_limite_lista`: un `Timestamp` en el futuro.
* `max_jugadores_plantel`: `20`.
* `tema_visual`: primario `#DC2626` (rojo), secundario `#1D4ED8` (azul), acento `#EAB308` (amarillo); `banner_url`: una URL de imagen de prueba (o vacío).
* **Categorías:**
  1. `Torneo Masculino` — `zonas_y_playoffs`, `copas_playoff`: `{ "oro": "Copa de Oro", "plata": "Copa de Plata" }`. Zonas: `Zona A` y `Zona B`.
  2. `Torneo Femenino` — `zonas_y_playoffs`, `copas_playoff`: `{ "oro": "Copa de Oro", "plata": "Copa de Plata" }`. Zona: `Zona Única`.

---

## 2. Equipos (cada rama tiene sus propios equipos)

### Masculino — Zona A
| Nombre | Corto | Color | Introducción (`descripcion`) |
| :--- | :---: | :---: | :--- |
| Club Regatas | `REG` | `#1D4ED8` | Equipo histórico del club con base juvenil y juego rápido. |
| Hindú Club | `HIN` | `#15803D` | Plantel con experiencia en torneos de verano y defensa intensa. |
| Sarmiento Básquet | `SAR` | `#B91C1C` | Debutantes en esta edición con fuerte juego exterior. |
| Villa San Martín | `VSM` | `#0F172A` | Campeones de la edición anterior, buscan defender el título. |

### Masculino — Zona B (para probar copas con dos zonas)
`Atlético Norte` (`ATN`), `Unión Sur` (`UNS`), `Náutico` (`NAU`), `Estudiantes` (`EST`), con colores y descripciones cortas inventadas.

### Femenino — Zona Única
`Regatas Femenino` (`REF`), `Hindú Femenino` (`HIF`), `Sarmiento Femenino` (`SAF`), `Villa San Martín Femenino` (`VSF`), con descripción corta cada una.

Sumar una **invitación de delegado** por rama (ej. `delegado.regatas@example.com`) para probar el perfil de equipo.

---

## 3. Jugadores de ejemplo (Padrón por DNI)

| DNI | Nombre y Apellido | Equipo | Dorsal | Confederado |
| :--- | :--- | :--- | :---: | :---: |
| `38111222` | Lucas Fernández | Club Regatas | `4` | **Sí (`CONF`)** |
| `39222333` | Martín Gómez | Club Regatas | `7` | **Sí (`CONF`)** |
| `40333444` | Tomás Silva | Club Regatas | `11` | **Sí (`CONF`)** |
| `41444555` | Agustín Pérez | Club Regatas | `15` | **Sí (`CONF`)** (4° conf., para probar el límite) |
| `42555666` | Mateo Ruiz | Club Regatas | `9` | No |
| `37666777` | Franco Díaz | Hindú Club | `5` | **Sí (`CONF`)** |
| `43777888` | Julián López | Hindú Club | `10` | No |
| `44888999` | Nicolás Romero | Sarmiento Básquet | `8` | **Sí (`CONF`)** |
| `45999000` | Santiago Torres | Villa San Martín | `12` | No |
| `46100200` | Camila Rojas | Regatas Femenino | `6` | No |
| `46200300` | Julieta Medina | Hindú Femenino | `10` | No |

Para probar el cupo rápido, agregar jugadores de relleno a un equipo hasta llegar a `max_jugadores_plantel` (o bajar el tope a `3`).

---

## 4. Partidos y estadísticas

### Masculino — Zona A, fecha 1 (finalizados)
* `Club Regatas` **78 – 72** `Hindú Club` — parciales `18-20 | 22-16 | 19-18 | 19-18` (Cancha 1).
  * Lucas Fernández: `22 PTS, 6 REB, 5 AST, 2 ROB, 1 TAP, 26 VAL`.
  * Franco Díaz: `19 PTS, 8 REB, 3 AST, 1 ROB, 2 TAP, 22 VAL`.
  * Julián López: `4 PTS, 2 REB, 0 AST, 0 ROB, 0 TAP, -3 VAL` (valoración negativa para probar el rango).
* `Sarmiento Básquet` **65 – 70** `Villa San Martín` — parciales `15-17 | 18-18 | 16-20 | 16-15` (Cancha 1).

### Próximos partidos
* Fecha 2 (estado `programado`), con `fecha_hora` = **mañana a las 21:00 y 22:30 (hora de Argentina)**, calculada al ejecutar el Seed:
  * `Club Regatas` vs `Sarmiento Básquet` (Cancha 1) · `Hindú Club` vs `Villa San Martín` (Cancha 2).
  * Un partido femenino a las 20:00 en Cancha 1.

### Escenario de triple empate (opcional, para QA y tests)
En la Zona B, dejar a tres equipos con los mismos `PTS` y resultados cruzados distintos entre ellos, de modo que la mini-tabla los ordene; y un segundo escenario circular (A>B>C>A con la misma diferencia) que caiga al desempate general.

### Playoffs
* Una "semis 1" en `oro` y una "semis 1" en `plata` de la categoría masculina (ambas deben convivir con IDs distintos).
