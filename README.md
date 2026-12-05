# Tharai Fleet

Fleet management ERP for **Tharai Travelss**: staff and college transport on contract sites and routes.

- `apps/api`: NestJS + Prisma + PostgreSQL REST API (`/api/v1`)
- `apps/web`: React + TypeScript + Vite + Ant Design + TanStack Query
- `packages/shared`: field definitions, formatters (₹, DD-MM-YYYY, TN 87 J 4497), menu and permission keys

See `docs/PROPOSAL.md` for the architecture and `docs/INTEGRATIONS.md` for the stub adapters.

## Run locally (Windows, local PostgreSQL)

```powershell
npm install
Copy-Item .env.example apps\api\.env      # then set DATABASE_URL
npm run db:migrate                         # creates all tables
npm run db:seed                            # sample data (20 buses, 20 drivers, 3 sites…)
npm run dev:api                            # API on http://localhost:3000
npm run dev:web                            # web on http://localhost:5173 (second terminal)
```

Logins (password `Tharai@123`):

| Email | Role |
|---|---|
| admin@tharai.in | Admin (everything) |
| manager@tharai.in | Manager |
| accounts@tharai.in | Accountant |
| supervisor1@tharai.in … supervisor3@tharai.in | Supervisor (own site only; phone view at `/m`) |

`npm test` runs the API smoke test against the running API.
`npm run db:seed -- --reset` rebuilds the sample data.

## Docker

`docker compose up -d db` starts only Postgres, on host port **5433**. Point `DATABASE_URL` at
`localhost:5433` with user/password `tharai`/`tharai`.
`docker compose up -d --build` runs the whole stack; the web app is then on http://localhost:8080.
