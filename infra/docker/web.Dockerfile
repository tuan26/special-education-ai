# Web image (T103): Next.js standalone output, non-root. API_ORIGIN is baked into the rewrites at build time.
FROM node:22.23.0-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/config/package.json packages/config/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @sea/web...
COPY packages ./packages
COPY apps/web ./apps/web
ARG API_ORIGIN=http://api:3001
ENV API_ORIGIN=$API_ORIGIN NEXT_OUTPUT=standalone APP_ENV=production
RUN pnpm --filter @sea/web build

FROM node:22.23.0-bookworm-slim
ENV NODE_ENV=production APP_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd -r app && useradd -r -g app app
COPY --from=build --chown=app:app /app/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /app/apps/web/public ./apps/web/public
USER app
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
