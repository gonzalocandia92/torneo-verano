# Plataforma Multi-Torneo de Básquet

Aplicación web **mobile-first** diseñada para organizar, administrar y mostrar torneos de básquet en tiempo real o post-partido, con arquitectura **multi-torneo** desde el día uno (para reutilizar el padrón de equipos y jugadores en futuras ediciones).

Construida de forma incremental en **Google AI Studio Apps** utilizando sus herramientas nativas de base de datos y autenticación.

---

## Estructura del Repositorio

### Prompts Maestros (orden de ejecución)
1. `prompt-fase-1-mvp.md` — **Fase 1 (MVP):** Base multi-torneo, padrón por DNI, marca de confederados, fixture manual, resultados post-partido y portal público.
2. `prompt-fase-2-delegados-playoffs.md` — **Fase 2:** Autogestión de delegados con fecha límite, planilla imprimible/móvil con contador de confederados, Playoffs y goleadores.
3. `prompt-fase-3-tesoreria-gestion.md` — **Fase 3:** Tesorería (ingresos/egresos y saldos por equipo), tribunal de disciplina y sponsors.
4. `prompt-fase-4-mesa-control-vivo.md` — **Fase 4:** Mesa de control digital en cancha (offline-first), validación automática de máximo 3 confederados en cancha y box score en vivo.

### Documentación de Referencia
* `DATA_MODEL.md` — Esquema completo de tablas, campos, relaciones y restricciones de unicidad.
* `BUSINESS_RULES.md` — Reglas deportivas de básquet, criterios de desempate, W.O. y control de confederados.
* `DESIGN_SYSTEM.md` — Lineamientos visuales mobile-first, paleta, tipografía y componentes clave.
* `ROLES_AND_PERMISSIONS.md` — Matriz de permisos por rol (`Público`, `Delegado`, `Planillero`, `Admin`).
* `QA_CHECKLIST.md` — Casos de prueba manuales para validar cada fase antes de avanzar.
* `SEED_DATA.md` — Datos ficticios listos para cargar y probar la app rápidamente.

---

## Flujo de Trabajo Recomendado en AI Studio Apps
1. Crear el proyecto en Google AI Studio Apps pegando `prompt-fase-1-mvp.md`.
2. Cargar los datos de `SEED_DATA.md` y verificar todos los ítems de Fase 1 en `QA_CHECKLIST.md`.
3. Una vez estable, pegar `prompt-fase-2-delegados-playoffs.md` sobre el mismo proyecto (adjuntando `BUSINESS_RULES.md` o `DATA_MODEL.md` si hace falta reforzar contexto).
4. Repetir el ciclo de validación para Fase 3 y Fase 4.