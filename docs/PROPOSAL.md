# Tharai Fleet — Architecture Proposal (v0.1, 04-12-2026)

Status: **awaiting approval**. Nothing has been built except this document and
`apps/api/prisma/schema.prisma`. That schema passes `prisma validate`: 90 models and 36 enums.

## 1. Folder structure

The project is an npm-workspaces monorepo. It needs no extra build tooling.

```
TharaiFleet/
├─ FLEET_APP_SPEC.md
├─ docker-compose.yml            # postgres:17 + api + web (nginx)
├─ .env.example                  # DATABASE_URL, JWT secrets, STORAGE_DIR, provider keys
├─ package.json                  # workspaces: apps/*, packages/*
├─ docs/
│  ├─ PROPOSAL.md                # this file
│  └─ INTEGRATIONS.md            # how to connect each stub adapter
│
├─ packages/
│  └─ shared/                    # used by both api and web
│     └─ src/
│        ├─ modules.ts           # permission module keys + menu tree (single source)
│        ├─ codes.ts             # attendance/trip-calendar status codes, colours, legends
│        ├─ enums.ts             # re-exported Prisma enums as string unions
│        ├─ format.ts            # INR (₹30,40,000), DD-MM-YYYY, Asia/Kolkata, TN 87 J 4497
│        └─ dto/                 # zod schemas shared by forms + API validation
│
├─ apps/
│  ├─ api/                       # NestJS 10 + Prisma
│  │  ├─ prisma/
│  │  │  ├─ schema.prisma
│  │  │  ├─ migrations/          # one migration per phase
│  │  │  └─ seed/                # index.ts + per-module seeders (20 buses, 20 drivers, 3 sites…)
│  │  ├─ test/                   # e2e (supertest) per phase
│  │  └─ src/
│  │     ├─ main.ts, app.module.ts
│  │     ├─ common/
│  │     │  ├─ prisma/           # PrismaService + tenant/soft-delete/audit extension
│  │     │  ├─ auth/             # JWT access+refresh, guards, @CurrentUser
│  │     │  ├─ permissions/      # @Can('vehicles','edit') guard + site/branch scope builder
│  │     │  ├─ crud/             # BaseCrudService: list(filters, paging, sort), KPI tiles,
│  │     │  │                    #   activate/deactivate, bulk import, export
│  │     │  ├─ excel/            # exceljs: template gen, parse + row validation preview, export
│  │     │  ├─ pdf/              # pdfmake: table export, payslip, challan print
│  │     │  ├─ storage/          # StorageService interface → LocalDiskStorage (S3Storage later)
│  │     │  ├─ sequence/         # human IDs (DRV-0001, TRP-20261204-0001, JC-…)
│  │     │  └─ audit/            # AuditLog writer
│  │     ├─ integrations/        # ⚠ STUB ADAPTERS, each behind an interface + env switch
│  │     │  ├─ vahan/            # RC fetch
│  │     │  ├─ sarathi/          # DL fetch / auto-verify
│  │     │  ├─ echallan/         # challan sync
│  │     │  ├─ fuel-card/        # BPCL (CSV importer now, API later)
│  │     │  ├─ gps/              # ingestion: push controller + pull poller, per-vendor adapters
│  │     │  └─ messaging/        # SmsProvider, EmailProvider (SMTP real), WhatsAppProvider
│  │     └─ modules/             # one Nest module per spec section
│  │        ├─ auth  users  roles
│  │        ├─ org (branches, zones, sites, routes)   clients  contracts  bank-accounts
│  │        ├─ vehicles (+permits, challans)  drivers (+support-staff)  supervisors  employees
│  │        ├─ attendance        # one service for all 4 kinds; grid + plot endpoints
│  │        ├─ dashboard  trips  fuel  adblue
│  │        ├─ expenses  daybook  loans (+advances)  payroll
│  │        ├─ tyres  maintenance  battery  gps  live-tracking
│  │        ├─ reports  custom-reports  budget  approvals  tickets  forms  alerts (+scheduler)
│  │        └─ uploads
│  │
│  └─ web/                       # React 18 + TS + Vite + AntD 5 + React Router 6 + TanStack Query 5
│     └─ src/
│        ├─ main.tsx, router.tsx, theme.ts      # #1677ff, pastel KPI palette
│        ├─ api/                 # axios client + query hooks (useList, useEntity, useMutation)
│        ├─ auth/                # login page, token refresh, <Can> component, usePermission
│        ├─ layout/              # AppShell: collapsible Sider (logo, search, menu groups,
│        │                       #   user/company card + version), Header (title, GPS pill,
│        │                       #   bell, profile), Breadcrumbs
│        ├─ components/          # ── reusable pieces, built first ──
│        │  ├─ ListPage/         # KpiTiles + FilterBar + DataTable (S.No, Action, sticky,
│        │  │                    #   Table Settings, 50/page) + Export + BulkUpload drawer
│        │  ├─ FormWizard/       # Steps + Add/Edit | Bulk Upload tabs, mandatory/optional marks
│        │  ├─ MonthlyGrid/      # rows × days 1–31 ("01 TUE"), colour legend, cell editor,
│        │  │                    #   summary columns, print/export
│        │  ├─ CalendarPlot/     # Month/Week/Day, per-day counts by status
│        │  ├─ DateRangeQuick/   # Today · Yesterday · This Week · Month · Year · Custom
│        │  ├─ ExpiryTag  MoneyText  VehicleNo  AttachmentField  MapPicker
│        │  └─ charts/           # Recharts wrappers
│        ├─ pages/               # mirrors spec sections; desktop pages
│        └─ mobile/              # /m/* supervisor views: check-in (geofence), trip, fuel,
│                                #   expense, attendance, form fill
```

