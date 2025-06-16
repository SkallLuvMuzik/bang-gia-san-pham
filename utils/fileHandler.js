// utils/fileHandler.js
const fs = require('fs');
const path = require('path');
const fsp = fs.promises;

const PRODUCTS_FILE = path.join(__dirname, '..', 'products.json');

async function loadGroups() {
    try {
        if (!fs.existsSync(PRODUCTS_FILE)) {
            console.log(`products.json not found. Creating a new one.`);
            await fsp.writeFile(PRODUCTS_FILE, '[]', 'utf-8');
            return [];
        }

        const data = await fsp.readFile(PRODUCTS_FILE, 'utf-8');
        const groups = JSON.parse(data);
        // Làm sạch lastUpdated khỏi tất cả sản phẩm khi tải
        return groups.map(group => ({
            ...group,
            products: group.products.map(product => {
                const { lastUpdated, ...rest } = product;
                return rest;
            })
        }));
    } catch (error) {
        console.error(`Error reading products file:`, error);
        return [];
    }
}

async function saveGroups(groups) {
    try {
        await fsp.writeFile(PRODUCTS_FILE, JSON.stringify(groups, null, 2), 'utf-8');
        console.log(`✅ Products saved.`);
    } catch (error) {
        console.error(`Error writing products file:`, error);
        throw new Error('Failed to save product data.');
    }
}

module.exports = { loadGroups, saveGroups };