# Prompt Maestro — Fase 2: Autogestión de Delegados, Planilla de Partido y Playoffs

> **Uso:** Pegar este prompt en **Google AI Studio Apps** sobre el proyecto ya funcional de la Fase 1.

---

## Prompt para copiar y pegar

Sobre la aplicación actual de torneos de básquet (Fase 1), vamos a implementar la **Fase 2** enfocada en reducir la carga manual del administrador, facilitar el control de confederados en cancha y sumar Playoffs y goleadores.

Mantené intactas todas las funcionalidades existentes de la Fase 1 y agregá lo siguiente:

### 1. Extensión del Modelo de Datos
* En la tabla **`torneos`**, agregar el campo `fecha_limite_lista` (timestamp, nullable) para definir hasta cuándo los delegados pueden modificar sus planteles.
* En la tabla **`partidos`**, agregar el campo `orden_llave` (int, nullable) para posicionar los cruces en el cuadro de Playoffs.
* Crear la tabla **`estadisticas_partido`**: `id`, `partido_id` (FK), `jugador_id` (FK), `inscripcion_equipo_id` (FK), `puntos` (int).

### 2. Portal de Autogestión para Delegados
* **Asignación desde Admin:** El administrador puede crear o vincular usuarios con `rol = 'delegado'` asignándoles un `equipo_id` específico.
* **Vista de Delegado:** Cuando un delegado inicia sesión, accede únicamente a un panel con los torneos activos donde su equipo está inscripto.
* **Gestión de Plantel (Lista de Buena Fe):**
  * El delegado puede agregar jugadores buscando por **DNI** (reutilizando el padrón global o creando el jugador si no existe), editar dorsales y declarar si el jugador `es_confederado`.
  * **Validación obligatoria:** Si el DNI ya está inscripto en *otro equipo de la misma categoría*, bloquear la carga y mostrar un mensaje claro indicando en qué equipo ya figura.
  * **Bloqueo por fecha límite:** Si la fecha/hora actual supera `torneos.fecha_limite_lista`, el plantel pasa a modo solo lectura para el delegado (solo el `admin` puede seguir editándolo).

### 3. Vista "Planilla de Partido" (Control de Confederados en Cancha)
* Agregar un botón **"Ver Planilla"** en cada partido (disponible para Admin, Delegados y opcionalmente como vista optimizada para imprimir o ver en celular/tablet).
* La planilla debe mostrar:
  * Encabezado con datos del torneo, categoría, fecha, hora y cancha.
  * Dos columnas (Equipo Local y Equipo Visitante) listando únicamente los jugadores con `habilitado = true`, ordenados por dorsal.
  * Por cada jugador mostrar: Dorsal, Apellido y Nombre, DNI y un **badge `CONF` de alto contraste** si `es_confederado = true`.
  * Un resumen visible en cada equipo: **"Confederados en plantel: X"** y un recordatorio visual: *"Máximo 3 confederados en cancha simultáneamente"*.
  * Botón para **Imprimir / Guardar como PDF** con estilos `@media print` limpios.

### 4. Llaves de Playoffs (Eliminación Directa)
* En el Panel Admin, permitir crear partidos con fase `octavos`, `cuartos`, `semis`, `tercer_puesto` y `final`, asignando su `orden_llave`.
* En el Portal Público, agregar una pestaña **"Playoffs"** (visible cuando la categoría tenga partidos eliminatorios cargados) que renderice el cuadro de llaves de forma visual y responsive (scroll horizontal limpio en mobile).

### 5. Carga Opcional de Goleadores y Ranking Público
* En el formulario de carga de resultado post-partido (Panel Admin), agregar una sección desplegable opcional **"Cargar Goleadores"** donde se listan los jugadores de ambos planteles para ingresar los puntos anotados por cada uno (validando con un aviso suave si la suma coincide con el marcador del equipo).
* En el Portal Público, agregar una pestaña **"Goleadores"** que muestre el Top 20 de anotadores de la categoría (ordenado por puntos totales y promedio por partido jugado).