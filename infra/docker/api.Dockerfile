# API + worker image (T103). Same image, different command. Non-root, no secrets baked in.
FROM node:22.23.0-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/config/package.json packages/config/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @sea/api... --prod=false

FROM node:22.23.0-bookworm-slim
ENV NODE_ENV=production
# Security (TC-56): patch OS packages and drop npm/corepack bundled with the Node image — the runtime never
# installs packages, and their bundled dependencies (tar, cross-spawn, …) were the scanner's findings.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY packages/contracts ./packages/contracts
COPY apps/api ./apps/api
RUN groupadd -r app && useradd -r -g app app && mkdir -p /var/lib/sea/files && chown app:app /var/lib/sea/files
USER app
WORKDIR /app/apps/api
ENV FILE_STORAGE_DIR=/var/lib/sea/files HTTP_HOST=0.0.0.0
EXPOSE 3001
# TypeScript runs through tsx (the code uses constructor parameter properties, not plain type stripping).
CMD ["node", "--import", "tsx", "src/main.http.ts"]
