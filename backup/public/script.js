// script.js
let currentProductGroups = [];
let moveMode = false;
let currentFilterQuery = '';
let sortableGroupInstance = null;
let notificationTimeout = null; // Biến để quản lý timeout của thông báo tạm thời
let sortableProductInstances = {};

const socket = io();

function showNotification(message, type = 'info', duration = null, targetId = 'realtime-update-status', isPersistent = false) {
    const element = document.getElementById(targetId);
    if (!element) {
        console.error(`Element with id "${targetId}" not found`);
        return;
    }
    if (notificationTimeout) clearTimeout(notificationTimeout);
    element.textContent = message;
    element.className = ''; // Reset tất cả lớp
    element.classList.add(type); // Áp dụng lớp mới (processing, success, error, info)
    element.classList.remove('hidden'); // Hiển thị phần tử
    const loadingElement = document.getElementById('loading');
    if (type === 'processing' || type === 'info') {
        loadingElement.style.display = 'block';
    } else {
        loadingElement.style.display = 'none';
    }
    if (!isPersistent && duration !== null) {
        notificationTimeout = setTimeout(() => {
            element.classList.add('hidden');
        }, duration);
    }
}

socket.on('priceUpdateStatus', (data) => {
    // Sử dụng hàm showNotification để quản lý hiển thị
    if (data.type === 'success') {
        // Thông báo thành công: hiển thị mãi (persistent = true)
        showNotification(data.message, 'success', null, 'realtime-update-status', true);
    } else if (data.type === 'error') {
        // Thông báo lỗi: hiển thị 5 giây
        showNotification(data.message, 'error', 5000, 'realtime-update-status');
    } else {
        // Các trạng thái khác (ví dụ: 'processing' cho từng sản phẩm)
        // Hiển thị tạm thời, sẽ bị ghi đè bởi thông báo tiếp theo hoặc bị ẩn khi success/error đến.
        showNotification(data.message, data.type, 60000, 'realtime-update-status'); // 1 phút timeout làm fallback
    }
});

// Listener cho cập nhật giá từng sản phẩm
socket.on('priceUpdated', (productData) => {
    let updatedProduct = null;
    for (let i = 0; i < currentProductGroups.length; i++) {
        for (let j = 0; j < currentProductGroups[i].products.length; j++) {
            if (currentProductGroups[i].products[j].sku === productData.sku) {
                updatedProduct = currentProductGroups[i].products[j];
                break;
            }
        }
        if (updatedProduct) break;
    }

    if (updatedProduct) {
        updatedProduct.name = productData.name;
        updatedProduct.currentPrice = productData.currentPrice;
        updatedProduct.currentPriceValue = productData.currentPriceValue;
        updatedProduct.oldPriceValue = productData.oldPriceValue;
        updatedProduct.lastUpdated = new Date().toISOString();

        const productRow = document.querySelector(`tr[data-sku="${productData.sku}"]`);
        if (productRow) {
            const newPriceCell = productRow.querySelector('.new-price');
            const oldPriceCell = productRow.querySelector('.old-price');
            const diffElement = productRow.querySelector('.diff');
            const lastUpdatedCell = productRow.querySelector('.product-last-updated');

            if (productData.error) {
                if (newPriceCell) {
                    newPriceCell.innerHTML = `<span class="price-error-input">Lỗi</span>`;
                }
                if (diffElement) {
                    diffElement.classList.add('price-error');
                    diffElement.innerHTML = `Lỗi!`;
                }
            } else {
                if (newPriceCell) {
                    if (newPriceCell.querySelector('input.price-error-input')) {
                        newPriceCell.innerHTML = '';
                    }
                    newPriceCell.textContent = formatPrice(updatedProduct.currentPriceValue);
                }
                if (oldPriceCell) {
                    oldPriceCell.textContent = updatedProduct.oldPriceValue !== null ? formatPrice(updatedProduct.oldPriceValue) : 'N/A';
                }
                if (diffElement) {
                    diffElement.innerHTML = '';
                    diffElement.classList.remove('price-up', 'price-down', 'price-same', 'price-error');
                    const priceDifferenceValue = updatedProduct.currentPriceValue - updatedProduct.oldPriceValue;
                    if (priceDifferenceValue > 0) {
                        diffElement.classList.add('price-up');
                        diffElement.innerHTML = `<i class="fas fa-arrow-up"></i> ${formatPrice(priceDifferenceValue)}`;
                    } else if (priceDifferenceValue < 0) {
                        diffElement.classList.add('price-down');
                        diffElement.innerHTML = `<i class="fas fa-arrow-down"></i> ${formatPrice(Math.abs(priceDifferenceValue))}`;
                    } else {
                        diffElement.classList.add('price-same');
                        diffElement.innerHTML = `0₫`;
                    }
                }
            }
            if (lastUpdatedCell) lastUpdatedCell.textContent = formatTimestamp(updatedProduct.lastUpdated);
        }
    } else {
        console.warn(`Product with SKU ${productData.sku} not found in current groups.`);
    }
});

