FROM node:24-alpine AS web-build
WORKDIR /web
COPY apps/web/package*.json ./
RUN npm ci
COPY apps/web/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
COPY apps/api/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home app
COPY --chown=app:app apps/api/ ./
COPY --from=web-build --chown=app:app /web/dist ./static
RUN chmod +x /app/start.sh
ENV FRONTEND_DIST_DIR=/app/static
USER app
EXPOSE 8000
CMD ["/app/start.sh"]
