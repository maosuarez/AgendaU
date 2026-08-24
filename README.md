<div align="center">

# AgendaU

**Genera todos tus horarios posibles en segundos, no en hojas de cálculo.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Tests](https://github.com/maosuarez/AgendaU/actions/workflows/tests.yml/badge.svg)](https://github.com/maosuarez/AgendaU/actions/workflows/tests.yml)
[![Next.js](https://img.shields.io/badge/frontend-Next.js%2015-black)](./frontend)
[![FastAPI](https://img.shields.io/badge/backend-FastAPI-009688)](./backend)

[Quick start](#quick-start) · [Documentación](#documentación) · [Contribuir](./CONTRIBUTING.md) · [Licencia](./LICENSE)

</div>

---

## Qué es AgendaU

Cada semestre, un estudiante universitario enfrenta el mismo rompecabezas:
decenas de materias, cada una con varias secciones, profesores y horarios —
y hay que armar una combinación que no choque y que quepa en la semana.
Hacerlo a mano, materia por materia, es lento y fácil de arruinar con un solo
cruce de horario que se pasa por alto.

**AgendaU resuelve ese problema por ti.** Eliges las materias que necesitas,
opcionalmente filtras por profesor o sección, marcas los bloques de tiempo
que quieres dejar libres, y AgendaU te muestra **todas las combinaciones de
horario posibles sin conflictos** — listas para comparar y exportar a Excel.

- 🎓 **Para estudiantes**: busca materias, genera y guarda tus combinaciones favoritas, compártelas, comenta sobre profesores/cursos.
- 🗂️ **Para administradores del catálogo**: carga y mantiene materias, secciones y horarios — uno a uno o en bloque (importación masiva).

## Por qué AgendaU

| | |
|---|---|
| ⚡ **Todas las combinaciones, no solo una** | En vez de armar un horario a prueba y error, ves de una vez cada combinación válida posible. |
| 🚫 **Cero conflictos** | El algoritmo descarta automáticamente cualquier combinación con choque de horario. |
| 🕒 **Respeta tu tiempo libre** | Bloquea las franjas que no quieres ocupar (almuerzo, trabajo, otra actividad) y esas horas quedan fuera del cálculo. |
| 💾 **Guarda y comparte** | Guarda tus horarios favoritos y compártelos con otros usuarios. |
| 📊 **Exporta a Excel** | Lleva tu horario final fuera de la app en un clic. |

## Quick start

Con Docker (recomendado — no necesitas instalar Node ni Python):

```bash
git clone https://github.com/maosuarez/AgendaU.git
cd AgendaU
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

| Servicio | URL |
|---|---|
| App (frontend) | http://localhost:3000 |
| API (backend) | http://localhost:8000 |
| Documentación interactiva de la API | http://localhost:8000/docs |

¿Prefieres correr los servicios sin Docker, o desplegar a producción? Ver
[AGENTS.md](./AGENTS.md) y [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).

## Stack técnico

| | |
|---|---|
| **Frontend** | Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS · shadcn/ui |
| **Backend** | FastAPI · Python 3.11 · SQLAlchemy · Pydantic · NumPy (motor de generación de horarios) |
| **Base de datos** | SQLite (desarrollo) · MySQL (producción) |
| **Infraestructura** | Docker + Docker Compose |

Detalle completo y decisiones de stack en [docs/TECHNOLOGIES.md](./docs/TECHNOLOGIES.md).

## Documentación

AgendaU documenta el **comportamiento del sistema** (qué debe hacer) por
separado de la **referencia técnica** (cómo está construido):

| Fuente | Contenido |
|---|---|
| [**AGENTS.md**](./AGENTS.md) | Punto de partida: qué es el proyecto, cómo arrancar cada servicio, arquitectura, convenciones. |
| [**openspec/specs/**](./openspec/specs/) | Fuente de verdad del comportamiento: qué debe hacer cada capacidad (auth, cursos, generación de horarios, horarios guardados/compartidos, comentarios), como requirements + scenarios. |
| [**docs/**](./docs/) | Referencia técnica: [arquitectura](./docs/ARCHITECTURE.md), [esquema de base de datos](./docs/DATABASE.md), [stack tecnológico](./docs/TECHNOLOGIES.md), [despliegue](./docs/DEPLOYMENT.md). |

Este proyecto usa [OpenSpec](https://github.com/Fission-AI/OpenSpec): cualquier
cambio de comportamiento se propone como un *change* (`openspec/changes/`)
antes de implementarse, y el spec correspondiente se actualiza al archivarlo.

## Estructura del proyecto

```
AgendaU/
├── frontend/          # Next.js 15 — interfaz web (puerto 3000)
├── backend/           # FastAPI — API REST + algoritmo de generación (puerto 8000)
├── openspec/          # Specs por capacidad + propuestas de cambio (fuente de verdad de comportamiento)
├── docs/              # Documentación técnica de referencia
├── AGENTS.md          # Instrucciones del proyecto (punto de partida)
└── docker-compose*.yml
```

## Contribuir

Las contribuciones son bienvenidas — desde reportar un bug hasta proponer una
funcionalidad nueva. Lee [CONTRIBUTING.md](./CONTRIBUTING.md) para el flujo de
trabajo, y el [Código de Conducta](./CODE_OF_CONDUCT.md) que rige la comunidad.

¿Encontraste una vulnerabilidad de seguridad? Repórtala de forma privada
siguiendo [SECURITY.md](./SECURITY.md) — no abras un issue público.

## Licencia

[MIT](./LICENSE) — usa, modifica y distribuye libremente.
