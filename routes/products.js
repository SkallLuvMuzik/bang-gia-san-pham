// routes/products.js
const express = require('express');

// module.exports bây giờ là một hàm nhận 'io' làm đối số
module.exports = (io) => { 
    const router = express.Router(); // Tạo một đối tượng router mới

    const { loadGroups, saveGroups } = require('../utils/fileHandler');
    const { extractSKU, parsePriceToNumber, formatPrice } = require('../utils/priceUtils');
    const { launchBrowser } = require('../utils/browser');
    
    // Truyền 'io' vào hàm updateAllPrices khi import
    const { updateAllPrices } = require('../services/updatePrices')(io); 

    const DEFAULT_TIMEOUT = 5000; // Thời gian chờ mặc định cho selector

    // Hàm trợ giúp để kiểm tra SKU đã tồn tại chưa
    async function isSkuExists(skuToCheck) {
        const groups = await loadGroups();
        for (const group of groups) {
            if (group.products.some(p => p.sku === skuToCheck)) {
                return true;
            }
        }
        return false;
    }

    // Hàm chờ selector với cơ chế thử lại
    async function waitForSelectorSafe(page, selector, timeout = DEFAULT_TIMEOUT, retryCount = 3) {
        for (let i = 0; i <= retryCount; i++) {
            try {
                const element = await page.waitForSelector(selector, { timeout });
                if (element) return element;
            } catch (err) {
                console.warn(`❗️Lần ${i + 1} không tìm thấy ${selector}.`);
                if (i < retryCount) {
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            }
        }
        console.error(`❌ Không tìm thấy selector ${selector} sau ${retryCount + 1} lần thử.`);
        return null;
    }

    // POST /add-product: Tuyến đường để thêm sản phẩm mới
    router.post('/add-product', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'Thiếu URL sản phẩm.' });

    let browser;
    try {
        browser = await launchBrowser(); // Khởi chạy trình duyệt Puppeteer
        const page = await browser.newPage(); // Tạo một trang mới
        // Đặt User-Agent để giả lập trình duyệt thật, tránh bị phát hiện bot
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.0.0 Safari/537.36');
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

        // Chờ đợi 2 giây để đảm bảo tất cả nội dung đã load
        await new Promise(resolve => setTimeout(resolve, 2000));

        // Scrape dữ liệu sản phẩm
        const productNameElement = await waitForSelectorSafe(page, '.css-nlaxuc', DEFAULT_TIMEOUT, 3);
        const productPriceElement = await waitForSelectorSafe(page, '.att-product-detail-latest-price', DEFAULT_TIMEOUT, 3);
        const productSKUElement = await waitForSelectorSafe(page, '.css-1f5a6jh', DEFAULT_TIMEOUT, 3);

        let productName = productNameElement ? await productNameElement.evaluate(el => el.textContent.trim()) : 'Không xác định';
        let productPriceText = productPriceElement ? await productPriceElement.evaluate(el => el.textContent.trim()) : '0₫';
        let productSKUText = productSKUElement ? await productSKUElement.evaluate(el => el.textContent.trim()) : 'UNKNOWN';
        let productSKU = 'UNKNOWN';
            // Trích xuất SKU từ text (lấy phần sau "SKU: ")
        const skuMatch = productSKUText.match(/SKU:\s*(\d+)/);
        if (skuMatch && skuMatch[1]) {
                productSKU = skuMatch[1];
            }

        // Cập nhật: Kiểm tra SKU đã tồn tại trước khi thêm
        if (productSKU !== 'UNKNOWN' && await isSkuExists(productSKU)) {
            console.log(`Cảnh báo: Sản phẩm với SKU ${productSKU} đã tồn tại.`);
            return res.status(409).json({ error: `Sản phẩm với SKU "${productSKU}" đã tồn tại.` });
        }

        const productPrice = parsePriceToNumber(productPriceText);

        const newProduct = {
            sku: productSKU,
            name: productName,
            currentPrice: isNaN(productPrice) ? 0 : productPrice, // Đảm bảo luôn là số
            oldPrice: isNaN(productPrice) ? 0 : productPrice,    // Đảm bảo luôn là số
            priceDifference: 0,
            priceDirection: 'same',
            url: url,
            lastUpdated: new Date().toISOString()
        };

        let groups = await loadGroups();
        if (groups.length === 0) {
            groups.push({ id: `group-${Date.now()}`, name: 'Mặc định', products: [] });
        }
        groups[0].products.unshift(newProduct); // Thêm vào đầu nhóm đầu tiên

        await saveGroups(groups);
        res.status(201).json({ message: 'Đã thêm sản phẩm thành công!', product: newProduct });

    } catch (error) {
        console.error('Lỗi khi thêm sản phẩm:', error);
        res.status(500).json({ error: 'Failed to add product: ' + error.message });
    } finally {
        if (browser) await browser.close();
    }
});

    // GET /products: Tuyến đường để lấy tất cả các nhóm sản phẩm và sản phẩm của chúng
    router.get('/products', async (req, res) => {
        try {
            const groups = await loadGroups();
            res.json(groups);
        } catch (error) {
            console.error('Lỗi khi tải sản phẩm:', error);
            res.status(500).json({ error: 'Failed to load products.' });
        }
    });

    // POST /save-products: Tuyến đường để lưu cấu trúc các nhóm sản phẩm và sản phẩm (sau khi kéo thả)
    router.post('/save-products', async (req, res) => {
        try {
            const groups = req.body;
            await saveGroups(groups);
            res.json({ message: 'Đã lưu cấu trúc nhóm sản phẩm thành công.' });
        } catch (error) {
            console.error('Lỗi khi lưu cấu trúc nhóm sản phẩm:', error);
            res.status(500).json({ error: 'Failed to save product groups.' });
        }
    });

    // POST /update-prices: Tuyến đường để yêu cầu cập nhật giá của tất cả sản phẩm
    router.post('/update-prices', async (req, res) => {
        try {
            // Không cần chờ hàm này hoàn thành, nó sẽ xử lý bất đồng bộ
            updateAllPrices(); 
            res.json({ message: 'Bắt đầu cập nhật giá sản phẩm.' });
        } catch (error) {
            console.error('Lỗi khi cập nhật giá:', error);
            res.status(500).json({ error: 'Failed to update prices: ' + error.message });
        }
    });

    // DELETE /delete-product/:sku: Tuyến đường để xóa một sản phẩm cụ thể
    router.delete('/delete-product/:sku', async (req, res) => {
        const { sku } = req.params;
        let groups = await loadGroups();
        let deleted = false;

        groups.forEach(group => {
            const initialLength = group.products.length;
            group.products = group.products.filter(p => p.sku !== sku);
            if (group.products.length < initialLength) deleted = true;
        });

        if (deleted) {
            await saveGroups(groups);
            res.json({ message: `Đã xóa sản phẩm với SKU: ${sku}.` });
        } else {
            res.status(404).json({ error: `Không tìm thấy sản phẩm với SKU: ${sku}.` });
        }
    });

    // DELETE /delete-all: Tuyến đường để xóa tất cả sản phẩm
    router.delete('/delete-all', async (req, res) => {
        try {
            let groups = await loadGroups();
            groups.forEach(g => g.products = []); // Xóa tất cả sản phẩm khỏi các nhóm
            await saveGroups(groups);
            res.json({ message: 'Đã xóa toàn bộ sản phẩm.' });
        } catch (error) {
            console.error('Lỗi khi xóa tất cả sản phẩm:', error);
            res.status(500).json({ error: 'Failed to delete all products.' });
        }
    });

    return router;
};