FROM node:latest

# Cập nhật package lists và cài đặt các dependencies cần thiết
RUN apt-get update && apt-get install -yq \
    libgconf-2-4 \
    libatk1.0-0 \
    libatk-bridge-2.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libxrandr2 \
    fonts-liberation \
    libappindicator3-1 \
    xdg-utils \
&& rm -rf /var/lib/apt/lists/*

# Cài đặt Chromium
RUN apt-get update && apt-get install -y chromium

# Sao chép mã nguồn của bạn vào container
WORKDIR /app
COPY package*.json ./
RUN npm install

COPY . .

# Khai báo cổng mà ứng dụng của bạn sẽ chạy
EXPOSE 3000

# Lệnh để chạy ứng dụng của bạn
CMD ["node", "index.js"]