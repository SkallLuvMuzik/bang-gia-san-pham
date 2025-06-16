const express = require('express');
const puppeteer = require('puppeteer');
const fs = require('fs');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const PRODUCTS_FILE = path.join(__dirname, 'products.json');
const fsp = fs.promises;

async function loadGroups() {
    try {
        if (!fs.existsSync(PRODUCTS_FILE)) {
            console.log(`products.json not found at ${PRODUCTS_FILE}. Creating a new one with empty array.`);
            await fsp.writeFile(PRODUCTS_FILE, '[]', 'utf-8');
            return [];
        }

        const data = await fsp.readFile(PRODUCTS_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (error) {
        console.error(`Error reading products file from ${PRODUCTS_FILE}:`, error);
        return [];
    }
}

async function saveGroups(groups) {
    try {
        await fsp.writeFile(PRODUCTS_FILE, JSON.stringify(groups, null, 2), 'utf-8');
        console.log(`Products groups saved successfully to ${PRODUCTS_FILE}.`);
    } catch (error) {
        console.error(`Error writing products file to ${PRODUCTS_FILE}:`, error);
        throw new Error('Failed to save product data.');
    }
}

function extractSKU(text) {
    const match = text.match(/SKU:\s*(\d+)/);
    return match ? match[1] : 'UNKNOWN';
}

function parsePriceToNumber(priceString) {
    return parseInt(priceString.replace(/[₫.]/g, ''), 10);
}

function formatPrice(value) {
    return value.toLocaleString('vi-VN') + '₫';
}

const DEFAULT_TIMEOUT = 5000; // 5 seconds for selector waits

async function launchBrowser() {
    return puppeteer.launch({
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-gpu',
            '--disable-dev-shm-usage',
            '--disable-features=site-per-process',
            '--disable-web-security',
            '--incognito'
        ],
        headless: 'new'
    });
}

// --- API Endpoints ---

// POST /add-product: Thêm một sản phẩm mới
app.post('/add-product', async (req, res) => {
    const { url } = req.body;
    if (!url) {
        return res.status(400).json({ error: 'Thiếu URL sản phẩm.' });
    }

    let browser;
    try {
        browser = await launchBrowser();
        const page = await browser.newPage();
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36');
        
        // Timeout 60s và waitUntil: 'domcontentloaded' cho add-product (giữ nguyên)
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }); 

        await page.waitForSelector('h1.css-nlaxuc', { timeout: DEFAULT_TIMEOUT });
        const name = await page.$eval('h1.css-nlaxuc', el => el.innerText.trim());

        await page.waitForSelector('div.css-1f5a6jh', { timeout: DEFAULT_TIMEOUT });
        const skuBlock = await page.$eval('div.css-1f5a6jh', el => el.innerText);
        const sku = extractSKU(skuBlock);

        await page.waitForSelector('div.att-product-detail-latest-price', { timeout: DEFAULT_TIMEOUT });
        const priceText = await page.$eval('div.att-product-detail-latest-price', el => el.innerText.trim());

        const priceValue = parsePriceToNumber(priceText);
        const priceFormatted = formatPrice(priceValue);

        let groups = await loadGroups();

        const productExists = groups.some(g => g.products.some(p => p.sku === sku));
        if (productExists) {
            return res.status(409).json({ error: `Sản phẩm đã tồn tại với SKU '${sku}'.` });
        }

        const newProduct = {
            url, name, sku,
            prices: [{
                date: new Date().toISOString(),
                value: priceValue,
                formatted: priceFormatted
            }]
        };

        let uncategorizedGroup = groups.find(g => g.group === 'Chưa phân loại');
        if (!uncategorizedGroup) {
            uncategorizedGroup = { group: 'Chưa phân loại', products: [] };
            groups.unshift(uncategorizedGroup);
        }
        uncategorizedGroup.products.unshift(newProduct);

        await saveGroups(groups);
        res.status(201).json(newProduct);

    } catch (error) {
        console.error("Error adding product:", error);
        res.status(500).json({ error: 'Lỗi khi thêm sản phẩm: ' + error.message });
    } finally {
        if (browser) {
            await browser.close();
        }
    }
});

// GET /products: Trả về tất cả sản phẩm đã được nhóm
app.get('/products', async (req, res) => {
    try {
        const groups = await loadGroups();
        res.json(groups);
    } catch (error) {
        console.error('Failed to get product groups:', error);
        res.status(500).json({ error: 'Failed to load product groups.' });
    }
});

// POST /save-products: Endpoint để frontend gửi toàn bộ cấu trúc nhóm và sản phẩm đã thay đổi
app.post('/save-products', async (req, res) => {
    const updatedGroups = req.body;
    if (!Array.isArray(updatedGroups)) {
        return res.status(400).json({ error: 'Dữ liệu nhóm không hợp lệ (phải là mảng).' });
    }
    const isValid = updatedGroups.every(group =>
        typeof group === 'object' &&
        typeof group.group === 'string' &&
        Array.isArray(group.products)
    );
    if (!isValid) {
        return res.status(400).json({ error: 'Cấu trúc dữ liệu nhóm không hợp lệ.' });
    }

    try {
        await saveGroups(updatedGroups);
        res.json({ message: 'Đã lưu cấu trúc nhóm sản phẩm thành công.' });
    } catch (err) {
        console.error("Error saving product groups:", err);
        res.status(500).json({ error: 'Lỗi khi lưu cấu trúc nhóm sản phẩm: ' + err.message });
    }
});

