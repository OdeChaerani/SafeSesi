FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# VITE_API_BASE_URL dibiarkan kosong: API diakses di origin yang sama.
ARG VITE_ADMIN_CONTACT
RUN npm run build

# Caddy: file statis, proxy /api, dan sertifikat HTTPS otomatis (kamera/mikrofon butuh HTTPS).
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
