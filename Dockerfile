# Build: bundles and minifies the code, so the published image carries no source folders.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY *.js ./
COPY migrations ./migrations
COPY public ./public
RUN npx esbuild server.js --bundle --minify --platform=node --external:bufferutil --external:utf-8-validate --outfile=dist/server.js \
 && npx esbuild public/client.js public/panel.js public/ui.js --minify --outdir=dist/public \
 && cp public/*.html public/*.css dist/public/ \
 && mkdir -p dist/node_modules/rrweb/dist \
 && cp node_modules/rrweb/dist/rrweb.min.js node_modules/rrweb/dist/rrweb.min.css dist/node_modules/rrweb/dist/

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./
ENV DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server.js"]
