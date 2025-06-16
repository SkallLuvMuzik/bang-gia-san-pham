// services/updatePrices.js
const { loadGroups, saveGroups } = require('../utils/fileHandler');
const { parsePriceToNumber, formatPrice } = require('../utils/priceUtils');
const { launchBrowser } = require('../utils/browser');

// Import waitForSelectorSafe từ products.js (cần điều chỉnh đường dẫn)
const { waitForSelectorSafe } = require('../routes/products'); // Điều này cần được kiểm tra lại

const DEFAULT_TIMEOUT = 15000; // Tăng timeout mặc định lên 15 giây để xử lý các trang chậm

// module.exports bây giờ là một hàm nhận 'io' làm đối số
module.exports = (io) => { 
    // Hàm chính để cập nhật giá của tất cả sản phẩm
    async function updateAllPrices() {
        let groups = await loadGroups(); // Tải tất cả các nhóm sản phẩm hiện có
        let browser;
        const updatedProductsList = []; // Danh sách các sản phẩm đã được cập nhật hoặc có lỗi

        try {
            browser = await launchBrowser(); // Khởi chạy trình duyệt Puppeteer
            const page = await browser.newPage(); // Tạo một trang mới
            // Đặt User-Agent để giả lập trình duyệt thật
            await page.setUserAgent('Mozilla/50 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');

            // Lặp qua từng nhóm sản phẩm
            for (const group of groups) {
                // Lặp qua từng sản phẩm trong mỗi nhóm
                for (const product of group.products) {
                    // Gửi thông báo đến client qua Socket.IO về sản phẩm đang được cập nhật
                    io.emit('priceUpdateStatus', {
                        message: `Đang cập nhật: ${product.name} (${product.sku})`,
                        type: 'info' // Loại thông báo: thông tin
                    });

                    let productUpdateError = null; // Biến để lưu trữ lỗi cụ thể của sản phẩm

                    try {
                        // Điều hướng đến URL của sản phẩm
                        await page.goto(product.url, {
                            waitUntil: 'domcontentloaded', // Chờ cho đến khi DOM được tải đầy đủ
                            timeout: 180000 // Tăng timeout lên 3 phút để xử lý trang lớn/chậm
                        });

                        // Thêm chờ ít nhất 1 giây để trang tải đầy đủ nội dung JavaScript động
                        await new Promise(resolve => setTimeout(resolve, 1000)); 

                        let newName = product.name; // Giữ tên cũ nếu không tìm thấy tên mới
                        // Cố gắng lấy tên sản phẩm từ selector chính
                        const nameElement = await waitForSelectorSafe(page, 'h1.css-nlaxuc', DEFAULT_TIMEOUT);
                        if (nameElement) {
                            newName = await nameElement.evaluate(el => el.innerText.trim());
                        } else {
                            // Thử selector dự phòng nếu không tìm thấy
                            const fallbackNameElement = await waitForSelectorSafe(page, 'h3.css-nlaxuc', DEFAULT_TIMEOUT);
                            if (fallbackNameElement) {
                                newName = await fallbackNameElement.evaluate(el => el.innerText.trim());
                            } else {
                                productUpdateError = 'Không thể tìm thấy tên sản phẩm.';
                            }
                        }

                        let newPriceText = "0₫"; // Mặc định là 0₫ nếu không tìm thấy giá
                        let priceElement = null; // Khởi tạo priceElement là null

                        // Cố gắng lấy giá sản phẩm với selector mới và chính xác hơn
                        priceElement = await waitForSelectorSafe(page, 'div.att-product-detail-latest-price.css-roachw', DEFAULT_TIMEOUT);
                        
                        if (priceElement) {
                            newPriceText = await priceElement.evaluate(el => el.innerText);
                        } else {
                            // Nếu không tìm thấy giá bằng bất kỳ selector nào
                            productUpdateError = productUpdateError ? `${productUpdateError} & Không thể tìm thấy giá sản phẩm.` : 'Không thể tìm thấy giá sản phẩm.';
                        }

                        // Nếu có lỗi trong quá trình lấy tên hoặc giá, ném lỗi để vào catch block chính
                        if (productUpdateError) {
                            throw new Error(productUpdateError); 
                        }

                        const newPriceValue = parsePriceToNumber(newPriceText); // Chuyển đổi giá mới sang dạng số
                        const oldPriceValue = product.currentPriceValue || 0; // Lấy giá cũ (hoặc 0 nếu không có)

                        const priceDifference = oldPriceValue !== null ? newPriceValue - oldPriceValue : 0;
                        // Định dạng chênh lệch giá
                        const differenceFormatted = priceDifference !== 0 ? formatPrice(Math.abs(priceDifference)) : '0₫';
                        // Xác định trạng thái chênh lệch giá
                        const differenceStatus = priceDifference > 0 ? 'up' : (priceDifference < 0 ? 'down' : 'same');

                        // Cập nhật thông tin sản phẩm trong bộ nhớ (dữ liệu phía server)
                        product.name = newName;
                        product.oldPriceValue = oldPriceValue; // Cập nhật giá cũ trước khi đặt giá mới
                        product.currentPriceValue = newPriceValue;
                        product.error = null; // Xóa trạng thái lỗi nếu cập nhật thành công

                        // Gửi thông báo cập nhật giá của sản phẩm này về client qua Socket.IO (loại bỏ lastUpdated)
                        io.emit('priceUpdated', {
                            sku: product.sku,
                            name: newName,
                            currentPrice: formatPrice(newPriceValue),
                            currentPriceValue: newPriceValue,
                            oldPriceValue: oldPriceValue,
                            priceDifference: differenceFormatted,
                            differenceStatus: differenceStatus,
                            error: null // Không có lỗi
                        });

                    } catch (err) {
                        // Xử lý lỗi nếu việc cập nhật giá cho sản phẩm này thất bại
                        const errorMessage = productUpdateError || `Lỗi cập nhật: ${err.message} (URL: ${product.url})`;
                        console.error(`Lỗi cập nhật SKU: ${product.sku} - URL: ${product.url} - Chi tiết: ${errorMessage}`);
                        // Cập nhật trạng thái lỗi cho sản phẩm trong bộ nhớ (loại bỏ lastUpdated)
                        product.error = errorMessage;

                        // Gửi thông báo lỗi đến client cho sản phẩm cụ thể này
                        io.emit('priceUpdated', {
                            sku: product.sku,
                            name: product.name, // Giữ nguyên tên cũ
                            currentPrice: product.currentPriceValue ? formatPrice(product.currentPriceValue) : 'N/A',
                            currentPriceValue: product.currentPriceValue,
                            oldPriceValue: product.oldPriceValue,
                            priceDifference: '0₫',
                            differenceStatus: 'error', // Đánh dấu trạng thái lỗi
                            error: product.error // Chi tiết lỗi
                        });
                        // Thêm sản phẩm vào danh sách lỗi để frontend có thể hiển thị
                        updatedProductsList.push({
                            sku: product.sku,
                            error: product.error
                        });
                    }
                }
            }

            await saveGroups(groups); // Lưu các nhóm sản phẩm sau khi tất cả đã được cập nhật
            // Gửi thông báo hoàn thành cập nhật đến client
            io.emit('priceUpdateStatus', {
                message: `Đã hoàn tất cập nhật giá cho tất cả sản phẩm.`,
                type: 'success' // Loại thông báo: thành công
            });
            return updatedProductsList; // Trả về danh sách các sản phẩm đã được cập nhật (bao gồm cả lỗi)

        } catch (error) {
            // Xử lý lỗi tổng quát nếu có vấn đề nghiêm trọng trong quá trình cập nhật
            console.error("❌ Tổng lỗi khi cập nhật giá:", error);
            // Gửi thông báo lỗi tổng quát đến client
            io.emit('priceUpdateStatus', {
                message: `Có lỗi xảy ra trong quá trình cập nhật giá: ${error.message}`,
                type: 'error' // Loại thông báo: lỗi
            });
            throw error;

        } finally {
            if (browser) await browser.close(); // Đảm bảo đóng trình duyệt Puppeteer trong mọi trường hợp
        }
    }

    return { updateAllPrices }; // Trả về hàm updateAllPrices
};