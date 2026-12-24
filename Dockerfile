# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
# optional: reachable API at build time so the prerender uses the real catalogue (app.routes.server.ts reads RAWAQ_API_URL); falls back to the seed
ARG RAWAQ_API_URL
ENV RAWAQ_API_URL=$RAWAQ_API_URL
# public origin baked into canonical / Open Graph / sitemap (default https://riwaqku.com)
ARG RAWAQ_SITE_URL
ENV RAWAQ_SITE_URL=$RAWAQ_SITE_URL
COPY package.json package-lock.json ./
RUN npm ci --fetch-retries=6 --fetch-retry-mintimeout=15000 --fetch-retry-maxtimeout=120000
COPY . .
RUN npx ng build --configuration production \
 && node scripts/seo-files.mjs dist/rawaq-web/browser \
 && node scripts/csp-hashes.mjs dist/rawaq-web/browser nginx /app/csp.conf \
 && find dist/rawaq-web/browser -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' -o -name '*.glb' -o -name '*.xml' \) -size +1k -exec gzip -k -9 {} \;

# ---- serve ----
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/csp.conf /etc/nginx/snippets/csp.conf
COPY --from=build /app/dist/rawaq-web/browser /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