## 2. Key decisions (tell me if you disagree)

| Topic | Decision |
|---|---|
| Multi-tenant | A `companyId` column on every business table. A Prisma client extension injects `companyId` and `deletedAt: null` into every query, and stamps `createdById` and `updatedById`. It is not a foreign key, which avoids about 90 back-relations on `Company`. |
| Soft delete | `deletedAt` (the record is gone). This is separate from **Inactive** (`isActive=false` + `inactiveDate` + `inactiveReason`), which the "Inactive …" pages list and which can be re-activated. |
| Permissions | `RolePermission(role, module, view/add/edit/delete/export/approve)`. The module keys and the sidebar menu come from one file in `packages/shared`, so the menu, the route guards and the API guards stay in sync. Data scope comes from `UserScope` (branch/site rows); `Role.allSites` bypasses it. |
| Attendance | One `Attendance` table for vehicles, drivers, employees and supervisors (one row per subject per day). **"No Entry" means no row.** The same table holds the supervisor geofence check-in/out. |
| Derived grids | Trip Calendar, Vehicle/Driver Performance, Fuel Calendar, Mileage and the Tyre inspection calendar are computed from Attendance + Trip + FuelEntry + TyreInspection. They are not stored separately. |
| Lookups | Values users may extend (vehicle type, brand, designation, shift codes, department) are stored in `MasterValue`. Workflow states are enums. |
| Money/qty | `Decimal(14,2)` for rupees, `Decimal(10,2)` for litres/km. Dates use `@db.Date`; timestamps are stored in UTC and shown in IST. |
| Vehicle no. | Stored normalised (`TN87J4497`) and unique per company; shown as `TN 87 J 4497`. |
| Bowser stock | Not stored. It is Σ stock-in − Σ vehicle fills from that bowser. |
| GPS | `GpsPosition` is a BigInt-keyed telemetry table indexed by (vehicle, time). GPS KM is a haversine sum with jitter filtering. A simulator adapter feeds demo positions. |
| Payroll formulas | Evaluated with a small safe expression parser (no `eval`). Variables: `BASIC, GROSS, PRESENT, WORKING_DAYS, PAID_LEAVE, TRIPS, KM, DAILY_RATE`. |
| Excel / PDF | **exceljs** on the server for templates, import validation preview and export. **pdfmake** on the server for list exports, payslips and challan prints, so the output is the same on every device. |
| Files | `StorageService` interface. `LocalDiskStorage` writes to `./storage`; an `S3Storage` can be added later. Metadata is kept in a generic `Attachment` table. |
| Auth | Short-lived JWT access token + refresh token (httpOnly cookie). `User.tokenVersion` revokes refresh tokens. Supervisors log in as Users with the Supervisor role. |
| Versions | Node 24 (installed), NestJS 10, Prisma 6, React 18.3, AntD 5.22, TanStack Query 5, Vite 5. |

## 3. Integrations (stub adapters, all marked `// STUB`)

Each adapter has a TypeScript interface, a `Stub…` implementation that returns realistic fake
data, and an env switch (`VAHAN_PROVIDER=stub`). The stubs are Vahan RC, Sarathi DL, e-challan,
BPCL fuel card (a real CSV import works now), GPS vendor push/pull, SMS, WhatsApp and Email.
Email gets a working SMTP provider, plus a console provider for development.

## 4. Environment found on this machine

- PostgreSQL 17 is **installed and running locally** (Windows service `postgresql-x64-17`).
- **Docker is not installed.** I'll still write `docker-compose.yml`, but day-to-day development and
  testing will use the local Postgres unless you install Docker Desktop.

## 5. Phase plan

Each phase ends with a migration, API, UI, seed data, `npm run build` passing, and smoke e2e
tests. After each phase I'll send you the commands to run it and a short list of things to test.

1. Reusable UI pieces and Auth, Roles, Branch/Zone/Site/Route, Vehicles (+permits, challans),
   Drivers (+support staff), Supervisors, Dashboard
2. Trips (list, daily planning, schedule, calendar, master sheet, dashboard), all attendance grids
   and plots, Fuel, AdBlue
3. Expenses, Day Book, Loans/EMI/Advances, Employees, Payroll
4. Tyres, Maintenance, Battery, GPS, Live Tracking
5. Reports, Custom Report, Budget, Contracts, Approvals, Tickets, Form Creator, Alerts

Phase 1's migration will create the **whole schema** at once. Later phases only add columns they
turn out to need, which avoids repeated migrations of relations between modules.