// POST /update-prices: Cập nhật giá của tất cả sản phẩm
app.post('/update-prices', async (req, res) => {
    let groups = await loadGroups();
    let browser;
    try {
        browser = await launchBrowser();
        const page = await browser.newPage();
        const updatedProductsList = [];

        for (const group of groups) {
            for (const product of group.products) {
                try {
                    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36');
                    
                    // === THAY ĐỔI QUAN TRỌNG TẠI ĐÂY ===
                    // Tăng timeout lên 120 giây và đổi waitUntil sang 'domcontentloaded'
                    await page.goto(product.url, { waitUntil: 'domcontentloaded', timeout: 120000 });

                    await page.waitForSelector('div.att-product-detail-latest-price', { timeout: DEFAULT_TIMEOUT });
                    const priceText = await page.$eval('div.att-product-detail-latest-price', el => el.innerText.trim());

                    const newPriceValue = parsePriceToNumber(priceText);
                    const newPriceFormatted = formatPrice(newPriceValue);

                    // --- Bắt đầu thay đổi cho tính năng 2 ---
                    // Thêm giá mới vào lịch sử giá
                    product.prices.push({
                        date: new Date().toISOString(),
                        value: newPriceValue,
                        formatted: newPriceFormatted
                    });

                    // Giới hạn chỉ giữ lại 3 lần cập nhật giá gần nhất
                    if (product.prices.length > 3) {
                        product.prices = product.prices.slice(-3);
                    }
                    // --- Kết thúc thay đổi cho tính năng 2 ---

                    await page.waitForSelector('h1.css-nlaxuc', { timeout: DEFAULT_TIMEOUT });
                    const newName = await page.$eval('h1.css-nlaxuc', el => el.innerText.trim());
                    product.name = newName;

                    // Đối với frontend, chúng ta sẽ cần thêm thông tin về giá cũ
                    const oldPriceValue = product.prices.length > 1 ? product.prices[product.prices.length - 2].value : null;
                    const priceDifference = oldPriceValue !== null ? newPriceValue - oldPriceValue : 0;
                    const differenceFormatted = priceDifference !== 0 ? formatPrice(Math.abs(priceDifference)) : '0₫';
                    const differenceStatus = priceDifference > 0 ? 'up' : (priceDifference < 0 ? 'down' : 'same');

                    updatedProductsList.push({
                        sku: product.sku,
                        name: newName,
                        currentPrice: newPriceFormatted,
                        currentPriceValue: newPriceValue,
                        oldPriceValue: oldPriceValue,
                        priceDifference: differenceFormatted,
                        differenceStatus: differenceStatus
                    });

                } catch (err) {
                    console.error(`Error updating price for product SKU: ${product.sku}, URL: ${product.url}`, err.message);
                    updatedProductsList.push({ sku: product.sku, error: 'LỖI CẬP NHẬT: ' + err.message + ' (URL: ' + product.url + ')' });
                }
            }
        }
        await saveGroups(groups);
        res.json(updatedProductsList);
    } catch (error) {
        console.error("Error during price update process:", error);
        res.status(500).json({ error: 'Lỗi trong quá trình cập nhật giá: ' + error.message });
    } finally {
        if (browser) await browser.close();
    }
});

// DELETE /delete-product/:sku: Xóa một sản phẩm theo SKU
app.delete('/delete-product/:sku', async (req, res) => {
    const { sku } = req.params;
    let groups = await loadGroups();
    let deleted = false;

    groups.forEach(group => {
        const initialLength = group.products.length;
        group.products = group.products.filter(p => p.sku !== sku);
        if (group.products.length < initialLength) {
            deleted = true;
        }
    });

    if (deleted) {
        await saveGroups(groups);
        res.json({ message: `Đã xóa sản phẩm với SKU: ${sku}.` });
    } else {
        res.status(404).json({ error: `Không tìm thấy sản phẩm với SKU: ${sku} để xóa.` });
    }
});

// DELETE /delete-all: Xóa tất cả sản phẩm (giữ nguyên nhóm nhưng làm rỗng chúng)
app.delete('/delete-all', async (req, res) => {
    try {
        let groups = await loadGroups();
        groups.forEach(group => group.products = []);
        await saveGroups(groups);
        res.json({ message: 'Đã xóa toàn bộ sản phẩm khỏi tất cả các nhóm.' });
    } catch (error) {
        console.error("Failed to delete all products:", error);
        res.status(500).json({ error: "Failed to delete all products." });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`✅ Server đang chạy tại http://localhost:${PORT}`);
});