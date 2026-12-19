# docker build --target core -t contrata-core .
# docker build --target web  -t contrata-web  .
FROM node:22-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/messaging/package.json packages/messaging/
COPY apps/core/package.json apps/core/
COPY apps/payments/package.json apps/payments/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
RUN NEXT_STANDALONE=1 npm run build

# API e worker. O pacote gerado já contém as dependências, então não há node_modules aqui.
FROM node:22-slim AS core
WORKDIR /app
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /etc/ssl/rds.pem
ENV NODE_ENV=production NODE_EXTRA_CA_CERTS=/etc/ssl/rds.pem NODE_OPTIONS=--enable-source-maps
COPY --from=build /repo/apps/core/dist ./
USER node
CMD ["node", "server.js"]

FROM node:22-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]
