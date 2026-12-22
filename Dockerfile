FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir /state && chown node:node /state && chmod 700 /state
COPY server.js connector.js reports.js purchasing.js inventory.js ./
COPY public ./public
USER node
ENV NODE_ENV=production DATA_DIR=/state BIND_HOST=0.0.0.0 PORT=3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.js"]