document.addEventListener('DOMContentLoaded', () => {
    const updatePricesBtn = document.getElementById('updatePricesBtn');
    if (updatePricesBtn) {
        updatePricesBtn.addEventListener('click', async () => {
            showNotification('Đang bắt đầu cập nhật giá...', 'processing', 2000, 'realtime-update-status');
            try {
                const res = await fetch('/update-prices', { method: 'POST' });
                if (!res.ok) {
                    const errorData = await res.json();
                    throw new Error(errorData.error || 'Failed to trigger price update.');
                }
            } catch (e) {
                console.error('Error triggering price update:', e);
                showNotification(`Lỗi kích hoạt cập nhật: ${e.message}`, 'error', 5000, 'realtime-update-status');
            }
        });
    }

    const addProductForm = document.getElementById('addProductForm');
    if (addProductForm) {
        addProductForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const productUrlInput = document.getElementById('productUrlInput');
            const url = productUrlInput.value.trim();
            if (!url) {
                showNotification('Vui lòng nhập URL sản phẩm.', 'error', 3000, 'realtime-update-status');
                return;
            }
            showNotification('Đang thêm sản phẩm...', 'info', null, 'realtime-update-status');
            try {
                const res = await fetch('/add-product', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url })
                });
                if (res.status === 409) {
                    const errorData = await res.json();
                    showNotification(errorData.error, 'error', 5000, 'realtime-update-status');
                } else if (!res.ok) {
                    const errorData = await res.json();
                    throw new Error(errorData.error || 'Lỗi không xác định khi thêm sản phẩm.');
                } else {
                    const data = await res.json();
                    showNotification('Đã thêm sản phẩm thành công!', 'success', 3000, 'realtime-update-status');
                    productUrlInput.value = '';
                    loadGroupsAndRender();
                }
            } catch (e) {
                console.error('Lỗi khi thêm sản phẩm:', e);
                showNotification(`Lỗi: ${e.message}`, 'error', 5000, 'realtime-update-status');
            }
        });
    }
});

// --- Helper Functions ---
function showLoading() {
    const loadingElement = document.getElementById('loading');
    if (loadingElement) loadingElement.style.display = 'block';
}

function hideLoading() {
    const loadingElement = document.getElementById('loading');
    if (loadingElement) loadingElement.style.display = 'none';
}

function formatPrice(price) {
    if (price === null || price === undefined || isNaN(price)) return 'N/A';
    return price.toLocaleString('vi-VN') + '₫';
}

function parsePriceToNumber(priceString) {
    const cleanedString = String(priceString).replace(/[₫.]/g, '');
    const parsed = parseInt(cleanedString, 10);
    return isNaN(parsed) ? 0 : parsed;
}

function getTodayDateFormatted() {
    const today = new Date();
    return today.toLocaleDateString('vi-VN');
}

function hideNotification() {
    const notificationBar = document.getElementById('notification-bar');
    notificationBar.classList.add('hidden');
}

// --- Group Management ---
function createGroup() {
    const groupName = prompt('Nhập tên nhóm mới:');
    if (groupName && groupName.trim() !== '') {
        if (currentProductGroups.some(g => g.group.toLowerCase() === groupName.trim().toLowerCase())) {
            showNotification('Tên nhóm đã tồn tại. Vui lòng chọn tên khác.', 'off', 3000, 'realtime-update-status');
            return;
        }
        currentProductGroups.push({ group: groupName.trim(), products: [], isHidden: false });
        saveGroupsToBackend();
        renderGroups();
        showNotification(`Đã tạo nhóm "${groupName}" thành công!`, 'on', 3000, 'realtime-update-status');
    } else if (groupName !== null) {
        showNotification('Tên nhóm không được để trống.', 'off', 3000, 'realtime-update-status');
    }
}

