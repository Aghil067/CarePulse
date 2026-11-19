FROM node:22-bookworm-slim AS javascript
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --include=dev
COPY frontend/ ./
ENV VITE_CAREPULSE_HOSTED_DEMO=true
RUN npm run build

WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev

FROM python:3.12-slim-bookworm
ENV NODE_ENV=production \
    CAREPULSE_HOST=0.0.0.0 \
    CAREPULSE_FRONTEND_DIR=/app/frontend/dist \
    CAREPULSE_DATA_DIR=/app/data \
    OPENCV_IO_MAX_IMAGE_PIXELS=8000000 \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY --from=javascript /usr/local/bin/node /usr/local/bin/node
COPY --from=javascript /app/frontend/dist ./frontend/dist
COPY --from=javascript /app/backend/node_modules ./backend/node_modules
COPY backend/src ./backend/src
COPY ai-service/requirements.txt ./ai-service/requirements.txt
RUN sed -i 's/^opencv-python>=/opencv-python-headless>=/' ai-service/requirements.txt \
    && pip install --no-cache-dir -r ai-service/requirements.txt \
    && groupadd --system carepulse \
    && useradd --system --gid carepulse carepulse \
    && install -d -o carepulse -g carepulse /app/data
COPY ai-service/app ./ai-service/app
COPY start_hosted.sh ./start_hosted.sh
USER carepulse
EXPOSE 10000
CMD ["bash", "/app/start_hosted.sh"]
