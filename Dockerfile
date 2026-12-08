# Security Patrol Trans Banyumas - production image (Fly.io)
FROM node:20-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:20-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY server ./server
COPY public ./public
COPY index.html ./
# /data is the Fly volume mount (SQLite database + uploaded photos).
RUN mkdir -p /data/uploads
EXPOSE 3000
CMD ["node", "server/server.js"]
