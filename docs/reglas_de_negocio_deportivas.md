# Reglas de Negocio (Básquet)

Este documento define las reglas deportivas y administrativas que debe respetar la aplicación en todas sus fases.

---

## 1. Sistema de Puntuación y Tabla de Posiciones
* La tabla de posiciones **nunca se edita a mano**: se calcula dinámicamente a partir de todos los partidos de la `zona_id` con estado `finalizado`, `wo_local` o `wo_visitante`.
* **Puntos por defecto (FIBA):**
  * Victoria: **2 puntos** (`torneos.pts_victoria`).
  * Derrota jugada: **1 punto** (`torneos.pts_derrota`).
  * Derrota por No Presentación (W.O.): **0 puntos** (`torneos.pts_wo`).
* **Marcador estándar en W.O.:**
  * Si el estado es `wo_local` (gana el local por ausencia del visitante): se sugiere cargar `20 - 0` (2 pts al local, 0 pts al visitante).
  * Si el estado es `wo_visitante` (gana el visitante por ausencia del local): se sugiere cargar `0 - 20` (2 pts al visitante, 0 pts al local).
* **No existen empates en básquet:** Al guardar un partido como `finalizado`, validar que `puntos_local !== puntos_visitante`.

### Criterios de Desempate (Orden de prioridad)
1. **Puntos en tabla (`PTS`)** descendente.
2. **Diferencia de puntos (`DIF = PF - PC`)** descendente.
3. **Puntos a favor (`PF`)** descendente.
4. *(Opcional / Mejora futura)* Resultado directo entre los equipos empatados (Head-to-Head).

---

## 2. Identidad de Jugadores y Regla de DNI
* El **DNI** es el identificador único de una persona en todo el sistema (se guarda normalizado: solo números, sin puntos ni guiones).
* Un jugador puede jugar en **múltiples torneos** y en **múltiples categorías** del mismo torneo (ej. Primera y +35), pero **nunca en dos equipos distintos de la misma categoría**.
* Si un delegado intenta inscribir un DNI que ya figura en otro equipo de la misma categoría, el sistema debe rechazar la operación e informar el conflicto.

---

## 3. Regla de Jugadores "Confederados"
* Un jugador puede declararse como **Confederado** (`es_confederado = true`) en su inscripción a un torneo específico (`planteles_jugadores`), no de forma permanente en su perfil global.
* **Límite reglamentario:** No puede haber **más de 3 jugadores confederados simultáneamente en cancha** por equipo.
* **Cómo se aplica por fase:**
  * **Fases 1 a 3:** El control en cancha es manual por árbitros/mesa. La app facilita el control mostrando un badge destacado `CONF` junto al jugador en el perfil público y en la **Planilla de Partido**, además del contador total de confederados del plantel.
  * **Fase 4 (Mesa de Control Digital):** La app bloquea automáticamente el inicio del partido o una sustitución si el quinteto en cancha queda con 4 o 5 jugadores `es_confederado = true`.

---

## 4. Lista de Buena Fe y Fecha Límite (Fase 2)
* Mientras la fecha actual sea menor a `torneos.fecha_limite_lista`, los delegados pueden agregar o quitar jugadores de su plantel.
* Superada la fecha límite, el plantel queda **bloqueado para delegados**; únicamente un `admin` puede hacer excepciones.

---

## 5. Sanciones y Disciplina (Fase 3 y 4)
* Un jugador con una sanción activa (`sanciones.activa = true`) aparece tachado y etiquetado como `SUSPENDIDO` en la Planilla de Partido.
* En la Fase 4, el sistema impide tildar como "presente" a un jugador suspendido en la previa del partido.