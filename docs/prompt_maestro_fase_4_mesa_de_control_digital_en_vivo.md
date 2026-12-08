# Prompt Maestro — Fase 4: Mesa de Control Digital en Tiempo Real

> **Uso:** Pegar este prompt en **Google AI Studio Apps** sobre el proyecto ya funcional de las Fases 1, 2 y 3.

---

## Prompt para copiar y pegar

Sobre la aplicación actual de torneos de básquet (Fases 1, 2 y 3), vamos a implementar la **Fase 4**: la **Mesa de Control Digital** para llevar la planilla de cada partido en tiempo real desde una tablet o celular en la cancha, con seguimiento en vivo en el Portal Público.

### 1. Extensión del Modelo de Datos
* En **`perfiles_usuario`**, agregar el rol `planillero` al enum `rol` (`admin`, `delegado`, `planillero`).
* En **`partidos`**, agregar al enum `estado` el valor `en_vivo`, y sumar los campos: `cuarto_actual` (int, default `1`), `faltas_equipo_local` (int, default `0`), `faltas_equipo_visitante` (int, default `0`), `tiempos_muertos_local` (int, default `0`), `tiempos_muertos_visitante` (int, default `0`).
* Crear la tabla **`eventos_partido`** (log inmutable jugada a jugada): `id`, `partido_id` (FK), `cuarto` (int), `inscripcion_equipo_id` (FK), `jugador_id` (FK, nullable), `tipo_evento` (`punto_1`, `punto_2`, `punto_3`, `falta_personal`, `falta_tecnica`, `falta_antideportiva`, `tiempo_muerto`, `ingreso_cancha`, `salida_cancha`), `valor` (int, ej. `1`, `2`, `3` o `0`), `timestamp_local` (timestamp), `anulado` (boolean, default `false`).

### 2. Interfaz de Mesa de Control Digital (Tablet / Mobile-First)
Accesible para usuarios con rol `admin` o `planillero`:

* **Paso 1 — Previa del Partido:**
  * Seleccionar jugadores presentes de ambos planteles (bloqueando automáticamente a los que tengan sanción activa de Fase 3).
  * Seleccionar el **quinteto inicial** (5 jugadores en cancha por equipo).
  * **Validación automática de Confederados:** Impedir iniciar el partido (o hacer un cambio) si un equipo intenta tener **más de 3 jugadores con `es_confederado = true` simultáneamente en cancha**, mostrando una alerta clara.
* **Paso 2 — Tablero en Vivo (Operación táctil rápida):**
  * Marcador grande arriba con cuarto actual (1C, 2C, 3C, 4C, SUP), indicador visual de **Bonus** (penalización cuando un equipo llega a 5 faltas en el cuarto) y tiempos muertos.
  * Lista de los 5 jugadores en cancha por equipo (con badge `CONF` y contador de faltas personales `0/5`). Al tocar un jugador, mostrar botones grandes de acción rápida: **`+1`**, **`+2`**, **`+3`**, **`Falta`**, **`F. Técnica`**, **`Sustituir`**.
  * Al llegar a 5 faltas personales (o 2 técnicas/antideportivas), alertar que el jugador está **expulsado** y solicitar sustitución.
  * **Botón "Deshacer última acción":** Marca el último registro de `eventos_partido` como `anulado = true` y recalcula inmediatamente el marcador y las faltas.
* **Paso 3 — Tolerancia a Mala Conexión (Offline-First):**
  * Guardar cada evento inmediatamente en `localStorage` / `IndexedDB` del dispositivo y sincronizar en segundo plano con la base de datos.
  * Mostrar un indicador de estado de conexión (`En línea` / `Sin conexión - X eventos pendientes`) y reintentar automáticamente al recuperar señal para no perder nunca un partido en la cancha.
* **Paso 4 — Cierre de Partido:**
  * Botón **"Finalizar Partido"** con confirmación: cambia el estado a `finalizado`, consolida `puntos_local`, `puntos_visitante`, `parciales_json` y actualiza `estadisticas_partido` (goleadores) para que la tabla de posiciones y rankings se actualicen solos.

### 3. Centro de Partido en Vivo (Portal Público)
* En el Fixture público, destacar los partidos con estado `en_vivo` con un badge pulsante **"EN VIVO"**.
* Al entrar a un partido en vivo o finalizado con planilla digital, mostrar el **Box Score**: marcador por cuartos, faltas por jugador, puntos, triples convertidos y línea de tiempo (play-by-play) de las últimas jugadas, con actualización automática periódica.