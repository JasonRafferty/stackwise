FROM node:24-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
# Codex needs system CA certificates to reach OpenAI (Node bundles its own, Codex doesn't)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm i --no-save tsx && npm i -g @openai/codex
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
ENV NODE_ENV=production PORT=80 DB_PATH=/data/stackwise.db
VOLUME /data
EXPOSE 80
CMD ["npx", "tsx", "server/index.ts"]
