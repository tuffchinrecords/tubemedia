# Tube Media — a small static server with a live flight-data proxy.
# Cloudflare Pages keeps serving the static site plus functions/api/flights.js;
# this image is what FreeMilk's preview (and any Docker host / Cloud Run) runs,
# so /api/flights works there too — no demo aircraft.
FROM node:22-slim
WORKDIR /app
COPY . .
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server.mjs"]
