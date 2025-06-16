function extractSKU(text) {
    const match = text.match(/SKU:\s*(\d+)/);
    return match ? match[1] : 'UNKNOWN';
}

// Sửa lỗi: Đảm bảo luôn trả về một số (hoặc 0)
function parsePriceToNumber(priceString) {
    // Xóa tất cả các ký tự không phải số và dấu phẩy/chấm phân cách hàng nghìn,
    // sau đó chuyển đổi thành số nguyên.
    // Ví dụ: "12.000₫" -> "12000", "12,000đ" -> "12000"
    const parsedValue = parseInt(priceString.replace(/[₫đ.,]/g, ''), 10);
    return isNaN(parsedValue) ? 0 : parsedValue; // Trả về 0 nếu không phải là số
}

function formatPrice(value) {
    // Định dạng số sang chuỗi tiền tệ Việt Nam
    return value.toLocaleString('vi-VN') + '₫';
}

module.exports = { extractSKU, parsePriceToNumber, formatPrice };