# The automated review's container on the owner's server (docs/review-server.md, infra/server/compose.yml): the one file
# `npm run bundle -w @sap/review` writes (dist/review-worker.mjs), run by Node 22 as an unprivileged user. Its build
# context is tools/review (after the bundle) or the release's review/ folder (scripts/deploy-server.mjs). It only calls
# out (Supabase, the R2 bucket, Workers AI, the two sites): no port.
#
# Part 5b (game previews): Debian's ffmpeg (bookworm: 5.1, with libx264, AAC and libwebp), installed from Debian's own
# packages when the image is built; nothing is downloaded when it runs. Our six music tracks are copied in beside the
# bundle (dist/preview-music, which the bundle step copies from apps/studio/public/preview-music); `--check` verifies
# each against its sha256 in @sap/shared PREVIEW_MUSIC.
FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
  PREVIEW_FFMPEG=/usr/bin/ffmpeg \
  PREVIEW_MUSIC_DIR=/app/preview-music

WORKDIR /app
# Owned by root, read by the unprivileged `node` user.
COPY dist/review-worker.mjs ./review-worker.mjs
COPY dist/preview-music/ ./preview-music/

USER node
# SIGTERM lets the review under way finish (compose gives it 2 minutes).
STOPSIGNAL SIGTERM
CMD ["node", "review-worker.mjs"]
