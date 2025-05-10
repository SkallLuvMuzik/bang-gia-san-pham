const express = require('express');
const puppeteer = require('puppeteer');
const fs = require('fs');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Render không cho ghi file trong __dirname (read-only), nên dùng /tmp
const PRODUCTS_FILE = '/tmp/products.json';

function loadProducts() {
    if (!fs.existsSync(PRODUCTS_FILE)) return [];
    try {
        const data = fs.readFileSync(PRODUCTS_FILE, 'utf-8');
        return JSON.parse(data);
    } catch (error) {
        console.error("Error reading products file:", error);
        return [];
    }
}

function saveProducts(products) {
    try {
        fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2));
    } catch (error) {
        console.error("Error writing products file:", error);
        throw error;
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

const DEFAULT_TIMEOUT = 5000;

async function launchBrowser() {
    return puppeteer.launch({
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium',
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        headless: 'new'
    });
}

app.post('/add-product', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'Thiếu URL' });

    try {
        const browser = await launchBrowser();
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 20000 });

        await page.waitForSelector('h1.css-nlaxuc', { timeout: DEFAULT_TIMEOUT });
        const name = await page.$eval('h1.css-nlaxuc', el => el.innerText.trim());

        await page.waitForSelector('div.css-1f5a6jh', { timeout: DEFAULT_TIMEOUT });
        const skuBlock = await page.$eval('div.css-1f5a6jh', el => el.innerText);
        const sku = extractSKU(skuBlock);

        await page.waitForSelector('div.att-product-detail-latest-price', { timeout: DEFAULT_TIMEOUT });
        const priceText = await page.$eval('div.att-product-detail-latest-price', el => el.innerText.trim());

        await browser.close();

        const priceValue = parsePriceToNumber(priceText);
        const priceFormatted = formatPrice(priceValue);

        let products = loadProducts();
        const existingProduct = products.find(p => p.sku === sku);
        if (existingProduct) {
            return res.status(409).json({ error: `Sản phẩm đã tồn tại với SKU '${sku}'. Bạn có muốn cập nhật giá không?` });
        }

        const newProduct = {
            url, name, sku,
            prices: [{
                date: new Date().toISOString(),
                value: priceValue,
                formatted: priceFormatted
            }]
        };
        products.push(newProduct);
        saveProducts(products);
        res.status(201).json(newProduct);
    } catch (error) {
        console.error("Error adding product:", error);
        res.status(500).json({ error: 'Lỗi khi thêm sản phẩm: ' + error.message });
    }
});

app.get('/products', (req, res) => {
    const products = loadProducts();
    res.json(products);
});

app.post('/update-prices', async (req, res) => {
    let products = loadProducts();
    const browser = await launchBrowser();
    const page = await browser.newPage();
    const updated = [];

    for (const product of products) {
        try {
            await page.goto(product.url, { waitUntil: 'networkidle2', timeout: 20000 });
            await page.waitForSelector('div.att-product-detail-latest-price', { timeout: DEFAULT_TIMEOUT });
            const priceText = await page.$eval('div.att-product-detail-latest-price', el => el.innerText.trim());

            const priceValue = parsePriceToNumber(priceText);
            const priceFormatted = formatPrice(priceValue);

            product.prices.push({
                date: new Date().toISOString(),
                value: priceValue,
                formatted: priceFormatted
            });

            updated.push({ sku: product.sku, price: priceFormatted });
        } catch (err) {
            console.error("Error updating price for product:", product.sku, err);
            updated.push({ sku: product.sku, price: 'LỖI: ' + err.message });
        }
    }

    await browser.close();
    saveProducts(products);
    res.json(updated);
});

app.delete('/delete-product/:sku', (req, res) => {
    const { sku } = req.params;
    let products = loadProducts();
    const initialLength = products.length;
    products = products.filter(p => p.sku !== sku);
    if (products.length < initialLength) {
        saveProducts(products);
        res.json({ message: 'Đã xóa sản phẩm' });
    } else {
        res.status(404).json({ error: 'Không tìm thấy sản phẩm để xóa' });
    }
});

app.delete('/delete-all', (req, res) => {
    try {
        saveProducts([]);
        res.json({ message: 'Đã xóa toàn bộ sản phẩm' });
    } catch (error) {
        res.status(500).json({ error: "Failed to delete all products" });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`✅ Server đang chạy tại http://localhost:${PORT}`);
});
