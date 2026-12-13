# Checklist de QA (Pruebas Manuales por Fase)

Validar todos los puntos de la fase actual antes de pasar al prompt de la siguiente fase.

---

## Fase 1 — MVP Multi-Torneo
- [ ] **Multi-torneo:** Crear 2 torneos distintos y comprobar que el selector público cambia correctamente fixture y tabla.
- [ ] **Padrón global por DNI:** Cargar un jugador en el Torneo A y luego buscarlo por DNI en el Torneo B; debe reutilizar el mismo registro sin duplicarlo.
- [ ] **Confederado por torneo:** Marcar a un jugador como `CONF` en el Torneo A y como NO confederado en el Torneo B; verificar que cada torneo conserve su estado.
- [ ] **Cálculo de tabla:** Cargar un partido finalizado (`75 - 68`) y verificar que la tabla sume 2 pts al ganador, 1 pt al perdedor y actualice PF, PC y DIF.
- [ ] **Recálculo al corregir:** Editar ese mismo partido e invertir el resultado (`68 - 75`); la tabla debe actualizarse automáticamente sin duplicar partidos jugados.
- [ ] **Validación de empate:** Intentar guardar un partido finalizado `70 - 70`; el sistema debe impedirlo.
- [ ] **Seguridad:** Abrir la app en ventana de incógnito (sin login) y verificar que el Portal Público funcione completo y que no se pueda acceder al Panel Admin.
- [ ] **Privacidad del DNI:** En incógnito, revisar la pestaña Red del navegador y confirmar que ninguna respuesta incluye DNI ni teléfonos.

---

## Fase 2 — Delegados, Planilla y Playoffs
- [ ] **Aislamiento de delegado:** Iniciar sesión como delegado del Equipo A y verificar que no puede editar el plantel del Equipo B.
- [ ] **DNI duplicado en categoría:** Intentar cargar un DNI que ya juega en otro equipo de la misma categoría; debe mostrar error y bloquear el guardado.
- [ ] **Fecha límite:** Configurar `fecha_limite_lista` en el pasado y verificar que el delegado ve su plantel en modo solo lectura, mientras el admin sí puede editarlo.
- [ ] **Planilla de Partido:** Abrir la planilla de un partido, verificar que muestra dorsales, DNI, badge `CONF`, contador de confederados y que la vista de impresión/PDF sale prolija.
- [ ] **Playoffs y Goleadores:** Cargar un cruce de semifinales y goleadores de un partido; verificar que aparecen en las pestañas públicas.

---

## Fase 2.1 — Optimización de lecturas y limpieza
- [ ] **Lecturas del portal público:** Con la pestaña Red / el visor de uso de Firebase, abrir el portal en incógnito: debe leer solo `_index`, el torneo activo y `_equipos` (3 lecturas). No debe leer `planteles_jugadores` ni `partidos` como colecciones.
- [ ] **Planteles bajo demanda:** Abrir un equipo; recién ahí se lee su plantel (`where inscripcion_equipo_id`). Volver a abrirlo en la misma sesión no genera lecturas nuevas.
- [ ] **Líderes/Goleadores en 1 lectura:** Abrir la pestaña de goleadores: 1 lectura (`public_stats/{categoriaId}`), y mismos resultados que antes de la fase.
- [ ] **Caché y botón Actualizar:** Recargar la página dentro de los 5 minutos sin lecturas nuevas; "Actualizar" fuerza la relectura y muestra la hora de `actualizado_en`.
- [ ] **Guardar un partido desde el admin:** el guardado actualiza el documento base y el snapshot en un solo batch, sin releer colecciones. Abrir el portal público y comprobar el cambio tras "Actualizar".
- [ ] **Apertura del Admin:** no relee colecciones completas; `jugadores` solo se lee al abrir "Equipos y Planteles".
- [ ] **Reconstruir datos públicos:** borrar a mano una entrada de `partidos` en el snapshot (consola de Firebase), usar el botón de reconstrucción y verificar que vuelve.
- [ ] **Reinicio de datos de prueba:** exige escribir `REINICIAR`, muestra progreso, **conserva** `perfiles_usuario`, `system_config` e `invitaciones_delegados`, y deja el Seed cargado con snapshots.
- [ ] **Seed idempotente:** correrlo dos veces no duplica documentos.
- [ ] **Sin código de migración:** no quedan referencias a `migrateLegacyDniRecords` ni a campos `jugador_nombre` / `jugador_apellido`.
- [ ] **Tests:** `npm run lint`, `npm test` y `npm run test:rules` en verde; los playoffs no afectan la tabla de posiciones.

