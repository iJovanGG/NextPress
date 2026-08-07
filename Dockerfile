FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY . .
RUN npm ci

# Next copies it into the browser code, so it is fixed at build time.
ARG R2_PUBLIC_BASE_URL=""
ENV R2_PUBLIC_BASE_URL=$R2_PUBLIC_BASE_URL

# The compiled addon files are gitignored; only each src folder is in the repo.
RUN for dir in nextpress/plugins/*/ nextpress/themes/*/; do \
      if [ -d "${dir}src" ]; then node scripts/compile-plugin.mjs "$dir" || exit 1; fi; \
    done

# Placeholders: routes read these when they load, but nothing connects at build.
RUN DATABASE_URL=postgres://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build DOMAIN_URL=http://localhost:3000 \
    npm run build

# Without --ignore-scripts, prune runs `prepare` again, and tsc is gone by then.
RUN npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

# The app writes addon folders, public files and temp at run time.
COPY --from=build --chown=node:node /app /app
# WORKDIR made /app for root, and COPY --chown only owns what it copies. The builder
# writes its converted stylesheets into temp, which is not in the repo.
RUN mkdir -p /app/temp && chown node:node /app/temp
USER node

EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
