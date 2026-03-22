FROM node:20-slim

WORKDIR /app

RUN npm install -g pnpm@8.10.0

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

RUN pnpm install @metagptx/web-sdk@latest

COPY . .

EXPOSE 3000

CMD ["pnpm", "dev", "--host", "0.0.0.0", "--port", "3000"]