---

## Fase 2.2 — Perfil de equipo, estadísticas, copas, próximos partidos y tema
- [ ] **Perfil de equipo por el delegado:** Con la cuenta de un delegado, cambiar escudo (URL), nombre e introducción. Debe verse en su portal al instante. En una ventana de incógnito, tocar "Actualizar": debe verse el cambio también (nombre y escudo en tablas/fixture, y la introducción en el perfil del equipo).
- [ ] **Aislamiento del perfil:** El delegado del Equipo A no puede editar el Equipo B ni el color; probar también con la consola del navegador (debe rechazarlo `firestore.rules`).
- [ ] **Introducción de 300 caracteres:** el contador bloquea al pasar de 300.
- [ ] **Cupo de 20 en la interfaz:** Configurar `max_jugadores_plantel = 3` (para probar rápido): el delegado ve "Jugadores inscriptos: 3 / 3" y el botón "Agregar" queda deshabilitado. El admin puede superar el tope solo con confirmación.
- [ ] **Tema visual dinámico:** Configurar rojo, azul y amarillo y una foto de portada en el Torneo A; verificar que el portal los aplica y cambia al seleccionar otro torneo. Probar un color muy claro y uno muy oscuro: el texto debe seguir siendo legible. Probar una URL de banner rota: la página no se rompe.
- [ ] **Masculino y femenino:** El selector de categoría alterna entre ambas ramas, cada una con su fixture, posiciones, playoffs, líderes y equipos.
- [ ] **Copas de Playoff:** Configurar `Copa de Oro` y `Copa de Plata` en una categoría y cargar una "semis 1" en **cada una**: ambas se crean (sin colisión de ID) y se muestran en cuadros separados con el selector de copa. Un partido eliminatorio sin copa debe ser rechazado.
- [ ] **Estadísticas completas:** Cargar PTS, REB, AST, ROB, TAP y VAL en un partido finalizado (incluida una valoración negativa). Verificar el detalle del partido (tabla de ambos equipos) y las 6 pestañas de **Líderes** con total y promedio.
- [ ] **Líderes en 1 lectura:** el detalle de un partido y la pestaña Líderes no leen `estadisticas_partido`.
- [ ] **Triple empate FIBA:** Armar 3 equipos de la misma zona con igual `PTS` y verificar que el orden respeta la mini-tabla entre ellos (PTS → DIF → PF). Repetir con un empate circular (A>B>C>A) y con un empate de 4 equipos que deja un subgrupo de 2.
- [ ] **Playoffs fuera de la tabla:** Un partido de playoffs finalizado no modifica las posiciones.
- [ ] **Próximos partidos:** Cargar un partido programado para mañana: aparece destacado en la portada, con día, hora, cancha y categoría. Sin partidos en 48 h, muestra la próxima fecha con partidos. Verificar con el dispositivo configurado en otra zona horaria que la hora mostrada es la de Argentina.
- [ ] **Reglas:** `npm run test:rules` incluye los casos de torneo, copas, estadísticas y delegado de la Fase 2.2 y pasa en verde.

---

