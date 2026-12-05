# DC Trans Guide (on The People's 990 Community Reports core). Railway builds this straight from GitHub.
FROM node:22-slim
ENV NODE_ENV=production \
    GUIDE_DATA_DIR=/data \
    GUIDE_SEED_FILE=/app/seed/seed.json \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
COPY seed ./seed
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data && chown -R node:node /data /app
# Starts as root only long enough to take ownership of the mounted volume, then runs as "node".
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
EXPOSE 8791
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8791)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npx", "tsx", "src/web/server.ts"]
