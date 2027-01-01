FROM oven/bun:1.5.0 AS build

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM oven/bun:1.5.0 AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile
COPY --chown=bun:bun src ./src
COPY --from=build --chown=bun:bun /app/web/dist ./web/dist

RUN mkdir -p /data && chown bun:bun /data
VOLUME ["/data"]
EXPOSE 7000
USER bun

CMD ["bun", "src/server.ts"]
