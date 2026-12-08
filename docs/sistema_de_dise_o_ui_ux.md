# Sistema de Diseño y Lineamientos UI/UX

Estética inspirada en plataformas modernas de ligas de básquet (estilo TorneApp), priorizando **velocidad de lectura en el celular** desde la cancha.

---

## 1. Principios Clave
* **Mobile-First:** Más del 80% de las consultas públicas serán desde teléfonos. Diseñar primero para pantallas de 360px–430px de ancho y expandir limpiamente a desktop.
* **Alto Contraste:** En canchas con mucha luz o pantallas con brillo bajo, los resultados, horarios y badges deben leerse sin esfuerzo.
* **Cero fricción pública:** El portal público nunca pide login ni muestra botones de administración.

---

## 2. Paleta de Colores Sugerida
* **Fondo principal:** `#F8FAFC` (Gris muy claro) o modo oscuro opcional `#0F172A`.
* **Superficie / Tarjetas:** `#FFFFFF` con borde sutil `#E2E8F0`.
* **Color Primario (Acento deportivo):** `#EA580C` (Naranja básquet) o configurable según el torneo.
* **Texto principal:** `#0F172A` | **Texto secundario:** `#64748B`.
* **Estados:**
  * `EN VIVO`: Rojo `#DC2626` con punto pulsante.
  * `FINALIZADO`: Gris oscuro `#334155`.
  * `PROGRAMADO`: Azul `#2563EB`.
  * `SUSPENDIDO`: Rojo suave `#FEE2E2` con texto `#991B1B`.

---

## 3. Badges Obligatorios
* **Badge `CONF` (Confederado):**
  * Fondo ámbar/dorado fuerte (`#F59E0B`) o violeta (`#7C3AED`) con texto blanco en negrita, tamaño compacto (`11px`, `uppercase`, `rounded-full`).
  * Debe aparecer siempre junto al nombre del jugador en: Perfil de Equipo, Lista de Buena Fe, Planilla de Partido y Mesa de Control (Fase 4).
* **Badge `W.O.`:** Etiqueta discreta al lado del resultado cuando el partido se definió por no presentación.

---

## 4. Navegación
* **Portal Público (Mobile):**
  * **Header fijo superior:** Logo/Nombre del torneo + Selector desplegable de Torneo y Categoría.
  * **Barra de navegación inferior fija:** `Fixture` | `Posiciones` | `Equipos` (+ `Playoffs` y `Goleadores` en Fase 2).
* **Panel Admin / Delegado:**
  * Acceso discreto mediante icono de candado/usuario en la esquina superior derecha del header.
  * Menú lateral (desktop) o menú hamburguesa (mobile) con secciones claras: *Torneos*, *Equipos y Planteles*, *Fixture y Resultados*, *Tesorería* (F3), *Sanciones* (F3).

---

## 5. Tarjeta de Partido (Componente Central)
Cada partido en el fixture debe mostrar en una sola tarjeta compacta:
1. Cabecera: Fecha/Hora (`Sáb 14/01 · 21:00`) + Cancha (`Cancha 1`) + Badge de estado.
2. Cuerpo: Dos filas (Local arriba, Visitante abajo) con escudo/color, nombre del equipo y puntaje grande en negrita a la derecha (resaltando al ganador).
3. Pie (opcional): Parciales por cuarto en fuente monoespaciada pequeña (`18-15 | 20-19 | 15-18 | 22-20`).