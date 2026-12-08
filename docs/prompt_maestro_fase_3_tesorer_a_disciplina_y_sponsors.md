# Prompt Maestro — Fase 3: Tesorería, Tribunal de Disciplina y Sponsors

> **Uso:** Pegar este prompt en **Google AI Studio Apps** sobre el proyecto ya funcional de las Fases 1 y 2.

---

## Prompt para copiar y pegar

Sobre la aplicación actual de torneos de básquet (Fases 1 y 2), vamos a implementar la **Fase 3** para profesionalizar la gestión administrativa, económica y comercial de cada torneo.

Mantené intactas todas las funcionalidades existentes y agregá los siguientes módulos:

### 1. Extensión del Modelo de Datos
* **`movimientos_tesoreria`**: `id`, `torneo_id` (FK), `tipo` (`ingreso`, `egreso`), `categoria_movimiento` (`inscripcion_equipo`, `arbitraje`, `mesa_control`, `alquiler_cancha`, `indumentaria`, `sponsor`, `otros`), `inscripcion_equipo_id` (FK, nullable — solo para pagos de equipos), `monto` (decimal), `fecha` (date), `metodo_pago` (`efectivo`, `transferencia`, `otro`), `descripcion` (texto), `creado_por` (FK a `perfiles_usuario`).
* En **`inscripciones_equipos`**, agregar `monto_inscripcion_pactado` (decimal, default `0`) para calcular saldos pendientes por equipo.
* **`sanciones`**: `id`, `torneo_id` (FK), `jugador_id` (FK), `inscripcion_equipo_id` (FK), `fechas_suspension` (int), `fechas_cumplidas` (int, default `0`), `motivo` (texto), `activa` (boolean, default `true`), `fecha_creacion` (timestamp).
* **`sponsors`**: `id`, `torneo_id` (FK), `nombre`, `logo_url`, `link_url` (opcional), `nivel` (`principal`, `secundario`), `orden` (int), `activo` (boolean, default `true`).

### 2. Módulo de Tesorería (Solo Admin)
* **Dashboard Económico por Torneo:** Tarjetas de resumen con Total Ingresos, Total Egresos, Saldo Neto (ganancia/pérdida) y Total Pendiente de Cobro a equipos.
* **Estado de Cuenta por Equipo:** Tabla con todos los equipos inscriptos mostrando: monto pactado, total pagado, saldo pendiente y estado (`Al día`, `Parcial`, `Impago`). Botón rápido **"Registrar Pago"** que crea un movimiento de ingreso vinculado al equipo.
* **Registro de Gastos e Ingresos Generales:** Formulario para cargar gastos de árbitros, mesa, alquiler de cancha o ingresos por sponsors, con historial filtrable por tipo y categoría.

### 3. Tribunal de Disciplina / Sanciones (Admin + Impacto en Planilla)
* **Gestión de Sanciones (Admin):** Formulario para sancionar a un jugador (buscando por equipo o DNI), indicando cantidad de fechas de suspensión y motivo. Botón rápido **"+1 Fecha cumplida"** que desactiva automáticamente la sanción cuando `fechas_cumplidas >= fechas_suspension`.
* **Bloqueo Automático en Planilla de Partido:**
  * Si un jugador tiene una sanción `activa = true`, marcarlo visualmente como **`SUSPENDIDO (X fechas rest.)`** en la Planilla de Partido (Fase 2) y en el perfil del equipo, dejándolo tachado/deshabilitado para que la mesa de control sepa que no puede jugar.

### 4. Espacio para Sponsors (Admin + Portal Público)
* **Gestión de Sponsors (Admin):** CRUD de sponsors por torneo (nombre, logo, enlace opcional, nivel y orden).
* **Visualización Pública:** Mostrar un carrusel o franja discreta de sponsors en la parte superior o footer del Portal Público, filtrados automáticamente por el torneo seleccionado.