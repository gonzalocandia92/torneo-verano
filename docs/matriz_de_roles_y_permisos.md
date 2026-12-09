# Matriz de Roles y Permisos

El acceso se divide en cuatro niveles. El **Portal Público** no requiere autenticación; los demás roles inician sesión con Google y se validan contra `perfiles_usuario` en `firestore.rules`.

| Funcionalidad / Módulo | Público (sin login) | Delegado (F2) | Planillero (F4) | Admin (F1) |
| :--- | :---: | :---: | :---: | :---: |
| Ver fixture, próximos partidos, posiciones y playoffs (incluidas las copas) | ✅ | ✅ | ✅ | ✅ |
| Ver perfiles de equipo (escudo, introducción, plantel, badge `CONF`) | ✅ | ✅ | ✅ | ✅ |
| Ver detalle de partido, estadísticas completas y líderes | ✅ | ✅ | ✅ | ✅ |
| Ver Planilla de Partido (con DNI y `CONF`) | ❌* | ✅ (solo su equipo / partidos) | ✅ | ✅ |
| Editar **perfil de su propio equipo** (nombre, nombre corto, escudo, introducción) | ❌ | ✅ (siempre) | ❌ | ✅ (cualquier equipo) |
| Editar color del equipo | ❌ | ❌ | ❌ | ✅ |
| Editar **plantel de su propio equipo** (antes de la fecha límite; cupo controlado en la interfaz) | ❌ | ✅ | ❌ | ✅ |
| Superar el cupo de jugadores (con confirmación) | ❌ | ❌ | ❌ | ✅ |
| Editar planteles pasada la fecha límite | ❌ | ❌ | ❌ | ✅ |
| Crear/editar torneos, tema visual, cupo, categorías, copas, zonas y fixture | ❌ | ❌ | ❌ | ✅ |
| Cargar resultados post-partido y estadísticas completas | ❌ | ❌ | ❌ | ✅ |
| Reconstruir datos públicos / Reiniciar datos de prueba (solo desarrollo) | ❌ | ❌ | ❌ | ✅ |
| Operar Mesa de Control Digital en vivo (F4) | ❌ | ❌ | ✅ | ✅ |
| Gestionar Tesorería, Sanciones y Sponsors (F3) | ❌ | ❌ | ❌ | ✅ |

*\*Privacidad del DNI:* el Portal Público **nunca** lee `jugadores` ni `planteles_privado`, y no expone DNI ni teléfono. Las vistas públicas consumen los documentos precalculados (`public_snapshots/*`, `public_stats/*`) y los planteles públicos (`planteles_jugadores`, solo nombre, dorsal y `CONF`). El DNI solo lo ven Admin, el Delegado en su propio plantel y el Planillero en la Planilla de Partido.

**Escritura sobre los documentos públicos:** solo el Admin escribe `public_snapshots` y `public_stats`, con una única excepción desde la Fase 2.2: un delegado activo puede modificar, en `public_snapshots/_equipos`, **únicamente la entrada de su propio equipo** y solo `nombre`, `nombre_corto`, `escudo_url` y `descripcion`, con valores idénticos a los que guarda en `equipos/{id}` en el mismo batch.
