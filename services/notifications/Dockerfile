# Build context: services/ (see compose.yaml).
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
RUN corepack enable pnpm
COPY shared ./shared
COPY notifications ./notifications
RUN pnpm install --frozen-lockfile
RUN pnpm -r --filter "@retcon/notifications..." build
RUN pnpm --filter "@retcon/notifications" deploy --prod /out

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production SERVICE=notifications
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 50059
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 CMD ["node", "dist/healthcheck.js"]
CMD ["node", "--enable-source-maps", "dist/main.js"]
