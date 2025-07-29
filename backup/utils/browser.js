const puppeteer = require('puppeteer');

async function launchBrowser(options = {}) {
    // Các đối số (arguments) thường dùng để tránh phát hiện bot và cải thiện hiệu suất
    const defaultArgs = [
        '--no-sandbox', // Rất quan trọng khi chạy trên môi trường Linux
        '--disable-setuid-sandbox',
        '--disable-gpu', // Tắt tăng tốc GPU, hữu ích trên một số môi trường
        '--disable-dev-shm-usage', // Giải pháp cho lỗi bộ nhớ trên Docker/Linux
        '--disable-features=site-per-process', // Có thể cải thiện ổn định
        '--disable-web-security', // Cẩn thận khi dùng, thường không cần thiết cho scraping cơ bản
        '--incognito', // Chế độ ẩn danh
        '--lang=en-US,en;q=0.9', // Đặt ngôn ngữ để giả lập trình duyệt thật
        '--disable-infobars', // Tắt thanh thông tin "Chrome is being controlled by automated test software"
        '--window-size=1920,1080', // Đặt kích thước cửa sổ để giả lập màn hình thông thường
        // Cân nhắc thêm --single-process nếu gặp vấn đề về bộ nhớ, nhưng có thể kém ổn định
    ];

    // Thêm các plugin stealth để tránh bị phát hiện bot
    // Lưu ý: Để sử dụng puppeteer-extra và puppeteer-extra-plugin-stealth,
    // bạn cần cài đặt chúng: npm install puppeteer-extra puppeteer-extra-plugin-stealth
    const puppeteerExtra = require('puppeteer-extra');
    const StealthPlugin = require('puppeteer-extra-plugin-stealth');
    puppeteerExtra.use(StealthPlugin());

    const browser = await puppeteerExtra.launch({
        args: defaultArgs,
        headless: options.headless !== undefined ? options.headless : 'new', // Cho phép truyền headless từ bên ngoài (ví dụ: để debug)
        // executablePath: '/usr/bin/google-chrome', // Nếu bạn cần chỉ định đường dẫn Chrome/Chromium cụ thể
        // ignoreHTTPSErrors: true, // Nếu gặp lỗi SSL
        // dumpio: true, // Để xem output từ trình duyệt (hữu ích cho debug)
    });

    return browser;
}

module.exports = { launchBrowser };