## Fase 2.3 — Correcciones y endurecimiento
- [ ] **Instalación limpia:** `npm ci` funciona sin `--legacy-peer-deps`; `npm run lint`, `npm test`, `npm run test:rules` y `npm run build` en verde.
- [ ] **Paquete liviano:** el build genera chunks separados y el Portal Público no descarga el código de Admin ni de Delegado.
- [ ] **`list` cerrado:** en incógnito, una consulta sin filtros a `partidos`, `equipos`, `estadisticas_partido` (y las demás colecciones base) es denegada; el portal sigue funcionando.
- [ ] **Sin lectura de prueba:** al abrir el portal no hay ninguna request denegada a `test/connection`.
- [ ] **Datos públicos faltantes:** borrar a mano `public_snapshots/_equipos` y abrir el Panel Admin: aparece el aviso bloqueante y "Reconstruir ahora" lo resuelve.
- [ ] **Reconstrucción segura:** si se fuerza un error de lectura, no se escribe ningún documento público.
- [ ] **Borrados con guardas:** no se puede borrar un torneo con categorías, una categoría con partidos, un equipo con inscripciones ni una inscripción con planteles; el mensaje indica qué falta quitar.
- [ ] **Playoffs:** un partido eliminatorio con estadísticas no se puede mover de copa, fase u orden. Las copas solo ofrecen `oro`, `plata`, `bronce` y `playoffs`.
- [ ] **Líderes tras Actualizar:** en Líderes, tocar "Actualizar" vuelve a mostrar los datos. Lo mismo con un detalle de partido abierto.
- [ ] **Filtros por categoría:** filtrar la fecha 5 en Masculino y pasar a Femenino no deja un filtro inválido.
- [ ] **Próximos partidos:** un partido que empezó hace 2 horas sigue en la lista; uno de hace 4 horas ya no.
- [ ] **Fecha límite:** con el navegador en otra zona horaria, `fecha_limite_lista` se guarda y se muestra en hora de Argentina.
- [ ] **Lote grande de estadísticas:** guardar estadísticas de 2 equipos con 20 jugadores cada uno funciona.
- [ ] **Header:** muestra el nombre (y logo) del torneo, no "LigaBase".
- [ ] **Si se aplicó el 2.3-B:** ninguna respuesta pública (red del navegador) contiene IDs con formato `jug_…`; los documentos públicos usan `jp_…`; "Detectar DNI repetidos" lista un duplicado de prueba.

---

## Fase 3 — Tesorería, Disciplina y Sponsors
- [ ] **Saldo de equipo:** Pactar inscripción de `$100.000`, registrar un pago parcial de `$40.000` y verificar que el saldo pendiente muestre `$60.000` (`Parcial`).
- [ ] **Balance neto:** Registrar un gasto de arbitraje y verificar que el Saldo Neto del dashboard se actualice.
- [ ] **Sanción en planilla:** Sancionar a un jugador por 2 fechas y verificar que aparece tachado como `SUSPENDIDO` en la Planilla de Partido. Cumplir las 2 fechas y verificar que se habilita solo.
- [ ] **Sponsors:** Cargar un sponsor para el Torneo A y verificar que no aparece cuando se selecciona el Torneo B.

---

## Fase 4 — Mesa de Control Digital
- [ ] **Bloqueo de 3 confederados:** Intentar armar un quinteto inicial (o hacer un cambio) con 4 jugadores `CONF`; la app debe bloquearlo con una alerta clara.
- [ ] **Jugador suspendido:** Verificar que un jugador con sanción activa no puede ser seleccionado en la previa del partido.
- [ ] **Deshacer jugada:** Sumar un triple (`+3`) y presionar "Deshacer"; el marcador debe volver atrás inmediatamente.
- [ ] **Modo Offline:** Activar modo avión / desconectar Wi-Fi en mitad del partido, cargar 5 jugadas, reconectar y verificar que las 5 jugadas se sincronizan sin pérdida.
- [ ] **Cierre de partido:** Finalizar el partido desde la mesa y comprobar que la tabla de posiciones y los líderes se actualizan automáticamente (incluidos los documentos públicos).

---

## Antes de publicar a usuarios reales
- [ ] Ocultar o eliminar el botón **"Reiniciar datos de prueba"**.
- [ ] Revisar `firestore.rules` y `security_spec.md` (documentan que el cupo de plantel no se valida en las reglas).
- [ ] Revisar el consumo diario de lecturas y escrituras en la consola de Firebase tras unos días de uso.
