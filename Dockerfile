# CraftGali — the web app (Next.js, server-rendered).
#
# Built from the repository root because the app depends on packages/shared,
# which sits beside it in the npm workspace. Point Coolify's build context at
# the repo root and its Dockerfile at this file. The API has its own image:
# see Dockerfile.api.

# ---------------------------------------------------------------- deps ---
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --workspace=apps/web --include-workspace-root=false

# --------------------------------------------------------------- build ---
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web

# The only build-time value, and not a secret: the API origin the BROWSER
# uses for pictures and the chat stream. Unset, both go through this server's
# proxy routes — which works, but puts image bytes on this container.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1

# The build reaches no database and no API: every page is dynamic.
RUN npm run build --workspace=apps/web

# ------------------------------------------------------------- runtime ---
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S nextjs -u 1001

# `output: "standalone"` with the repo as tracing root writes the server at
# apps/web/server.js with only the modules it reaches, packages/shared among
# them. Static assets and public/ are not traced and are copied alongside.
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public

USER nextjs
EXPOSE 3000

CMD ["node", "apps/web/server.js"]
