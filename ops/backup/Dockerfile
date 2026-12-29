# MongoDB's own dump and restore tools, and Node to run them.
FROM node:24-bookworm-slim AS node
FROM mongo:8.0
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /backup
COPY *.js ./
ENTRYPOINT []
CMD ["node", "backup.js"]
