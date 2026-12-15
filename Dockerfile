FROM node:22-alpine

WORKDIR /app

# primero las dependencias para aprovechar la cache
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY public ./public

ENV NODE_ENV=production \
    PORT=3000 \
    TZ=America/Monterrey \
    DATA_FILE=/app/data/estante.json

RUN mkdir -p /app/data && chown -R node:node /app/data
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1

CMD ["node", "src/server.js"]
