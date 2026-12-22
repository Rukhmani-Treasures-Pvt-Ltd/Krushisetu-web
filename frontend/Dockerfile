# Krushisetu website: builds the React app and serves it with Caddy, which also handles HTTPS
# and passes /api on to Django (see Caddyfile).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM caddy:2-alpine
# Security fixes released since the Caddy image was made; then a limited user for Caddy, who owns
# only its certificate folders (/data, /config).
RUN apk upgrade --no-cache \
 && addgroup -S -g 10002 caddy \
 && adduser -S -D -H -u 10002 -G caddy caddy \
 && mkdir -p /data/caddy /config/caddy \
 && chown -R caddy:caddy /data /config
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv/site
USER caddy
