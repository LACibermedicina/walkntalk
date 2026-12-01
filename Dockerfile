# Walk n' Talk · imagem de produção
# Estágio 1: instala as bibliotecas do front-end, gera public/ e roda os testes
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run vendor && npm run build && npm test

# Estágio 2: só o servidor (sem dependências npm) e os arquivos públicos
FROM node:22-alpine
ARG WNT_COMMIT=""
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data WNT_COMMIT=$WNT_COMMIT
WORKDIR /app
COPY --from=build /src/server.js /src/personas.js /src/package.json ./
COPY --from=build /src/lib ./lib
COPY --from=build /src/public ./public
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3601
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- "http://127.0.0.1:${PORT:-3601}/healthz" >/dev/null || exit 1
CMD ["node", "server.js"]
