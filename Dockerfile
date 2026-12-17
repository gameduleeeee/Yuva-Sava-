FROM oven/bun:1-alpine

WORKDIR /app

# Bağımlılıkları önce kopyala (önbellek için)
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Uygulama dosyaları
COPY . .

# Render, PORT değişkenini verir; sunucu 0.0.0.0 üzerinde dinlemeli
ENV HOST=0.0.0.0
EXPOSE 3000

CMD ["bun", "run", "server/index.ts"]