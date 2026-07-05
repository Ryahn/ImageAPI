FROM node:20-slim

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci 2>/dev/null || npm install

COPY src ./src
COPY views ./views
COPY public ./public

RUN npm run build:css && npm prune --omit=dev

ENV NODE_ENV=production
ENV MEDIA_ROOT=/app/media
ENV PORT=3000

EXPOSE 3000

CMD ["node", "src/server/index.js"]
