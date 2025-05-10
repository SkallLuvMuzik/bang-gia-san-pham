FROM node:18

# Cài đặt các dependencies cần thiết cho Chromium và Puppeteer
RUN apt-get update && apt-get install -yq \
    chromium \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libxrandr2 \
    fonts-liberation \
    libappindicator3-1 \
    xdg-utils \
    libasound2 \
    libnss3 \
    libxss1 \
    --no-install-recommends && \
    rm -rf /var/lib/apt/lists/*

# Thiết lập biến môi trường cho Puppeteer biết đường dẫn đến Chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV NODE_ENV=production

# Tạo thư mục làm việc và sao chép mã nguồn vào container
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .

# Mở port mà ứng dụng sẽ sử dụng (trùng với Render variable PORT=3000)
EXPOSE 3000

# Lệnh chạy ứng dụng
CMD ["node", "index.js"]
