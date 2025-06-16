let currentProductGroups = []; // Stores products grouped by their category, array of { group: "name", products: [] }
let moveMode = false; // Controls whether drag-and-drop is enabled
let currentFilterQuery = ''; // To maintain search query across re-renders
let sortableGroupInstance = null; // To store Sortable instance for groups
let notificationTimeout; // Biến để lưu trữ timeout cho thông báo tắt

// Mảng để lưu trữ tất cả các instance Sortable cho sản phẩm trong các nhóm
let sortableProductInstances = {};

// --- Helper Functions ---
function formatPrice(price) {
    return price.toLocaleString('vi-VN') + '₫';
}

function getTodayDateFormatted() {
    const today = new Date();
    // Đảm bảo định dạng ngày tháng tiếng Việt cho tiêu đề
    return today.toLocaleDateString('vi-VN');
}

// Hàm hiển thị thông báo và tự động ẩn sau một khoảng thời gian
function showNotification(message, type, duration = null) { // duration là null nếu muốn cố định
    const notificationBar = document.getElementById('notification-bar');
    
    // Xóa bất kỳ timeout hiện có nào để tránh thông báo bị ẩn sớm hoặc muộn
    if (notificationTimeout) {
        clearTimeout(notificationTimeout);
        notificationTimeout = null;
    }

    notificationBar.textContent = message;
    notificationBar.className = ''; // Reset classes
    notificationBar.classList.add(type); // 'on' (xanh lá) hoặc 'off' (vàng)
    notificationBar.classList.remove('hidden'); // Đảm bảo hiển thị

    if (duration !== null) { // Nếu có thời gian, đặt timeout để ẩn
        notificationTimeout = setTimeout(() => {
            notificationBar.classList.add('hidden'); // Ẩn thanh thông báo
            notificationTimeout = null; // Xóa timeout ID sau khi nó chạy
        }, duration);
    }
}

