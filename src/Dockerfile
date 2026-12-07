FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/app/data/procurement.sqlite
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv && rm -rf /var/lib/apt/lists/* \
  && python3 -m venv /opt/importer
ENV PYTHON_BIN=/opt/importer/bin/python
COPY importer/requirements.txt /tmp/requirements.txt
RUN /opt/importer/bin/pip install --no-cache-dir -r /tmp/requirements.txt
COPY --from=build /app/.output ./.output
COPY --from=build /app/node_modules/bcryptjs ./node_modules/bcryptjs
COPY --from=build /app/node_modules/zod ./node_modules/zod
COPY server/lib ./server/lib
COPY scripts ./scripts
COPY importer ./importer
RUN mkdir -p /app/data /app/logs && chown node:node /app/data /app/logs
USER node
EXPOSE 3000
CMD ["sh", "-c", "node scripts/operate.mjs init && unset ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD && exec node .output/server/index.mjs"]
