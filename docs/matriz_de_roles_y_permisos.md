# Matriz de Roles y Permisos

El acceso a la aplicación se divide en cuatro niveles. El **Portal Público** no requiere autenticación; los demás roles utilizan el sistema de login nativo de Google AI Studio Apps vinculado a `perfiles_usuario`.

| Funcionalidad / Módulo | Público (Sin Login) | Delegado (F2) | Planillero (F4) | Admin (F1) |
| :--- | :---: | :---: | :---: | :---: |
| Ver fixture, resultados, posiciones y playoffs | ✅ | ✅ | ✅ | ✅ |
| Ver planteles públicos y badge `CONF` | ✅ | ✅ | ✅ | ✅ |
| Ver Box Score en vivo y goleadores | ✅ | ✅ | ✅ | ✅ |
| Ver Planilla de Partido (con DNI y `CONF`) | ❌* | ✅ (solo su equipo / partidos) | ✅ | ✅ |
| Editar plantel de **su propio equipo** (antes de fecha límite) | ❌ | ✅ | ❌ | ✅ |
| Editar planteles pasada la fecha límite | ❌ | ❌ | ❌ | ✅ |
| Crear/editar torneos, categorías, zonas y fixture | ❌ | ❌ | ❌ | ✅ |
| Cargar resultados post-partido y goleadores | ❌ | ❌ | ❌ | ✅ |
| Operar Mesa de Control Digital en vivo (F4) | ❌ | ❌ | ✅ | ✅ |
| Gestionar Tesorería (pagos y gastos) (F3) | ❌ | ❌ | ❌ | ✅ |
| Gestionar Tribunal de Disciplina / Sanciones (F3) | ❌ | ❌ | ❌ | ✅ |
| Gestionar Sponsors y usuarios | ❌ | ❌ | ❌ | ✅ |

*\*Nota de privacidad:* En el Portal Público se muestra el nombre, apellido, dorsal y badge `CONF` de cada jugador, pero **no se expone públicamente el número de DNI ni el teléfono**. El DNI solo es visible para `Admin`, `Delegado` (en su plantel) y `Planillero` (en la Planilla de Partido).