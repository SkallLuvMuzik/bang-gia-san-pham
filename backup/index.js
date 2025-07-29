// index.js
const express = require('express');
const cors = require('cors');
const path = require('path');
const http = require('http'); // Import module http để tạo server
const { Server } = require('socket.io'); // Import Server từ socket.io

const app = express();
const server = http.createServer(app); // Tạo server HTTP từ ứng dụng Express
const io = new Server(server, {
    cors: {
        origin: "*", // Cho phép mọi nguồn gốc truy cập Socket.IO để đơn giản hóa việc phát triển
        methods: ["GET", "POST"] // Cho phép các phương thức HTTP cần thiết
    }
}); // Khởi tạo Socket.IO server với server HTTP

app.use(cors()); // Kích hoạt CORS cho các yêu cầu HTTP thông thường
app.use(express.json()); // Phân tích các yêu cầu với body dạng JSON
app.use(express.static('public')); // Phục vụ các tệp tĩnh từ thư mục 'public'

// Truyền instance 'io' (Socket.IO server) vào các tuyến đường sản phẩm
// Điều này cho phép các tuyến đường phát sự kiện WebSocket
const productRoutes = require('./routes/products')(io); 
app.use('/', productRoutes); // Sử dụng các tuyến đường sản phẩm

const PORT = process.env.PORT || 3000; // Định nghĩa cổng server
server.listen(PORT, () => { // Server lắng nghe trên cổng đã chỉ định
    console.log(`✅ Server chạy tại http://localhost:${PORT}`);
});

// Sự kiện khi có kết nối Socket.IO mới
io.on('connection', (socket) => {
    console.log('A user connected via WebSocket');

    // Sự kiện khi một client ngắt kết nối
    socket.on('disconnect', () => {
        console.log('User disconnected from WebSocket');
    });
});