// --- Data Loading and Rendering ---
async function loadGroups() {
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/products');
        const data = await res.json();
        currentProductGroups = data; // Update the global array

        renderGroups();
        updateTitleDate(); // Update title after loading
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi tải dữ liệu: ' + e.message;
        console.error('Error loading groups:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

function renderGroups() {
    const container = document.getElementById('groupContainer');
    container.innerHTML = ''; // Clear existing content
    let totalProductsCount = 0;

    // Reset sortableProductInstances khi render lại toàn bộ nhóm
    sortableProductInstances = {}; 

    currentProductGroups.forEach(group => {
        totalProductsCount += group.products.length;

        const groupDiv = document.createElement('div');
        groupDiv.className = 'product-group';
        groupDiv.dataset.groupName = group.group;

        // Group Header
        const groupHeader = document.createElement('div');
        groupHeader.className = 'group-header';

        const h2 = document.createElement('h2');
        const toggleButton = document.createElement('span');
        toggleButton.className = 'toggle-group-btn';
        toggleButton.innerHTML = '<i class="fas fa-minus"></i>'; // Default to expanded icon
        toggleButton.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleGroupVisibility(groupDiv);
        });
        h2.appendChild(toggleButton);
        h2.appendChild(document.createTextNode(`${group.group} (${group.products.length})`));

        const actions = document.createElement('div');
        actions.className = 'group-actions';

        // Nút Sửa Tên (biểu tượng)
        const renameBtn = document.createElement('button');
        renameBtn.innerHTML = '<i class="fas fa-edit"></i>'; // Biểu tượng bút chì
        renameBtn.title = 'Sửa Tên Nhóm';
        renameBtn.classList.add('rename-group-btn');
        renameBtn.onclick = (e) => {
            e.stopPropagation();
            renameGroup(group.group);
        };

        // Nút Xóa Nhóm (biểu tượng)
        const deleteBtn = document.createElement('button');
        deleteBtn.innerHTML = '<i class="fas fa-trash-alt"></i>'; // Biểu tượng thùng rác
        deleteBtn.title = 'Xóa Nhóm';
        deleteBtn.classList.add('delete-group-btn');
        deleteBtn.onclick = (e) => {
            e.stopPropagation();
            deleteGroup(group.group);
        };

        actions.appendChild(renameBtn);
        actions.appendChild(deleteBtn);
        groupHeader.appendChild(h2);
        groupHeader.appendChild(actions);

        // Product List Container (will hold the table)
        const productListContainer = document.createElement('div');
        productListContainer.className = 'table-container product-list-container'; // Thêm class table-container
        productListContainer.dataset.groupName = group.group;

        // Toggle visibility on header click
        groupHeader.addEventListener('click', () => {
            productListContainer.classList.toggle('hidden');
            const icon = toggleButton.querySelector('i');
            if (icon.classList.contains('fa-minus')) {
                icon.classList.remove('fa-minus');
                icon.classList.add('fa-plus');
            } else {
                icon.classList.remove('fa-plus');
                icon.classList.add('fa-minus');
            }
        });

        // Create the table for products in this group
        const table = document.createElement('table');
        table.innerHTML = `
            <thead>
                <tr>
                    <th><input type="checkbox" class="select-all-in-group" data-group="${group.group}"></th>
                    <th>SKU</th>
                    <th>Tên sản phẩm</th>
                    <th>Giá cũ</th>
                    <th>Giá mới</th>
                    <th>Chênh lệch</th>
                    <th>Link</th>
                </tr>
            </thead>
            <tbody id="productTable-${group.group}"></tbody>
        `;
        productListContainer.appendChild(table);

        groupDiv.appendChild(groupHeader);
        groupDiv.appendChild(productListContainer);
        container.appendChild(groupDiv);

        // Populate the table body
        renderTableForGroup(group.products, `productTable-${group.group}`);

        // Initialize Sortable for this group's table body (products)
        const productTableBodyElement = document.getElementById(`productTable-${group.group}`);
        if (productTableBodyElement) {
            // Kiểm tra và hủy Sortable instance cũ nếu tồn tại
            if (sortableProductInstances[group.group]) {
                sortableProductInstances[group.group].destroy();
            }

            sortableProductInstances[group.group] = Sortable.create(productTableBodyElement, {
                group: 'shared',
                animation: 150,
                disabled: !moveMode, // Đặt trạng thái ban đầu dựa vào moveMode
                onAdd: evt => {
                    const fromGroupName = evt.from.id.replace('productTable-', '');
                    const toGroupName = evt.to.id.replace('productTable-', '');

                    const movedProductSku = evt.item.querySelector('td.sku').innerText;

                    let movedProduct = null;
                    const sourceGroup = currentProductGroups.find(g => g.group === fromGroupName);
                    if (sourceGroup) {
                        const productIndexInFromGroup = sourceGroup.products.findIndex(p => p.sku === movedProductSku);
                        if (productIndexInFromGroup !== -1) {
                            movedProduct = sourceGroup.products.splice(productIndexInFromGroup, 1)[0];
                        }
                    }

                    const targetGroup = currentProductGroups.find(g => g.group === toGroupName);
                    if (targetGroup && movedProduct) {
                        targetGroup.products.splice(evt.newIndex, 0, movedProduct);
                    }
                    saveGroupsToBackend();
                    // Cập nhật lại số lượng sản phẩm trong header nhóm
                    renderGroups(); // Tối ưu: chỉ render lại header của 2 nhóm liên quan
                },
                onUpdate: evt => {
                    const groupName = evt.from.id.replace('productTable-', '');
                    const targetGroup = currentProductGroups.find(g => g.group === groupName);
                    if (targetGroup) {
                        const [moved] = targetGroup.products.splice(evt.oldIndex, 1);
                        targetGroup.products.splice(evt.newIndex, 0, moved);
                        saveGroupsToBackend();
                    }
                }
            });
        }

        // Select all checkbox handler
        const selectAllCheckbox = table.querySelector('.select-all-in-group');
        if (selectAllCheckbox) {
            selectAllCheckbox.addEventListener('change', (event) => {
                const checkboxes = groupDiv.querySelectorAll('.product-list-container input[type="checkbox"]:not(.select-all-in-group)');
                checkboxes.forEach(cb => cb.checked = event.target.checked);
            });
        }
    });

    // Cập nhật tổng số sản phẩm ở footer
    const totalProductsTextElement = document.getElementById('totalProductsText');
    if (totalProductsTextElement) {
        totalProductsTextElement.innerText = `Tổng cộng: ${totalProductsCount} sản phẩm`;
    }

    filterProducts(); // Re-apply filter after re-rendering groups

    // Initialize Sortable for the group container (reordering groups)
    if (sortableGroupInstance) {
        sortableGroupInstance.destroy();
    }
    const groupContainerElement = document.getElementById('groupContainer');
    if (groupContainerElement) {
        sortableGroupInstance = Sortable.create(groupContainerElement, {
            animation: 150,
            handle: '.group-header',
            disabled: !moveMode, // Đặt trạng thái ban đầu dựa vào moveMode
            onUpdate: evt => {
                const updatedOrder = Array.from(groupContainerElement.children).map(groupDiv => {
                    const groupName = groupDiv.dataset.groupName;
                    return currentProductGroups.find(g => g.group === groupName);
                }).filter(Boolean); // Lọc bỏ các phần tử undefined/null

                currentProductGroups = updatedOrder;
                saveGroupsToBackend();
            }
        });
    }
}