function renameGroup(oldGroupName) {
    const newGroupName = prompt(`Đổi tên nhóm "${oldGroupName}" thành:`);
    if (newGroupName && newGroupName.trim() !== '' && newGroupName.trim() !== oldGroupName) {
        if (currentProductGroups.some(g => g.group.toLowerCase() === newGroupName.trim().toLowerCase())) {
            showNotification('Tên nhóm đã tồn tại. Vui lòng chọn tên khác.', 'off', 3000, 'realtime-update-status');
            return;
        }
        const group = currentProductGroups.find(g => g.group === oldGroupName);
        if (group) {
            group.group = newGroupName.trim();
            saveGroupsToBackend();
            renderGroups();
            showNotification(`Đã đổi tên nhóm thành "${newGroupName}" thành công!`, 'on', 3000, 'realtime-update-status');
        }
    } else if (newGroupName !== null && newGroupName.trim() === oldGroupName) {
        showNotification('Tên nhóm không thay đổi.', 'off', 3000, 'realtime-update-status');
    } else if (newGroupName !== null) {
        showNotification('Tên nhóm không được để trống.', 'off', 3000, 'realtime-update-status');
    }
}

function deleteGroup(groupId) {
    if (!confirm(`Bạn có chắc chắn muốn xóa nhóm "${groupId}" và tất cả sản phẩm trong đó không?`)) {
        return;
    }
    currentProductGroups = currentProductGroups.filter(g => g.group !== groupId);
    saveGroupsToBackend();
    renderGroups();
    showNotification(`Đã xóa nhóm "${groupId}" thành công!`, 'on', 3000, 'realtime-update-status');
}

function toggleGroupVisibility(groupId) {
    const group = currentProductGroups.find(g => g.group === groupId);
    if (group) {
        group.isHidden = !group.isHidden;
        const groupDiv = document.querySelector(`.product-group[data-group-id="${groupId}"]`);
        if (groupDiv) {
            const tableContainer = groupDiv.querySelector('.table-container');
            const toggleButton = groupDiv.querySelector('.toggle-group-btn i');
            if (group.isHidden) {
                tableContainer.style.display = 'none';
                toggleButton.classList.remove('fa-chevron-up');
                toggleButton.classList.add('fa-chevron-down');
            } else {
                tableContainer.style.display = 'block';
                toggleButton.classList.remove('fa-chevron-down');
                toggleButton.classList.add('fa-chevron-up');
            }
        }
    }
}

// --- Product Management ---
async function addProduct() {
    const productUrl = document.getElementById('productUrl').value;
    if (!productUrl) {
        showNotification('Vui lòng nhập URL sản phẩm!', 'warning', 3000, 'realtime-update-status');
        return;
    }
    showLoading();
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/add-product', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: productUrl })
        });
        if (res.status === 409) {
            const errorData = await res.json();
            showNotification(errorData.error, 'error', 5000, 'realtime-update-status');
            document.getElementById('loading').style.display = 'none';
            return;
        }
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error || 'Lỗi khi thêm sản phẩm.');
        }
        const data = await res.json();
        showNotification(data.message, 'success', 3000, 'realtime-update-status');
        document.getElementById('productUrl').value = '';
        await loadGroups();
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi thêm sản phẩm: ' + e.message;
        showNotification('Lỗi: ' + e.message, 'error', 5000, 'realtime-update-status');
        console.error('Lỗi khi thêm sản phẩm:', e);
    } finally {
        hideLoading();
    }
}

async function updatePrices() {
    showNotification('Đang bắt đầu cập nhật giá...', 'processing', 2000, 'realtime-update-status');
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/update-prices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error || 'Failed to update prices.');
        }
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi kích hoạt cập nhật giá: ' + e.message;
        showNotification('Lỗi khi kích hoạt cập nhật giá!', 'error', 5000, 'realtime-update-status');
        console.error('Error initiating price update:', e);
        document.getElementById('loading').style.display = 'none';
    }
}

