# The web app's container on the owner's server (docs/server.md, infra/server/compose.yml): the host bundle
# (dist/server.mjs, npm run bundle -w @sap/server) and the built app (site/, apps/web/dist-deploy). Its build context is
# the release's web/ folder, which scripts/deploy-server.mjs assembles (dist/server.mjs, site/); nothing is installed.
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8080 \
    SAP_SITE_DIR=/app/site

WORKDIR /app
# Owned by root, read by the unprivileged `node` user: the process cannot change its own files.
COPY dist/server.mjs ./server.mjs
COPY site/ ./site/

USER node
EXPOSE 8080
STOPSIGNAL SIGTERM
CMD ["node", "server.mjs"]
