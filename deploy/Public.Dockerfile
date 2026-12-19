FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /srv/studio
COPY package.json server.mjs LICENSE NOTICE ./
COPY tools/public-status.mjs ./tools/public-status.mjs
COPY engine ./engine
COPY web ./web
COPY learning/bases.json ./learning/bases.json
RUN chmod -R a+rX /srv/studio && mkdir -p /var/lib/openexplora && chown node:node /var/lib/openexplora
RUN --mount=type=bind,source=deploy/public-rights.json,target=/tmp/public-rights.json \
    --mount=type=bind,source=tools/public-rights.mjs,target=/tmp/public-rights.mjs \
    node /tmp/public-rights.mjs --image
USER node
ENV OE_DATA=/var/lib/openexplora OE_BIND=0.0.0.0 PORT=4332 OE_ORIGIN=http://127.0.0.1:4332
EXPOSE 4332
CMD ["node","--max-old-space-size=128","server.mjs","--public"]
