# The automated review's container on the owner's server (docs/review-server.md, infra/server/compose.yml): the one file
# `npm run bundle -w @sap/review` writes (dist/review-worker.mjs), run by Node 22 as an unprivileged user. Its build
# context is tools/review (after the bundle) or the release's review/ folder (scripts/deploy-server.mjs). It only calls
# out (Supabase, the R2 bucket, Workers AI, the two sites): no port.
FROM node:22-alpine

ENV NODE_ENV=production

WORKDIR /app
# Owned by root, read by the unprivileged `node` user.
COPY dist/review-worker.mjs ./review-worker.mjs

USER node
# SIGTERM lets the review under way finish (compose gives it 2 minutes).
STOPSIGNAL SIGTERM
CMD ["node", "review-worker.mjs"]
