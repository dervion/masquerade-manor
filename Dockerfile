# Masquerade Manor: one small Node process serving the game, the intent proxy and health checks.
# NOT YET BUILT OR DEPLOYED: no container runtime was available where this was written. The same steps
# (npm ci, npm run build, npm run build:server, npm start) were verified directly on Node 22.21.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run build:server
# Refuse to ship restricted assets (deploy/restricted-assets.json), matched by SHA-256.
RUN node scripts/check-static.mjs dist

FROM node:22-slim
ENV NODE_ENV=production PORT=8080 RATE_LIMIT_DB=/data/limits.sqlite TRUST_PROXY_HEADER=fly-client-ip
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "dist-server/prod.mjs"]
