FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt \
    && useradd --create-home quota && mkdir -p /app/data && chown -R quota /app
COPY backend backend
COPY index.html app.js logic.js styles.css manifest.webmanifest icon.svg sw.js ./
USER quota
ENV QUOTAWATCH_HOST=0.0.0.0 QUOTAWATCH_PORT=8000 QUOTAWATCH_DB=/app/data/quota-watch.db
EXPOSE 8000
CMD ["python", "-m", "backend.app"]