function renderTableForGroup(productsInGroup, tableBodyId) {
    const tbody = document.getElementById(tableBodyId);
    if (!tbody) return;
    tbody.innerHTML = '';

    productsInGroup.forEach((p) => {
        const latestPriceEntry = p.prices.length > 0 ? p.prices[p.prices.length - 1] : null;
        const previousPriceEntry = p.prices.length > 1 ? p.prices[p.prices.length - 2] : null;

        const latestPriceFormatted = latestPriceEntry ? latestPriceEntry.formatted : 'N/A';
        const previousPriceFormatted = previousPriceEntry ? previousPriceEntry.formatted : 'N/A';

        const latestPriceValue = latestPriceEntry ? latestPriceEntry.value : 0;
        const previousPriceValue = previousPriceEntry ? previousPriceEntry.value : 0;

        let diffText = 'N/A';
        let diffClass = '';
        if (previousPriceEntry) {
            const diff = latestPriceValue - previousPriceValue;
            // Thay đổi icon mũi tên unicode thành icon của Font Awesome
            const diffIcon = diff > 0 ? '<i class="fas fa-arrow-up"></i>' : (diff < 0 ? '<i class="fas fa-arrow-down"></i>' : '');
            diffClass = diff > 0 ? 'price-up' : (diff < 0 ? 'price-down' : '');
            diffText = diff !== 0 ? `${diffIcon} ${formatPrice(Math.abs(diff))}` : '-';
        }

        const row = document.createElement('tr');
        row.dataset.sku = p.sku;
        row.dataset.groupName = p.group || 'Chưa phân loại';

        row.innerHTML = `
            <td><input type="checkbox" data-sku="${p.sku}"></td>
            <td class="sku">${p.sku}</td>
            <td class="name">${p.name}</td>
            <td class="price">${previousPriceFormatted}</td>
            <td class="price">${latestPriceFormatted}</td>
            <td class="diff ${diffClass}">${diffText}</td>
            <td class="link"><a href="${p.url}" target="_blank"><i class="fas fa-external-link-alt"></i></a></td>
        `;
        tbody.appendChild(row);
    });
}

function updateTitleDate() {
    const mainTitleElement = document.getElementById('mainTitle');
    if (mainTitleElement) {
        mainTitleElement.innerText = `BẢNG GIÁ CÁC SẢN PHẨM TRONG NGÀY ${getTodayDateFormatted()}`;
    }
}

