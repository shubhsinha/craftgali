# CraftGali

A marketplace for artisans and craftspeople to list and sell handcrafted
goods, with the handover and the money staying between maker and buyer.

## Structure

```
craftgali/
├── apps/
│   ├── api/           # The backend: Node + Hono. Owns the schema, every rule, every query.
│   ├── web/           # The frontend: Next.js 14, server-rendered. Calls the API; no database.
│   └── mobile/        # Flutter scaffold (not started)
├── packages/
│   └── shared/        # Types, the wire contract, and pure domain rules both apps import
├── docs/              # architecture.md (what breaks first), deploy.md (Cloudflare Workers + Coolify), api-spec.yaml
├── infra/             # docker-compose for the full local stack
├── Dockerfile         # web image   — Node container fallback; production web runs on Cloudflare Workers
└── Dockerfile.api     # api image   — build from the repo root
```

The two apps are hosted separately and scale separately. See
`docs/architecture.md` for how they fit together and `docs/deploy.md` for
running them.

## Getting started

```bash
npm install
cp apps/api/.env.example apps/api/.env.local   # DATABASE_URL, AUTH_SECRET
cp apps/web/.env.example apps/web/.env.local   # the same AUTH_SECRET
npm run migrate && npm run seed
npm run dev:api     # http://localhost:3001
npm run dev:web     # http://localhost:3000
```
