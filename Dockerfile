FROM node:22-alpine AS app
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY hardhat.config.js ./
COPY contracts ./contracts
COPY lib ./lib
COPY scripts ./scripts
COPY server ./server
RUN mkdir -p /app/data
EXPOSE 8545 3001

FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
EXPOSE 5173
CMD ["npx", "vite", "--host", "0.0.0.0"]