// --- Product Management Functions ---
async function addProduct() {
    const url = document.getElementById('productUrl').value.trim();
    if (!url) {
        document.getElementById('errorMessage').textContent = 'Vui lòng nhập URL';
        return;
    }
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/add-product', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
        });
        const data = await res.json();
        if (res.ok) {
            await loadGroups();
            document.getElementById('productUrl').value = '';
            alert('Sản phẩm đã được thêm thành công!');
        } else {
            document.getElementById('errorMessage').textContent = data.error || 'Lỗi khi thêm sản phẩm';
        }
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi mạng hoặc server: ' + e.message;
        console.error('Error adding product:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

async function updatePrices() {
    const updateButton = document.querySelector('.controls button[onclick="updatePrices()"]');
    // Lấy nội dung HTML gốc của nút để khôi phục sau này, bao gồm cả icon
    const originalButtonInnerHTML = updateButton.innerHTML;
    updateButton.disabled = true;
    document.getElementById('loading').style.display = 'block';
    document.getElementById('loading').innerHTML = '🔄 Đang cập nhật giá...'; // Sử dụng innerHTML để hiển thị icon nếu có

    document.getElementById('errorMessage').textContent = '';

    // First pass: Set all product price displays to loading state
    document.querySelectorAll('.product-list-container tbody tr').forEach(row => {
        const currentPriceCell = row.querySelector('.price:last-child');
        const diffCell = row.querySelector('.diff');
        if (currentPriceCell) {
            currentPriceCell.innerHTML = '<span class="loading-spinner"></span> Đang tải...';
            currentPriceCell.classList.add('loading'); // Thêm class 'loading' để kiểm soát style
        }
        if (diffCell) {
            diffCell.textContent = '';
            diffCell.className = 'diff';
        }
    });

    // IMPORTANT CHANGE HERE: Increased delay to allow loading spinners to render more clearly
    await new Promise(resolve => setTimeout(resolve, 300)); // Delay for 300ms

    try {
        const res = await fetch('/update-prices', { method: 'POST' });
        const updatedProducts = await res.json();

        if (res.ok) {
            for (const productData of updatedProducts) {
                const row = document.querySelector(`tr[data-sku="${productData.sku}"]`);
                if (row) {
                    const currentPriceCell = row.querySelector('.price:last-child');
                    const diffCell = row.querySelector('.diff');
                    const previousPriceCell = row.querySelector('.price:nth-child(4)');

                    if (productData.error) {
                        if (currentPriceCell) currentPriceCell.textContent = 'Lỗi!';
                        if (diffCell) {
                            diffCell.textContent = productData.error;
                            diffCell.className = 'diff price-up';
                        }
                    } else {
                        if (currentPriceCell) currentPriceCell.textContent = productData.currentPrice;
                        if (previousPriceCell) previousPriceCell.textContent = productData.oldPriceValue !== null ? formatPrice(productData.oldPriceValue) : 'N/A';

                        if (diffCell) {
                            // Cập nhật lại logic diffText và class để hiển thị icon Font Awesome
                            let diffIcon = '';
                            let diffTextContent = '-'; // Mặc định
                            if (productData.differenceValue !== 0) {
                                diffIcon = productData.differenceValue > 0 ? '<i class="fas fa-arrow-up"></i>' : '<i class="fas fa-arrow-down"></i>';
                                diffTextContent = `${diffIcon} ${formatPrice(Math.abs(productData.differenceValue))}`;
                            }

                            diffCell.innerHTML = diffTextContent;
                            diffCell.className = 'diff'; // Reset class
                            if (productData.differenceStatus === 'up') {
                                diffCell.classList.add('price-up');
                            } else if (productData.differenceStatus === 'down') {
                                diffCell.classList.add('price-down');
                            }
                        }
                    }
                    if (currentPriceCell) {
                        currentPriceCell.classList.remove('loading'); // Xóa class 'loading' sau khi cập nhật
                    }
                }
                // IMPORTANT CHANGE HERE: Increased delay between products for a more noticeable sequential update
                await new Promise(resolve => setTimeout(resolve, 150)); // Delay for 150ms between products
            }
            alert('Cập nhật giá hoàn tất!');
            await loadGroups(); // Tải lại toàn bộ nhóm để đảm bảo dữ liệu mới nhất
        } else {
            document.getElementById('errorMessage').textContent = updatedProducts.error || 'Lỗi cập nhật giá';
        }
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi cập nhật giá: ' + e.message;
        console.error('Error updating prices:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
        document.getElementById('loading').innerHTML = '🔄 Đang xử lý, vui lòng chờ...'; // Khôi phục nội dung loading ban đầu
        updateButton.disabled = false;
        updateButton.innerHTML = originalButtonInnerHTML; // Khôi phục nội dung nút
        // Ensure all loading classes are removed even on error
        document.querySelectorAll('.product-list-container tbody tr .price').forEach(cell => {
            cell.classList.remove('loading');
        });
    }
}

async function deleteSelectedProducts() {
    const checkedCheckboxes = Array.from(document.querySelectorAll('.product-list-container input[type="checkbox"]:checked:not(.select-all-in-group)'));
    if (checkedCheckboxes.length === 0) {
        alert('Vui lòng chọn ít nhất một sản phẩm để xóa.');
        return;
    }
    if (!confirm('Bạn có chắc muốn xoá sản phẩm đã chọn?')) return;

    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';

    try {
        for (const cb of checkedCheckboxes) {
            const skuToDelete = cb.dataset.sku;
            const res = await fetch(`/delete-product/${skuToDelete}`, { method: 'DELETE' });
            if (!res.ok) {
                console.error(`Failed to delete product ${skuToDelete} during group deletion.`);
            }
        }
        alert('Đã xóa các sản phẩm đã chọn thành công!');
        await loadGroups();
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi xóa sản phẩm: ' + e.message;
        console.error('Error deleting selected products:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

async function deleteAllProducts() {
    if (!confirm('Bạn có chắc muốn xoá toàn bộ sản phẩm trong tất cả nhóm? Hành động này không thể hoàn tác.')) return;
    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';
    try {
        const res = await fetch('/delete-all', { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
            alert('Đã xóa toàn bộ sản phẩm thành công!');
            await loadGroups();
        } else {
            document.getElementById('errorMessage').textContent = data.error || 'Lỗi khi xóa tất cả sản phẩm';
        }
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi mạng hoặc server: ' + e.message;
        console.error('Error deleting all products:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

// --- Group Management Functions ---
async function createGroup() {
    const name = prompt('Nhập tên nhóm mới:');
    if (!name || name.trim() === '') {
        alert('Tên nhóm không được để trống.');
        return;
    }
    if (currentProductGroups.some(g => g.group === name)) {
        alert('Tên nhóm đã tồn tại.');
        return;
    }
    currentProductGroups.push({ group: name, products: [] });
    await saveGroupsToBackend();
    // Render lại để hiển thị nhóm mới và khởi tạo Sortable cho nó
    renderGroups(); 
}

async function deleteGroup(name) {
    if (!confirm(`Bạn có chắc muốn xoá nhóm "${name}" không? Toàn bộ sản phẩm trong nhóm này cũng sẽ bị xóa!`)) return;

    document.getElementById('loading').style.display = 'block';
    document.getElementById('errorMessage').textContent = '';

    try {
        const groupToDelete = currentProductGroups.find(g => g.group === name);
        if (groupToDelete) {
            for (const product of groupToDelete.products) {
                const res = await fetch(`/delete-product/${product.sku}`, { method: 'DELETE' });
                if (!res.ok) {
                    console.error(`Failed to delete product ${product.sku} during group deletion.`);
                }
            }
        }
        currentProductGroups = currentProductGroups.filter(g => g.group !== name);
        await saveGroupsToBackend();
        alert(`Nhóm "${name}" và các sản phẩm của nó đã được xóa.`);
        renderGroups(); // Render lại sau khi xóa để cập nhật UI
    } catch (e) {
        document.getElementById('errorMessage').textContent = 'Lỗi khi xóa nhóm: ' + e.message;
        console.error('Error deleting group:', e);
    } finally {
        document.getElementById('loading').style.display = 'none';
    }
}

async function renameGroup(oldName) {
    const newName = prompt('Nhập tên mới cho nhóm:', oldName);
    if (!newName || newName.trim() === '') {
        alert('Tên nhóm không được để trống.');
        return;
    }
    if (newName === oldName) return;
    if (currentProductGroups.some(g => g.group === newName)) {
        alert('Tên nhóm mới đã tồn tại.');
        return;
    }

    const groupToRename = currentProductGroups.find(g => g.group === oldName);
    if (groupToRename) {
        groupToRename.group = newName;
        await saveGroupsToBackend();
        renderGroups(); // Render lại để cập nhật tên nhóm trên UI
    }
}

function toggleGroupVisibility(groupDiv) {
    const productListContainer = groupDiv.querySelector('.product-list-container');
    const toggleButton = groupDiv.querySelector('.toggle-group-btn');

    if (productListContainer.classList.contains('hidden')) {
        productListContainer.classList.remove('hidden');
        toggleButton.innerHTML = '<i class="fas fa-minus"></i>'; // Icon dấu trừ
    }
    else {
        productListContainer.classList.add('hidden');
        toggleButton.innerHTML = '<i class="fas fa-plus"></i>'; // Icon dấu cộng
    }
}

// Cập nhật hàm toggleMoveMode
function toggleMoveMode() {
    moveMode = !moveMode;
    const moveButton = document.querySelector('button[onclick="toggleMoveMode()"]');

    if (moveMode) {
        showNotification('Chế độ di chuyển sản phẩm và nhóm đã BẬT', 'on'); // Không có duration, nên sẽ cố định
        moveButton.style.backgroundColor = '#6f42c1'; // Màu tím cho nút khi bật
    } else {
        showNotification('Chế độ di chuyển sản phẩm và nhóm đã TẮT', 'off', 2000); // Tự động ẩn sau 2s
        moveButton.style.backgroundColor = '#6c757d'; // Màu xám hoặc màu mặc định khác cho nút khi tắt
    }

    // Cập nhật trạng thái disabled của tất cả các Sortable instances
    // Sortable cho nhóm
    if (sortableGroupInstance) {
        sortableGroupInstance.option('disabled', !moveMode);
    }
    // Sortable cho từng danh sách sản phẩm trong nhóm
    for (const groupName in sortableProductInstances) {
        if (sortableProductInstances.hasOwnProperty(groupName)) {
            sortableProductInstances[groupName].option('disabled', !moveMode);
        }
    }
}

// --- Search/Filter Function ---
function filterProducts() {
    currentFilterQuery = document.getElementById('searchBox').value.toLowerCase().trim();
    let totalVisibleProducts = 0;

    document.querySelectorAll('.product-group').forEach(groupDiv => {
        let groupHasVisibleProducts = false;
        const productRows = groupDiv.querySelectorAll('.product-list-container tbody tr');

        productRows.forEach(row => {
            const nameCell = row.querySelector('.name');
            const name = nameCell ? nameCell.innerText.toLowerCase() : '';

            if (name.includes(currentFilterQuery)) {
                row.style.display = '';
                groupHasVisibleProducts = true;
                totalVisibleProducts++;

                // Highlight text if query exists
                if (currentFilterQuery) {
                    const originalText = nameCell.dataset.originalText || nameCell.innerText;
                    if (!nameCell.dataset.originalText) {
                        nameCell.dataset.originalText = originalText;
                    }
                    const highlightedText = originalText.replace(new RegExp(currentFilterQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), match => `<span class="highlight">${match}</span>`);
                    nameCell.innerHTML = highlightedText;
                } else {
                    // Remove highlight when query is empty
                    if (nameCell.dataset.originalText) {
                        nameCell.innerText = nameCell.dataset.originalText;
                        delete nameCell.dataset.originalText;
                    }
                }
            } else {
                row.style.display = 'none';
                // Ensure highlight is removed even if hidden
                if (nameCell && nameCell.dataset.originalText) {
                    nameCell.innerText = nameCell.dataset.originalText;
                    delete nameCell.dataset.originalText;
                }
            }
        });

        // Hide/show group based on filter
        if (currentFilterQuery.length > 0 && !groupHasVisibleProducts) {
            groupDiv.style.display = 'none';
        } else {
            groupDiv.style.display = '';
        }
    });

    // Update footer text based on filter
    const totalProductsTextElement = document.getElementById('totalProductsText');
    if (totalProductsTextElement) {
        if (currentFilterQuery === '') {
            const totalUnfilteredProducts = currentProductGroups.reduce((acc, g) => acc + g.products.length, 0);
            totalProductsTextElement.innerText = `Tổng cộng: ${totalUnfilteredProducts} sản phẩm`;
        } else {
            totalProductsTextElement.innerText = `Tổng cộng: ${totalVisibleProducts} sản phẩm (đã lọc)`;
        }
    }
}


// --- Save Data to Backend ---
async function saveGroupsToBackend() {
    try {
        const cleanedGroups = currentProductGroups.map(group => ({
            group: group.group,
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

// --- Initial Load ---
document.addEventListener('DOMContentLoaded', () => {
    loadGroups();
    // Xóa hoặc comment dòng này để thông báo "TẮT" không hiện lên khi tải trang
    // showNotification('Chế độ di chuyển sản phẩm và nhóm đã TẮT', 'off', 2000); 
});