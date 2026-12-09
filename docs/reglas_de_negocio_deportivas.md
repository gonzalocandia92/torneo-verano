# Reglas de Negocio (Básquet)

Este documento define las reglas deportivas y administrativas que debe respetar la aplicación en todas sus fases.

---

## 1. Sistema de Puntuación y Tabla de Posiciones
* La tabla de posiciones **nunca se edita a mano**: se calcula dinámicamente a partir de los partidos de **fase regular** de la zona con estado `finalizado`, `wo_local` o `wo_visitante`. Los partidos de playoffs **nunca** entran en la tabla.
* **Puntos por defecto (FIBA):**
  * Victoria: **2 puntos** (`torneos.pts_victoria`).
  * Derrota jugada: **1 punto** (`torneos.pts_derrota`).
  * Derrota por No Presentación (W.O.): **0 puntos** (`torneos.pts_wo`).
* **Marcador estándar en W.O.:**
  * `wo_local` (gana el local por ausencia del visitante): se sugiere cargar `20 - 0`.
  * `wo_visitante` (gana el visitante por ausencia del local): se sugiere cargar `0 - 20`.
* **No existen empates en básquet:** al guardar un partido como `finalizado`, validar que `puntos_local !== puntos_visitante`.

### Criterio de desempate (FIBA, con triple empate y recursivo) — Fase 2.2
Cuando 2 o más equipos de una zona igualan en puntos de tabla (`PTS`):
1. Los equipos con igual `PTS` forman un **grupo empatado**.
2. Se arma una **mini-tabla** solo con los partidos de fase regular jugados **entre los equipos del grupo** (incluidos los W.O.), y se ordena por: `PTS` de la mini-tabla → `DIF` (diferencia de puntos) de la mini-tabla → `PF` (puntos a favor) de la mini-tabla.
3. Si ese criterio separa el grupo en subgrupos más chicos, los equipos que **siguen exactamente empatados** dentro de un subgrupo se desempatan **repitiendo el paso 2 solo entre ellos** (mini-tabla nueva con los partidos entre esos equipos).
4. Si el grupo no se puede dividir más (la mini-tabla no lo separa o los equipos no se enfrentaron): `DIF` general → `PF` general → orden alfabético (solo para que el resultado sea determinístico).
* Antes de implementarlo, confirmar con el reglamento del torneo si el desempate por diferencia es el que usan (algunos torneos usan cociente de puntos).

---

## 2. Identidad de Jugadores, DNI y Cupo de Plantel
* El **DNI** es el identificador único de una persona en todo el sistema (solo números, sin puntos ni guiones). Internamente se usa un ID opaco derivado del DNI; el DNI nunca se expone en el portal público.
* Un jugador puede jugar en **múltiples torneos** y en **múltiples categorías** del mismo torneo, pero **nunca en dos equipos distintos de la misma categoría**.
* **Cupo máximo por plantel (Fase 2.2):** si `torneos.max_jugadores_plantel > 0` (ej. `20`), la **interfaz** impide que el delegado agregue más jugadores que ese límite. El admin puede superarlo con confirmación explícita. **El cupo no se valida en `firestore.rules`** (limitación conocida y aceptada por ahora; si hiciera falta, se resuelve con un documento contador validado con `getAfter()`).

---

## 3. Regla de Jugadores "Confederados"
* Un jugador se declara `es_confederado` en su inscripción a un torneo (`planteles_jugadores`), preservando el historial edición por edición.
* **Límite reglamentario:** máximo **3** confederados simultáneamente en cancha por equipo (valor fijo; no es configurable).
  * **Fases 1 a 3:** control manual en cancha, asistido por el badge `CONF` y el contador de la Planilla de Partido.
  * **Fase 4:** bloqueo automático en la Mesa de Control Digital.

---

## 4. Lista de Buena Fe, Perfil de Equipo y Fecha Límite
* Mientras la fecha actual sea menor a `torneos.fecha_limite_lista`, los delegados pueden modificar su plantel (respetando el cupo en la interfaz).
* Superada la fecha límite, el plantel queda **bloqueado para delegados**; solo un `admin` puede hacer excepciones.
* **Perfil de equipo (Fase 2.2):** el delegado puede editar **siempre** el nombre, nombre corto, escudo (URL) e introducción (máx. 300 caracteres) de **su** equipo; no el color. El cambio se publica en el momento (el público lo ve al actualizar o al vencer la caché de 5 minutos). El admin puede corregir cualquier perfil.

---

## 5. Playoffs por Copas (Fase 2.2)
* Cada categoría define de 0 a 4 copas eliminatorias en `categorias.copas_playoff` (ej. `oro` = "Copa de Oro", `plata` = "Copa de Plata").
* Clasificación sugerida del torneo de verano: los **2 mejores de cada zona** a la Copa de Oro y los **puestos 3° y 4° de cada zona** a la Copa de Plata. Los cruces se cargan a mano (la app solo sugiere).
* Cada partido eliminatorio pertenece a una copa (`copa_id`) y se muestra en su propio cuadro. Cada copa tiene sus propios octavos, cuartos, semis, final y 3er puesto; `UNIQUE(categoria, copa, fase, orden_llave)`.
* Los cuadros admiten hasta octavos (16 equipos por copa).

---

## 6. Estadísticas (Fase 2.2)
* Se cargan después de cada partido, a mano, por el admin: puntos, rebotes, asistencias, robos, tapones y **valoración**. La valoración se carga manualmente (la app no registra tiros errados, pérdidas ni faltas para calcularla) y puede ser negativa.
* **Líderes:** promedio = total ÷ partidos jugados (partidos `finalizado` donde el jugador tiene línea de estadísticas). Solo cuentan partidos `finalizado`.

---

## 7. Próximos Partidos (Fase 2.2)
* Se muestran los partidos `programado` de las próximas 48 horas o, si no hay, los de la próxima fecha con partidos programados.
* `fecha_hora` se interpreta siempre como **hora de Argentina**, independientemente de la zona horaria del dispositivo.

---

## 8. Sanciones y Disciplina (Fase 3 y 4)
* Un jugador con una sanción activa (`sanciones.activa = true`) aparece tachado como `SUSPENDIDO` en la Planilla de Partido.
* En la Fase 4, el sistema impide tildar como "presente" a un jugador suspendido y lo bloquea en la Mesa de Control Digital.