async function deleteSelectedProducts() {
    const selectedSkus = Array.from(document.querySelectorAll('input.product-checkbox:checked')).map(cb => cb.dataset.sku);
    if (selectedSkus.length === 0) {
        showNotification('Vui lòng chọn sản phẩm để xóa.', 'off', 3000, 'realtime-update-status');
        return;
    }
    if (!confirm(`Bạn có chắc chắn muốn xóa ${selectedSkus.length} sản phẩm đã chọn?`)) {
        return;
    }
    showNotification('Đang xóa sản phẩm...', 'on', null, 'realtime-update-status');
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        for (const sku of selectedSkus) {
            const res = await fetch(`/delete-product/${sku}`, {
                method: 'DELETE'
            });
            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData.error || `Failed to delete product with SKU: ${sku}.`);
            }
            currentProductGroups.forEach(group => {
                group.products = group.products.filter(p => p.sku !== sku);
            });
        }
        await saveGroupsToBackend();
        renderGroups();
        showNotification('Đã xóa sản phẩm đã chọn thành công!', 'on', 3000, 'realtime-update-status');
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi xóa sản phẩm: ' + e.message;
        showNotification('Lỗi khi xóa sản phẩm!', 'off', 5000, 'realtime-update-status');
        console.error('Error deleting selected products:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

async function deleteAllProducts() {
    if (!confirm('Bạn có chắc chắn muốn xóa TẤT CẢ sản phẩm? Hành động này không thể hoàn tác.')) {
        return;
    }
    showNotification('Đang xóa tất cả sản phẩm...', 'on', null, 'realtime-update-status');
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/delete-all', {
            method: 'DELETE'
        });
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error || 'Failed to delete all products.');
        }
        currentProductGroups.forEach(g => g.products = []);
        await saveGroupsToBackend();
        renderGroups();
        showNotification('Đã xóa tất cả sản phẩm thành công!', 'on', 3000, 'realtime-update-status');
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi xóa tất cả sản phẩm: ' + e.message;
        showNotification('Lỗi khi xóa tất cả sản phẩm!', 'off', 5000, 'realtime-update-status');
        console.error('Error deleting all products:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

// --- Rendering and Search ---
function renderGroups() {
    const groupContainer = document.getElementById('groupContainer');
    groupContainer.innerHTML = '';
    const fragment = document.createDocumentFragment();

    const filteredGroups = currentProductGroups.map(group => ({
        ...group,
        products: group.products.filter(p => {
    const query = currentFilterQuery.toLowerCase();
    return (
        p.name.toLowerCase().includes(query) ||
        (p.sku && p.sku.toLowerCase().includes(query))
    );
})
    })).filter(group => group.products.length > 0 || group.group.toLowerCase().includes(currentFilterQuery.toLowerCase()));

    if (filteredGroups.length === 0 && currentFilterQuery) {
        const noResultsDiv = document.createElement('div');
        noResultsDiv.className = 'no-results';
        noResultsDiv.textContent = 'Không tìm thấy sản phẩm hoặc nhóm phù hợp với tìm kiếm.';
        fragment.appendChild(noResultsDiv);
    }

    filteredGroups.forEach(group => {
        const groupDiv = document.createElement('div');
        groupDiv.className = 'product-group';
        groupDiv.dataset.groupId = group.group;

        const groupHeader = document.createElement('div');
        groupHeader.className = 'group-header';
        groupHeader.innerHTML = `
            <span class="group-title" title="Nhấn đúp để đổi tên nhóm">${group.group} (${group.products.length})</span>
            <span class="group-actions">
                <button class="rename-group-btn" onclick="renameGroup('${group.group}')" title="Đổi tên nhóm"><i class="fas fa-edit"></i></button>
                <button class="delete-group-btn" onclick="deleteGroup('${group.group}')" title="Xóa nhóm và tất cả sản phẩm"><i class="fas fa-trash-alt"></i></button>
                <button class="toggle-group-btn" onclick="toggleGroupVisibility('${group.group}')" title="Ẩn/Hiện sản phẩm"><i class="fas fa-chevron-up"></i></button>
            </span>
        `;
        groupHeader.querySelector('.group-title').addEventListener('dblclick', () => renameGroup(group.group));
        groupDiv.appendChild(groupHeader);

        const tableContainer = document.createElement('div');
        tableContainer.className = 'table-container';
        groupDiv.appendChild(tableContainer);

        renderTableForGroup(group.group, tableContainer, group.products);

        fragment.appendChild(groupDiv);

        if (group.isHidden) {
            tableContainer.style.display = 'none';
            groupHeader.querySelector('.toggle-group-btn i').classList.remove('fa-chevron-up');
            groupHeader.querySelector('.toggle-group-btn i').classList.add('fa-chevron-down');
        }
    });

    groupContainer.appendChild(fragment);
    updateTotalProductsDisplay();
    if (moveMode) {
        initializeSortableGroups();
        filteredGroups.forEach(group => {
            const tableBody = document.querySelector(`.product-group[data-group-id="${group.group}"] tbody`);
            if (tableBody) initializeSortableProducts(tableBody);
        });
    } else {
        destroySortableInstances();
    }
}

function renderTableForGroup(groupId, tableContainer, products) {
    const table = document.createElement('table');
    table.className = 'product-table';
    table.innerHTML = `
        <thead>
            <tr>
                <th><input type="checkbox" class="select-all-checkbox" data-group-id="${groupId}" onchange="toggleSelectAll(this)"></th>
                <th>SKU</th>
                <th>Tên sản phẩm</th>
                <th>Giá mới</th>
                <th>Giá cũ</th>
                <th>Chênh lệch</th>
                <th>Link</th>
            </tr>
        </thead>
        <tbody>
            <!-- Products will be inserted here -->
        </tbody>
    `;
    const tbody = table.querySelector('tbody');

    if (products.length === 0) {
        const noProductsRow = document.createElement('tr');
        noProductsRow.innerHTML = `<td colspan="7" style="text-align: center; color: #777;" class="no-products">Không có sản phẩm nào trong nhóm này.</td>`;
        tbody.appendChild(noProductsRow);
    } else {
        products.forEach(product => {
            const row = document.createElement('tr');
            row.dataset.sku = product.sku;

            const productNameHtml = currentFilterQuery 
                ? highlightText(product.name, currentFilterQuery) 
                : product.name;

            const priceDifference = (product.currentPriceValue || 0) - (product.oldPriceValue || 0);
            const differenceFormatted = priceDifference !== 0 ? formatPrice(Math.abs(priceDifference)) : '0₫';
            let differenceClass = 'price-same';
            let differenceIcon = '';

            if (priceDifference > 0) {
                differenceClass = 'price-up';
                differenceIcon = '<i class="fas fa-arrow-up"></i> ';
            } else if (priceDifference < 0) {
                differenceClass = 'price-down';
                differenceIcon = '<i class="fas fa-arrow-down"></i> ';
            }

            let newPriceCellContent;
            if (product.error) {
                newPriceCellContent = `<input type="text" class="price-error-input" value="${formatPrice(product.currentPriceValue)}" 
                                        placeholder="Nhập giá mới" title="${product.error}" data-sku="${product.sku}">`;
            } else {
                newPriceCellContent = formatPrice(product.currentPriceValue);
            }

            row.innerHTML = `
                <td data-label="Chọn"><input type="checkbox" class="product-checkbox" data-sku="${product.sku}"></td>
				<td data-label="SKU">${product.sku}</td>
				<td data-label="Tên SP" class="name" title="${product.name}">${productNameHtml}</td>
				<td data-label="Giá Mới" class="new-price">${newPriceCellContent}</td>
				<td data-label="Giá Cũ" class="old-price">${formatPrice(product.oldPriceValue)}</td>
				<td data-label="Chênh Lệch" class="diff ${differenceClass}">${differenceIcon}${differenceFormatted}</td>
				<td data-label="Link" class="product-link"><a href="${product.url}" target="_blank" title="Xem sản phẩm"><i class="fas fa-external-link-alt"></i></a></td>
            `;
            tbody.appendChild(row);

            if (product.error) {
                const inputElement = row.querySelector('.price-error-input');
                if (inputElement) {
                    inputElement.addEventListener('change', (e) => {
                        const newManualPriceString = e.target.value;
                        const newManualPriceValue = parsePriceToNumber(newManualPriceString);
                        if (!isNaN(newManualPriceValue) && newManualPriceValue >= 0) {
                            let targetGroup = currentProductGroups.find(g => g.group === groupId);
                            if (targetGroup) {
                                let targetProduct = targetGroup.products.find(p => p.sku === product.sku);
                                if (targetProduct) {
                                    targetProduct.oldPriceValue = targetProduct.currentPriceValue;
                                    targetProduct.currentPriceValue = newManualPriceValue;
                                    targetProduct.error = null;
                                    e.target.parentNode.textContent = formatPrice(newManualPriceValue);
                                    const priceDifferenceManual = targetProduct.currentPriceValue - targetProduct.oldPriceValue;
                                    const differenceFormattedManual = priceDifferenceManual !== 0 ? formatPrice(Math.abs(priceDifferenceManual)) : '0₫';
                                    const differenceStatusManual = priceDifferenceManual > 0 ? 'up' : (priceDifferenceManual < 0 ? 'down' : 'same');
                                    const updatedDiffElement = row.querySelector('.diff');
                                    updatedDiffElement.innerHTML = '';
                                    updatedDiffElement.classList.remove('price-up', 'price-down', 'price-same', 'price-error');
                                    if (differenceStatusManual === 'up') {
                                        updatedDiffElement.classList.add('price-up');
                                        updatedDiffElement.innerHTML = `<i class="fas fa-arrow-up"></i> ${differenceFormattedManual}`;
                                    } else if (differenceStatusManual === 'down') {
                                        updatedDiffElement.classList.add('price-down');
                                        updatedDiffElement.innerHTML = `<i class="fas fa-arrow-down"></i> ${differenceFormattedManual}`;
                                    } else {
                                        updatedDiffElement.classList.add('price-same');
                                        updatedDiffElement.innerHTML = `0₫`;
                                    }
                                    row.querySelector('.old-price').textContent = formatPrice(targetProduct.oldPriceValue);
                                    saveGroupsToBackend();
                                    showNotification(`Đã cập nhật giá thủ công cho ${targetProduct.name}.`, 'on', 3000, 'realtime-update-status');
                                }
                            }
                        } else {
                            showNotification('Giá nhập vào không hợp lệ. Vui lòng nhập một số.', 'off', 5000, 'realtime-update-status');
                            e.target.value = formatPrice(product.currentPriceValue);
                        }
                    });
                }
            }
        });
    }
    tableContainer.innerHTML = '';
    tableContainer.appendChild(table);
}

function toggleSelectAll(checkbox) {
    const groupId = checkbox.dataset.groupId;
    const groupElement = document.querySelector(`.product-group[data-group-id="${groupId}"]`);
    if (groupElement) {
        const productCheckboxes = groupElement.querySelectorAll('.product-checkbox');
        productCheckboxes.forEach(cb => cb.checked = checkbox.checked);
    }
}

function highlightText(text, query) {
    if (!query) return text;
    const regex = new RegExp(`(${query})`, 'gi');
    return text.replace(regex, '<span class="highlight">$1</span>');
}

function filterProducts() {
    currentFilterQuery = document.getElementById('searchBox').value.trim();
    renderGroups();
}

// --- Drag and Drop ---
function initializeSortableGroups() {
    if (sortableGroupInstance) sortableGroupInstance.destroy();
    const groupContainer = document.getElementById('groupContainer');
    sortableGroupInstance = Sortable.create(groupContainer, {
        animation: 150,
        ghostClass: 'sortable-ghost',
        onEnd: function (evt) {
            const [movedGroup] = currentProductGroups.splice(evt.oldIndex, 1);
            currentProductGroups.splice(evt.newIndex, 0, movedGroup);
            saveGroupsToBackend();
        }
    });
}

function initializeSortableProducts(tbodyElement) {
    const groupId = tbodyElement.closest('.product-group').dataset.groupId;
    if (sortableProductInstances[groupId]) sortableProductInstances[groupId].destroy();
    sortableProductInstances[groupId] = Sortable.create(tbodyElement, {
        animation: 150,
        ghostClass: 'sortable-ghost',
        group: 'products',
        onEnd: function (evt) {
            const oldIndex = evt.oldIndex;
            const newIndex = evt.newIndex;
            const itemSku = evt.item.dataset.sku;
            let oldGroupProducts = null;
            let oldGroupIndex = -1;
            for (let i = 0; i < currentProductGroups.length; i++) {
                if (currentProductGroups[i].products.some(p => p.sku === itemSku)) {
                    oldGroupProducts = currentProductGroups[i].products;
                    oldGroupIndex = i;
                    break;
                }
            }
            if (!oldGroupProducts) return;
            const [movedProduct] = oldGroupProducts.splice(oldIndex, 1);
            const newGroupId = evt.to.closest('.product-group').dataset.groupId;
            let newGroupProducts = currentProductGroups.find(g => g.group === newGroupId).products;
            newGroupProducts.splice(newIndex, 0, movedProduct);
            saveGroupsToBackend();
        }
    });
}

function destroySortableInstances() {
    if (sortableGroupInstance) {
        sortableGroupInstance.destroy();
        sortableGroupInstance = null;
    }
    for (const key in sortableProductInstances) {
        if (sortableProductInstances[key]) sortableProductInstances[key].destroy();
    }
    sortableProductInstances = {};
}

function toggleMoveMode() {
    moveMode = !moveMode;
    const moveButton = document.querySelector('button[onclick="toggleMoveMode()"]');
    if (moveMode) {
        showNotification('Chế độ di chuyển (kéo thả) ĐÃ BẬT. Kéo các nhóm hoặc sản phẩm để sắp xếp lại.', 'on', null, 'realtime-update-status');
        document.body.classList.add('move-mode-active');
        moveButton.classList.add('active');
        initializeSortableGroups();
        currentProductGroups.forEach(group => {
            const tableBody = document.querySelector(`.product-group[data-group-id="${group.group}"] tbody`);
            if (tableBody) initializeSortableProducts(tableBody);
        });
    } else {
        showNotification('Chế độ di chuyển (kéo thả) ĐÃ TẮT.', 'off', 2000, 'realtime-update-status');
        hideNotification(); // Đảm bảo ẩn thông báo cũ nếu cần
        document.body.classList.remove('move-mode-active');
        moveButton.classList.remove('active');
        destroySortableInstances();
        renderGroups();
    }
}

// --- Initial Load ---
document.addEventListener('DOMContentLoaded', () => {
    loadGroups();
    updateTitleDate();
});

async function loadGroups() {
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/products');
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error || 'Failed to fetch product groups.');
        }
        currentProductGroups = await res.json();
        currentProductGroups.forEach(group => {
            if (group.isHidden === undefined || group.isHidden === null) group.isHidden = false;
            group.products.forEach(p => {
                if (p.oldPriceValue === undefined || p.oldPriceValue === null) p.oldPriceValue = p.currentPriceValue;
                if (p.error === undefined) p.error = null;
            });
        });
        renderGroups();
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi tải dữ liệu: ' + e.message;
        showNotification('Lỗi khi tải dữ liệu!', 'off', 5000, 'realtime-update-status');
        console.error('Error loading groups:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

async function saveGroupsToBackend() {
    try {
        const cleanedGroups = currentProductGroups.map(group => ({
            group: group.group,
            isHidden: group.isHidden,
            products: group.products.filter(p => p !== undefined && p !== null)
        }));
        const res = await fetch('/save-products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cleanedGroups)
        });
        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error || 'Failed to save product groups.');
        }
        console.log('Đã lưu cấu trúc nhóm sản phẩm thành công.');
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi lưu nhóm: ' + e.message;
        console.error('Error saving groups to backend:', e);
    }
}

function updateTitleDate() {
    const mainTitle = document.getElementById('mainTitle');
    if (mainTitle) {
        const originalText = "BẢNG GIÁ CÁC SẢN PHẨM";
        mainTitle.textContent = `${originalText} (Cập nhật ngày ${getTodayDateFormatted()})`;
    }
}

function updateTotalProductsDisplay() {
    const totalProductsTextElement = document.getElementById('totalProductsText');
    if (!totalProductsTextElement) return;

    let total = 0;
    currentProductGroups.forEach(g => {
        total += g.products.length;
    });

    totalProductsTextElement.innerText = `Tổng số: ${total} sản phẩm`;
    totalProductsTextElement.style.textAlign = "center";
    totalProductsTextElement.style.fontWeight = "bold";
    totalProductsTextElement.style.marginTop = "20px";
    totalProductsTextElement.style.fontSize = "1.1em";
}

function formatTimestamp(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('vi-VN', { 
        day: '2-digit', 
        month: '2-digit', 
        year: 'numeric', 
        hour: '2-digit', 
        minute: '2-digit', 
        second: '2-digit'
    });
}