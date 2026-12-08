# Datos de Prueba (Seed Data)

Usá estos datos ficticios para poblar rápidamente la aplicación tras generar la Fase 1 y probar el portal público, la tabla de posiciones y el badge `CONF`.

---

## 1. Torneo, Categoría y Zona
* **Torneo:** `Torneo de Verano 2027` (`slug`: `verano-2027`, estado: `en_curso`, pts: `2 / 1 / 0`).
* **Categoría:** `Primera Masculino` (`formato`: `zonas_y_playoffs`).
* **Zona:** `Zona Única`.

---

## 2. Equipos (4 equipos para pruebas rápidas)
| Nombre | Corto | Color |
| :--- | :--- | :--- |
| Club Regatas | `REG` | `#1D4ED8` |
| Hindú Club | `HIN` | `#15803D` |
| Sarmiento Básquet | `SAR` | `#B91C1C` |
| Villa San Martín | `VSM` | `#0F172A` |

---

## 3. Jugadores de Ejemplo (Padrón por DNI)
| DNI | Nombre y Apellido | Equipo | Dorsal | Confederado |
| :--- | :--- | :--- | :---: | :---: |
| `38111222` | Lucas Fernández | Club Regatas | `4` | **Sí (`CONF`)** |
| `39222333` | Martín Gómez | Club Regatas | `7` | **Sí (`CONF`)** |
| `40333444` | Tomás Silva | Club Regatas | `11` | **Sí (`CONF`)** |
| `41444555` | Agustín Pérez | Club Regatas | `15` | **Sí (`CONF`)** *(4to conf. para probar límite)* |
| `42555666` | Mateo Ruiz | Club Regatas | `9` | No |
| `37666777` | Franco Díaz | Hindú Club | `5` | **Sí (`CONF`)** |
| `43777888` | Julián López | Hindú Club | `10` | No |
| `44888999` | Nicolás Romero | Sarmiento Básquet | `8` | **Sí (`CONF`)** |
| `45999000` | Santiago Torres | Villa San Martín | `12` | No |

---

## 4. Partidos de Ejemplo (Fecha 1 y Fecha 2)
* **Fecha 1 (Finalizados):**
  * `Club Regatas` **78 - 72** `Hindú Club` — Parciales: `18-20 | 22-16 | 19-18 | 19-18` (Cancha 1)
  * `Sarmiento Básquet` **65 - 70** `Villa San Martín` — Parciales: `15-17 | 18-18 | 16-20 | 16-15` (Cancha 1)
* **Fecha 2 (Programados):**
  * `Club Regatas` vs `Sarmiento Básquet` — Estado: `programado` (Cancha 1)
  * `Hindú Club` vs `Villa San Martín` — Estado: `programado` (Cancha 2)