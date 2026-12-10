# Asterisk bookmark manager - zero-dependency Node server
FROM node:22-alpine

WORKDIR /app
COPY . .

# Bookmark data lives outside the image (mounted volume)
ENV PORT=8666 \
    DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 8666
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s \
    CMD wget -qO- http://127.0.0.1:8666/api/health || exit 1

CMD ["node", "simple-server.js"]
