# Fases 2.1 y 2.2 (versión corregida)

Este paquete reemplaza al plan "Fase 2.1" original y absorbe `docs/prompt_optimizacion_lecturas_y_limpieza.md`. Se divide en dos fases que se pegan **en este orden** en Google AI Studio Apps, validando el checklist de QA entre una y otra.

## Qué incluye (todo va dentro de `docs/` del repo)

* `prompt_maestro_fase_2_1_optimizacion_lecturas_y_limpieza.md` — **Fase 2.1.** Optimización de lecturas y limpieza de esquema, sin funcionalidades nuevas. Reemplaza a `prompt_optimizacion_lecturas_y_limpieza.md` (borrarlo).
* `prompt_maestro_fase_2_2_parametrizacion_estadisticas_y_copas.md` — **Fase 2.2.** Perfil de equipo editable por el delegado, cupo de plantel en la interfaz, estadísticas completas, copas Oro/Plata, "Próximos Partidos", desempate FIBA y tema visual rojo/azul/amarillo.
* `modelo_de_datos_maestro.md`, `reglas_de_negocio_deportivas.md`, `matriz_de_roles_y_permisos.md`, `checklist_de_qa_por_fase.md`, `datos_de_prueba_seed_data.md` y `sistema_de_dise_o_ui_ux.md` — documentación de referencia actualizada. Parten de las versiones que ya están en `docs/` del repo (no de las del zip anterior) y suman lo de las fases 2.1 y 2.2, así que se pueden copiar encima.

## Cómo resuelve lo que pidió el sobrino

* **Delegados cargan nombre, escudo, introducción y lista de hasta 20 jugadores:** pestaña "Mi equipo" y contador "n / 20" en la lista de buena fe (Fase 2.2). El tope se controla solo en la interfaz, por ahora.
* **Cuando el delegado edita, la información se actualiza:** el cambio se guarda en `equipos` y en `public_snapshots/_equipos` en un único batch. El público lo ve al tocar "Actualizar" o, como mucho, a los 5 minutos (vence la caché). No hace falta que el admin republique nada.
* **Estadísticas, fixtures y partidos del día siguiente:** los carga el admin. Las 6 estadísticas están siempre activas.
* **Grupos, copas y triple empate:** zonas libres (la cantidad de equipos es incierta), copas Oro y Plata con cuadros separados y desempate FIBA recursivo.
* **Masculino y femenino:** dos categorías del mismo torneo, con selector en el portal.
* **Colores y foto:** tema por torneo con rojo, azul y amarillo y banner de portada (por URL).

## Cambios respecto del plan original, y por qué

1. **IDs de playoff con copa.** Sin eso, la "semis 1" de Oro y la de Plata tenían el mismo ID y se pisaban. Ahora el ID incluye `copa_id`, y `copas_playoff` pasó de lista de textos a un mapa `{id: nombre}` para poder validarlo en las reglas.
2. **Optimización primero (2.1).** El portal público hoy hace unas 300 a 450 lecturas por visita (el plan Spark da 50.000 por día, o sea unas 100 visitas). Todo lo nuevo de la 2.2 viaja por los documentos precalculados de la 2.1, así que conviene hacerla antes.
3. **Documento de equipos separado** (`public_snapshots/_equipos`) para que el delegado pueda actualizar su propia entrada sin que el admin la pise al guardar un partido.
4. **Estadísticas en un documento por categoría** (`public_stats`): Líderes y el detalle de partido salen de 1 lectura en vez de cientos.
5. **Validadores de reglas.** El plan original no pedía ampliar los `hasOnly` de `firestore.rules`, y sin eso se rechazaba cualquier campo nuevo. Ahora se pide explícitamente, con rangos (la valoración puede ser negativa).
6. **Desempate FIBA recursivo,** que reaplica el procedimiento solo a los que siguen empatados. El código actual hacía lo contrario (diferencia general antes del cruce directo).
7. **Hora de Argentina** para "Próximos Partidos", porque `fecha_hora` se guarda sin zona horaria.
8. **Documentación alineada con el código real** (`planteles_privado`, `invitaciones_delegados`, `system_config`, IDs con doble guion bajo, `equipo_id` y `categoria_id` en estadísticas).

## Dejado afuera a propósito (se puede sumar después)

* Interruptores por torneo: `delegado_edita_perfil`, `control_confederados`, `max_confederados_cancha` y `estadisticas_habilitadas`. Nadie los pidió y cada uno agrega reglas y casos de prueba.
* Validación del cupo de 20 jugadores en `firestore.rules` (haría falta un documento contador validado con `getAfter`).
* Subida de imágenes: escudo y banner son URLs. Firebase Storage requiere el plan Blaze en proyectos nuevos, y guardar imágenes dentro de Firestore rompería el límite de 1 MiB por documento.
* Cuadros con más de 16 equipos por copa (hoy llegan hasta octavos).

## Lecturas estimadas (con un torneo de unos 16 equipos)

Son estimaciones hechas a partir de los límites de las consultas actuales, no mediciones. El prompt de la 2.1 pide medirlas al terminar.

* Visita al portal público: de ~300–450 a **3** lecturas. Pestaña de líderes: +1. Abrir un equipo: + el tamaño de su plantel (~15–20). Detalle de partido: 0 adicionales.
* Abrir el Panel Admin: de varios cientos (con `jugadores`) a **2 + cantidad de torneos**; `jugadores` y los planteles se leen solo al usarlos.
* Guardar un partido con estadísticas: **0 lecturas** y un batch de escrituras (partido + parche del snapshot + estadísticas).

## Antes de publicar

Ocultar el botón "Reiniciar datos de prueba" y repasar la última sección del checklist de QA.
