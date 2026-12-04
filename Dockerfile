FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci && npm run build
# Notes live in SQLite under /data (mount a persistent volume there).
ENV NODE_ENV=production PORT=3000 MYNOTE_DB=/data/mynote.sqlite
RUN mkdir -p /data && chown -R node:node /data
USER node
EXPOSE 3000
CMD ["npm", "run", "serve"]
