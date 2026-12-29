# Build context: services/ (see compose.yaml).
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
RUN corepack enable pnpm
COPY shared ./shared
COPY settlements ./settlements
RUN pnpm install --frozen-lockfile
RUN pnpm -r --filter "@retcon/settlements..." build
RUN pnpm --filter "@retcon/settlements" deploy --prod /out

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production SERVICE=settlements
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 50055
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 CMD ["node", "dist/healthcheck.js"]
CMD ["node", "--enable-source-maps", "dist/main.js"]
