# Prompt Maestro — Fase 1: MVP Multi-Torneo de Básquet

> **Uso:** Pegar este prompt en **Google AI Studio Apps** para generar la versión inicial (MVP) desde cero, utilizando las herramientas nativas de base de datos y autenticación de la plataforma.

---

## Prompt para copiar y pegar

Quiero construir una aplicación web **mobile-first** para organizar y mostrar torneos de básquet, con soporte **multi-torneo** desde el inicio (para poder gestionar varias ediciones a futuro sin perder el historial de equipos ni jugadores).

Utilizá las herramientas nativas de base de datos y autenticación (login) disponibles en esta plataforma.

### 1. Modelo de Datos
Creá las siguientes entidades y relaciones:

* **`torneos`**: `id`, `nombre`, `slug` (único), `fecha_inicio`, `fecha_fin`, `estado` (`borrador`, `inscripcion`, `en_curso`, `finalizado`), `pts_victoria` (default `2`), `pts_derrota` (default `1`), `pts_wo` (default `0`), `logo_url` (opcional).
* **`categorias`**: `id`, `torneo_id` (FK), `nombre` (ej. "Primera Masculino", "Femenino"), `formato` (`todos_contra_todos`, `zonas_y_playoffs`).
* **`zonas`**: `id`, `categoria_id` (FK), `nombre` (ej. "Zona A", "Única").
* **`equipos`** (padrón global): `id`, `nombre`, `nombre_corto` (máx. 10 caracteres), `escudo_url` (opcional), `color_primario` (hex).
* **`jugadores`** (padrón global): `id`, `dni` (texto, solo números, **ÚNICO**), `nombre`, `apellido`, `fecha_nacimiento`, `telefono` (opcional).
* **`inscripciones_equipos`**: `id`, `categoria_id` (FK), `zona_id` (FK, nullable), `equipo_id` (FK), `estado` (`pendiente`, `aprobado`, `baja`). Restricción: `UNIQUE (categoria_id, equipo_id)`.
* **`planteles_jugadores`** (Lista de Buena Fe por torneo): `id`, `inscripcion_equipo_id` (FK), `categoria_id` (FK), `jugador_id` (FK), `dorsal` (int 0-99), `es_confederado` (boolean, default `false`), `habilitado` (boolean, default `true`). Restricción: `UNIQUE (categoria_id, jugador_id)`.
* **`partidos`**: `id`, `categoria_id` (FK), `zona_id` (FK, nullable), `fase` (`regular`, `octavos`, `cuartos`, `semis`, `final`, `tercer_puesto`), `numero_fecha` (int), `local_id` (FK a `inscripciones_equipos`), `visitante_id` (FK a `inscripciones_equipos`), `fecha_hora` (timestamp), `cancha` (texto), `estado` (`programado`, `finalizado`, `postergado`, `wo_local`, `wo_visitante`), `puntos_local` (int, nullable), `puntos_visitante` (int, nullable), `parciales_json` (JSON opcional con cuartos, ej. `{"local":[18,20,15,22],"visitante":[15,19,18,20]}`).
* **`perfiles_usuario`**: `id` (mismo ID del sistema de Auth), `email` (único), `nombre`, `rol` (`admin`, `delegado`), `equipo_id` (FK nullable), `activo` (boolean).

### 2. Reglas de Autenticación y Permisos
* **Portal Público:** 100% abierto y accesible sin iniciar sesión.
* **Panel de Administración:** Solo accesible para usuarios autenticados con `rol = 'admin'`. Incluir una pantalla de login limpia y un mecanismo inicial para designar al primer usuario registrado como `admin`.

### 3. Funcionalidades del Portal Público (Mobile-First)
* **Selector superior de Torneo y Categoría:** Por defecto muestra el torneo más reciente con estado `en_curso`. Permite consultar torneos `finalizado` como historial.
* **Fixture y Resultados:** Filtrable por número de fecha o por equipo. Cada tarjeta de partido muestra: fecha/hora, cancha, escudos/nombres, estado, marcador final y parciales por cuarto (si fueron cargados).
* **Tabla de Posiciones (Cálculo dinámico):** No guardar puntos a mano. Calcular automáticamente a partir de todos los partidos de la zona con estado `finalizado`, `wo_local` o `wo_visitante`, usando los puntos configurados en `torneos`. Mostrar: Posición, Equipo, PJ, PG, PP, PF (puntos a favor), PC (puntos en contra), DIF (diferencia) y PTS. Ordenar por PTS descendente, luego DIF descendente, luego PF descendente.
* **Perfil de Equipo y Plantel:** Al tocar un equipo en la tabla o el fixture, mostrar sus próximos partidos, resultados y la Lista de Buena Fe (dorsal, nombre, apellido y un **badge visual destacado `CONF`** en los jugadores donde `es_confederado = true`).

### 4. Funcionalidades del Panel de Administración
* **Gestión de Torneos, Categorías y Zonas:** CRUD completo.
* **Gestión de Equipos y Jugadores:** Alta/edición global y asignación a un torneo/categoría. Al agregar un jugador a un plantel, buscar primero por **DNI** para reutilizar el jugador si ya existe en el padrón global; si no existe, crearlo en el momento. Permitir marcar el checkbox **"Es Confederado"** y asignar su dorsal.
* **Carga Manual de Fixture:** Crear partidos seleccionando categoría, zona, fecha, local, visitante, día/hora y cancha.
* **Carga de Resultado Post-Partido:** Formulario simple para editar un partido, cambiar su estado a `finalizado` (o W.O.), ingresar `puntos_local`, `puntos_visitante` y, de forma opcional, los parciales por cuarto. Al guardar, la tabla de posiciones pública debe reflejar los cambios automáticamente.

### 5. Diseño y Experiencia de Usuario
* Estética deportiva moderna (inspirada en apps de ligas de básquet), alto contraste, fácil de leer desde el celular en la cancha.
* Navegación inferior fija en mobile (Fixture, Posiciones, Equipos) y barra superior en desktop.