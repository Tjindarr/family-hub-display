# Versions come only from the committed bun.lock; the build fails if it does not match package.json.
FROM oven/bun:1.4.5-alpine AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && bun run build:server

# The runtime image installs nothing: the server and its packages are one file built above.
FROM node:24.24.0-alpine
WORKDIR /app
COPY --from=build /app/dist-ssr/server.cjs ./server.cjs
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1/api/auth/session').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.cjs"]
