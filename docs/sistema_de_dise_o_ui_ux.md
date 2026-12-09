# Sistema de Diseño y Lineamientos UI/UX

Estética inspirada en plataformas modernas de ligas de básquet, priorizando **velocidad de lectura en el celular** desde la cancha y **personalización visual por torneo**.

---

## 1. Principios Clave
* **Mobile-First:** diseñar primero para pantallas de 360px–430px y expandir limpiamente a desktop.
* **Alto Contraste:** resultados, horarios y badges deben leerse sin esfuerzo bajo luz solar o en gimnasios.
* **Cero fricción pública:** el portal público nunca pide login ni muestra botones de administración.
* **Pocas lecturas:** la interfaz pública consume documentos precalculados y carga los planteles solo al abrir un equipo.

---

## 2. Tema visual dinámico por torneo (Fase 2.2)
El portal lee `torneos.tema_visual` y lo inyecta como variables CSS (`--color-primario`, `--color-secundario`, `--color-acento`) en la raíz del portal.
* **Torneo de Verano (rojo, azul y amarillo):**
  * `--color-primario` `#DC2626` (rojo): encabezado, pestaña activa y botones principales.
  * `--color-secundario` `#1D4ED8` (azul): encabezados de tabla y badges de fase.
  * `--color-acento` `#EAB308` (amarillo): Copa de Oro, líderes y detalles destacados.
* **Contraste automático:** el color del texto sobre cada color de fondo (blanco u oscuro) se calcula según la luminancia, para que cualquier color elegido por el admin siga siendo legible.
* **Equilibrio:** fondo general claro `#F8FAFC`, tarjetas blancas con borde `#E2E8F0`, texto `#0F172A` (principal) y `#64748B` (secundario). El color de marca va en acentos, no en grandes superficies.
* **Banner de portada:** si `tema_visual.banner_url` está cargado, hero compacto con la foto y degradado oscuro suave bajo el título; si la imagen falla, el hero se oculta sin romper la página.
* **Estados de partido:** `EN VIVO` rojo `#DC2626` con punto pulsante · `FINALIZADO` gris `#334155` · `PROGRAMADO` azul `#2563EB` · `SUSPENDIDO` rojo suave `#FEE2E2` con texto `#991B1B` · `W.O.` etiqueta discreta junto al resultado.

---

## 3. Badges
* **`CONF` (confederado):** fondo ámbar `#F59E0B` o violeta `#7C3AED`, texto blanco en negrita, `11px`, `uppercase`, `rounded-full`. Aparece junto al nombre del jugador en Perfil de Equipo, Lista de Buena Fe, Planilla de Partido y Mesa de Control (F4).
* **Copa:** etiqueta con el nombre de la copa (`Copa de Oro` con detalle en acento amarillo) en tarjetas de playoff y en "Próximos Partidos".

---

## 4. Navegación
* **Portal Público (mobile):**
  * **Header fijo:** logo/nombre del torneo, selector de torneo y de categoría (*Masculino* / *Femenino*), y botón **Actualizar** con la hora de la última actualización.
  * **Bloque "Próximos Partidos"** arriba del fixture (partidos programados de las próximas 48 h o de la próxima fecha), con día, hora, cancha, categoría y, en playoffs, copa y fase.
  * **Barra inferior fija:** `Fixture` | `Posiciones` | `Playoffs` | `Líderes` | `Equipos`.
  * **Playoffs:** control segmentado de copas (*Copa de Oro* | *Copa de Plata*) si la categoría tiene más de una.
  * **Líderes:** filtros Puntos · Rebotes · Asistencias · Robos · Tapones · Valoración, y alternador Total | Promedio.
* **Detalle de partido:** al tocar un partido finalizado, marcador, parciales y tabla de estadísticas de ambos equipos.
* **Panel Admin / Delegado:**
  * Acceso discreto por icono de candado/usuario en la esquina superior derecha.
  * Menú lateral (desktop) o hamburguesa (mobile). Admin: *Torneos*, *Equipos y Planteles*, *Fixture y Resultados*, *Tesorería* (F3), *Sanciones* (F3). Delegado: *Mi equipo* (perfil) y *Lista de buena fe*, con el contador **"Jugadores inscriptos: n / máx."**.

---

## 5. Tarjeta de Partido (componente central)
1. **Cabecera:** fecha/hora (`Sáb 14/01 · 21:00`) + cancha + badge de estado (+ copa y fase en playoffs).
2. **Cuerpo:** dos filas (local arriba, visitante abajo) con escudo/color, nombre y puntaje grande en negrita a la derecha (resaltando al ganador).
3. **Pie (opcional):** parciales por cuarto en fuente monoespaciada (`18-15 | 20-19 | 15-18 | 22-20`).
