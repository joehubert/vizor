# Vizor — Architecture

## Overview

Vizor is a single-user personal finance projection tool. It runs as a local web application — a TypeScript backend serving a React frontend. Data is stored in JSON files on the server filesystem. There is no database, no authentication, and no third-party integrations.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React with TypeScript |
| Backend | Node.js with Express and TypeScript |
| Charts | Recharts |
| Data | JSON files on local filesystem |
| Build | Vite (frontend), ts-node or tsx (backend) |

## Project Structure

```
vizor/
├── server/
│   ├── src/
│   │   ├── index.ts              # Express server entry point
│   │   ├── routes/
│   │   │   ├── scenarios.ts      # CRUD for scenario files
│   │   │   ├── sharedYears.ts    # Shared named years and where they are used
│   │   │   └── defaults.ts       # Read/update defaults
│   │   ├── validation.ts         # Rules for scenarios and defaults
│   │   ├── engine/
│   │   │   ├── calculator.ts     # Main calculation engine
│   │   │   ├── resolve.ts        # Replaces named years with their values
│   │   │   ├── models/           # Per-model-type calculation logic
│   │   │   │   ├── salary.ts
│   │   │   │   ├── recurringExpense.ts
│   │   │   │   ├── onetimeExpense.ts
│   │   │   │   ├── onetimeIncome.ts
│   │   │   │   ├── mortgage.ts
│   │   │   │   ├── carLoan.ts
│   │   │   │   ├── retirementAccount.ts
│   │   │   │   └── socialSecurity.ts
│   │   │   └── types.ts          # Calculation output types
│   │   └── data/
│   │       └── fileStore.ts      # JSON file read/write utilities
│   └── tsconfig.json
├── client/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── Dashboard/        # Main layout and navigation
│   │   │   ├── ModelForms/       # One form component per model template
│   │   │   ├── Charts/           # Line chart, stacked bar chart, overlay chart
│   │   │   ├── ScenarioManager/  # Scenario list, create, duplicate, compare
│   │   │   └── DataTable/        # Tabular detail/export view
│   │   ├── hooks/                # Data fetching, scenario state
│   │   ├── types/                # Shared TypeScript types (mirrored from server)
│   │   └── utils/                # Formatters, helpers
│   ├── tsconfig.json
│   └── vite.config.ts
├── data/
│   ├── defaults.json             # Global defaults (CPI, typical costs, etc.)
│   ├── shared-years.json         # Named years shared by all scenarios (not in Git)
│   └── scenarios/                # One .json file per scenario
│       └── baseline.json         # Example/starter scenario
├── docs/                         # These spec documents
│   ├── ARCHITECTURE.md
│   ├── DATA_MODELS.md
│   ├── CALCULATION_ENGINE.md
│   ├── UI_SPEC.md
│   └── TASKS.md
├── package.json                  # Workspace root (monorepo)
└── README.md
```

## Data Flow

```
[JSON files on disk]
        │
        ▼
[Express API]  ←→  [File Store: read/write JSON]
        │
        ▼
[Calculation Engine: scenario JSON → yearly output arrays]
        │
        ▼
[REST API response]
        │
        ▼
[React Frontend: renders charts, forms, tables]
```

### Request/Response Pattern

1. Frontend requests a scenario via `GET /api/scenarios/:id`
2. Backend reads the scenario JSON file from `data/scenarios/`
3. Backend passes the scenario through the calculation engine
4. Backend returns both the raw scenario (for editing) and the calculated output (for display)
5. Frontend renders charts from the calculated output and forms from the raw scenario
6. When the user edits a model, frontend sends `PUT /api/scenarios/:id` with the updated scenario
7. Backend validates the scenario, writes the updated JSON and returns recalculated output

### API Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/defaults` | Return defaults.json |
| PUT | `/api/defaults` | Update defaults.json. Returns 400 if a value is invalid |
| GET | `/api/scenarios` | List every scenario as `{ id, name }` |
| GET | `/api/scenarios/:id` | Return scenario + calculated output + `problems`. Returns 422 if the file can't be read or calculated |
| POST | `/api/scenarios` | Create new scenario. The server assigns the id. Returns 400 if a value is invalid, 409 if the name is in use |
| PUT | `/api/scenarios/:id` | Update or rename scenario, return recalculated output. Returns 400 if an edit is invalid, 409 if the new name is in use |
| GET | `/api/shared-years` | Return the shared years, and which scenarios use or override each |
| PUT | `/api/scenarios/:id/years` | Update the shared years together with one scenario's own years and overrides. Returns 400 if that would break any scenario |
| DELETE | `/api/scenarios/:id` | Delete scenario |
| POST | `/api/scenarios/:id/duplicate` | Duplicate a scenario with new model ids. Returns 409 if the name is in use |
| GET | `/api/scenarios/compare?ids=a,b,c` | Return calculated output for multiple scenarios |

## Key Design Decisions

- **Calculation happens server-side.** The engine runs on the backend so the frontend stays simple and the logic is testable independently.
- **JSON files, not a database.** Files are stored in `data/`. This keeps the app simple and the data human-readable/editable.
- **Monorepo with shared types.** TypeScript types for models and calculation output are defined once and shared between server and client.
- **Charts are the primary view.** The UI leads with charts; the data table is a secondary drill-down/export feature.
- **CPI auto-inflation by default.** Every model that has an increase rate defaults to the scenario's CPI rate. New scenarios take theirs from `defaults.json`. Users override per scenario and per model.
