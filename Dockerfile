FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm i --no-save tsx
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
ENV NODE_ENV=production PORT=80 DB_PATH=/data/stackwise.db
VOLUME /data
EXPOSE 80
CMD ["npx", "tsx", "server/index.ts"]
