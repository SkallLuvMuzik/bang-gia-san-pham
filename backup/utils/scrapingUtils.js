// utils/scrapingUtils.js

const DEFAULT_TIMEOUT = 5000; // Thời gian chờ mặc định cho selector (có thể điều chỉnh)

/**
 * Hàm chờ selector với cơ chế thử lại để đảm bảo tính ổn định khi scraping.
 * Nó sẽ thử tìm kiếm selector nhiều lần trước khi từ bỏ.
 * @param {object} page - Đối tượng trang Puppeteer/Playwright.
 * @param {string} selector - Selector CSS của phần tử cần tìm.
 * @param {number} timeout - Thời gian chờ tối đa cho mỗi lần thử (mặc định 5000ms).
 * @param {number} retryCount - Số lần thử lại nếu không tìm thấy selector (mặc định 3).
 * @returns {Promise<object|null>} Đối tượng ElementHandle nếu tìm thấy, ngược lại là null.
 */
async function waitForSelectorSafe(page, selector, timeout = DEFAULT_TIMEOUT, retryCount = 3) {
    for (let i = 0; i <= retryCount; i++) {
        try {
            const element = await page.waitForSelector(selector, { timeout });
            if (element) return element;
        } catch (err) {
            console.warn(`❗️Lần ${i + 1} không tìm thấy ${selector}.`);
            if (i < retryCount) {
                // Đợi một chút trước khi thử lại
                await new Promise(resolve => setTimeout(resolve, 2000)); 
            }
        }
    }
    console.error(`❌ Không tìm thấy selector ${selector} sau ${retryCount + 1} lần thử.`);
    return null;
}

module.exports = {
    waitForSelectorSafe
};