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

---

## Fase 2 — Delegados, Planilla y Playoffs
- [ ] **Aislamiento de delegado:** Iniciar sesión como delegado del Equipo A y verificar que no puede editar el plantel del Equipo B.
- [ ] **DNI duplicado en categoría:** Intentar cargar un DNI que ya juega en otro equipo de la misma categoría; debe mostrar error y bloquear el guardado.
- [ ] **Fecha límite:** Configurar `fecha_limite_lista` en el pasado y verificar que el delegado ve su plantel en modo solo lectura, mientras el admin sí puede editarlo.
- [ ] **Planilla de Partido:** Abrir la planilla de un partido, verificar que muestra dorsales, DNI, badge `CONF`, contador de confederados y que la vista de impresión/PDF sale prolija.
- [ ] **Playoffs y Goleadores:** Cargar un cruce de semifinales y goleadores de un partido; verificar que aparecen en las pestañas públicas.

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
- [ ] **Cierre de partido:** Finalizar el partido desde la mesa y comprobar que la tabla de posiciones y el ranking de goleadores se actualizan automáticamente.