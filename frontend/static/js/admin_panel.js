const adminState = {
  categories: [],
  products: [],
  role: null,
  settingsDraft: {},
};

// esc() and safeHTML() are defined globally in main.js
const money = value => `RWF ${Number(value || 0).toLocaleString('en-RW', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const ADMIN_REVENUE_CURRENCY_KEY = 'hf-admin-revenue-currency';
function adminRevenueCurrency() {
  const saved = localStorage.getItem(ADMIN_REVENUE_CURRENCY_KEY);
  return currencyCodes.includes(saved) ? saved : selectedCurrency;
}

function revenueMetric(value) {
  const currency = adminRevenueCurrency();
  return `<div class="metric"><span>Revenue (30d)</span><strong id="admin-revenue-value">${esc(formatCurrencyFromRwf(value, currency))}</strong></div>`;
}

function renderAdminRevenueCurrencyOptions() {
  const select = document.getElementById('admin-revenue-currency');
  if (!select) return;
  select.innerHTML = currencyCodes.map(code =>
    `<option value="${code}" ${code === adminRevenueCurrency() ? 'selected' : ''}>${code}</option>`
  ).join('');
}

const orderMoney = order => order.payment_amount != null
  ? formatCurrencyAmount(order.payment_amount, order.payment_currency || 'RWF')
  : formatCurrencyFromRwf(order.total_price);
const customerSpendingText = customer => (customer.spending_by_currency || []).map(({ currency, amount }) => {
  try { return formatCurrencyAmount(amount, currency); }
  catch { return `${currency} ${Number(amount || 0).toFixed(2)}`; }
}).join(' · ') || '—';

async function adminFetch(path, options = {}) {
  const res = await apiFetch(`/admin/${path}`, options);
  if (res.status === 401 || res.status === 403) {
    document.getElementById('admin-auth-warning').style.display = 'block';
  }
  const originalJson = res.json.bind(res);
  res.json = async () => {
    try { return await originalJson(); }
    catch { return {}; }
  };
  return res;
}

function readableApiError(payload, fallback) {
  if (!payload || typeof payload !== 'object') return fallback;
  const messages = Object.entries(payload).map(([field, value]) => {
    const text = Array.isArray(value) ? value.join(', ')
      : typeof value === 'string' ? value : JSON.stringify(value);
    return field === 'detail' || field === 'error' ? text : `${field}: ${text}`;
  }).filter(Boolean);
  return messages.join(' · ') || fallback;
}

// ── Role gating ──
const ROLE_TABS = {
  super_admin:     ['dashboard', 'products', 'archives', 'orders', 'shipments', 'customers', 'refunds', 'inventory', 'reports', 'transactions', 'settings'],
  product_manager: ['dashboard', 'products', 'archives', 'inventory', 'reports'],
  order_manager:   ['dashboard', 'orders', 'shipments', 'customers', 'refunds', 'transactions', 'reports'],
};

async function loadAdminRole() {
  const res = await adminFetch('me/');
  if (!res.ok) return;
  const data = await res.json();
  adminState.role = data.role;
  const allowed = ROLE_TABS[data.role] || [];
  document.querySelectorAll('.admin-tab').forEach(btn => {
    btn.style.display = allowed.includes(btn.dataset.tab) ? '' : 'none';
  });
  const saveBtn = document.getElementById('settings-save-btn');
  if (saveBtn && data.role === 'super_admin') saveBtn.style.display = '';
  if (allowed.length) showView(allowed[0]);
}

function showView(name) {
  document.querySelectorAll('.admin-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === name));
  document.querySelectorAll('.admin-view').forEach(view => view.classList.toggle('active', view.id === `tab-${name}`));
}

function metric(label, value) {
  return `<div class="metric"><span>${esc(String(label))}</span><strong>${esc(String(value))}</strong></div>`;
}

// ── Dashboard charts (Chart.js instances) ────────────────────────────────────
const _charts = {};
function _mkChart(id, config) {
  if (_charts[id]) { _charts[id].destroy(); }
  const canvas = document.getElementById(id);
  if (!canvas) return;
  _charts[id] = new Chart(canvas.getContext('2d'), config);
}

function _chartOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { labels: { color: '#aaa' } } },
    scales: {
      x: { ticks: { color: '#aaa' }, grid: { color: '#222' } },
      y: { ticks: { color: '#aaa' }, grid: { color: '#222' }, beginAtZero: true },
    },
  };
}

// ── Dashboard filter helpers ──────────────────────────────────────────────────
function _dashFilters() {
  const p = new URLSearchParams();
  const from = document.getElementById('filter-from')?.value;
  const to   = document.getElementById('filter-to')?.value;
  const cat  = document.getElementById('filter-category')?.value;
  if (from) p.set('from', from);
  if (to)   p.set('to',   to);
  if (cat)  p.set('category', cat);
  return p.toString() ? '?' + p.toString() : '';
}

function resetDashboardFilters() {
  ['filter-from','filter-to','filter-category'].forEach(id => {
    const e = document.getElementById(id);
    if (e) e.value = '';
  });
  loadDashboard();
}

async function _populateDashboardFilters() {
  // Categories
  const catSel = document.getElementById('filter-category');
  if (catSel && catSel.options.length <= 1) {
    const res = await adminFetch('categories/');
    if (res.ok) {
      const cats = await res.json();
      cats.forEach(c => {
        const o = document.createElement('option');
        o.value = esc(c.slug); o.textContent = esc(c.name);
        catSel.appendChild(o);
      });
    }
  }
}

// ── CSV export ────────────────────────────────────────────────────────────────
function exportDashboardCSV() {
  const rows = [['Metric', 'Value']];
  document.querySelectorAll('#metric-grid .metric').forEach(m => {
    const label = m.querySelector('span')?.textContent || '';
    const value = m.querySelector('strong')?.textContent || '';
    rows.push([label, value]);
  });
  const csv = rows.map(r => r.map(c => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dashboard-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// ── Auto-refresh ──────────────────────────────────────────────────────────────
let _autoRefreshTimer = null;
function _startAutoRefresh() {
  if (_autoRefreshTimer) clearInterval(_autoRefreshTimer);
  _autoRefreshTimer = setInterval(() => {
    if (document.getElementById('tab-dashboard')?.classList.contains('active')) {
      loadDashboard();
    }
  }, 60_000);
}

async function loadDashboard() {
  const qs = _dashFilters();
  const trendRange = document.getElementById('trend-range')?.value || 'weekly';
  const topMetric  = document.getElementById('top-metric')?.value  || 'revenue';

  const [dashRes, trendRes, topRes, userRes] = await Promise.all([
    adminFetch(`dashboard/${qs}`),
    apiFetch(`/analytics/sales-trend/?range=${trendRange}`),
    apiFetch(`/analytics/top-products/?metric=${topMetric}&limit=8`),
    apiFetch(`/analytics/revenue-per-user/?limit=10`),
  ]);

  // ── KPI cards ──
  const metricGrid = document.getElementById('metric-grid');
  if (dashRes.ok && metricGrid) {
    const data = await dashRes.json();
    const m = data.metrics || {};
    metricGrid.innerHTML = [
      revenueMetric(m.revenue),
      metric('Total Orders',     m.orders),
      metric('Pending Orders',   m.pending_orders),
      metric('Customers',        m.customers),
      metric('Low Stock',        m.low_stock),
      metric('Visible Products', m.active_products),
    ].join('');
  }

  // ── Sales trend chart ──
  if (trendRes.ok) {
    const t = await trendRes.json();
    const revenueCurrency = adminRevenueCurrency();
    _mkChart('trend-canvas', {
      type: 'line',
      data: {
        labels: t.labels,
        datasets: [
          { label: `Revenue (${revenueCurrency})`, data: t.revenue.map(value => currencyValueFromRwf(value, revenueCurrency)), borderColor: '#c8cdd3', backgroundColor: 'rgba(200, 205, 211,0.12)', tension: 0.3, fill: true, yAxisID: 'y' },
          { label: 'Orders',      data: t.orders,  borderColor: '#4caf50', backgroundColor: 'rgba(76,175,80,0.08)',   tension: 0.3, fill: false, yAxisID: 'y1' },
        ],
      },
      options: { ..._chartOptions(),
        scales: {
          x:  { ticks: { color: '#aaa' }, grid: { color: '#222' } },
          y:  { ticks: { color: '#aaa' }, grid: { color: '#222' }, beginAtZero: true, position: 'left' },
          y1: { ticks: { color: '#4caf50' }, grid: { drawOnChartArea: false }, beginAtZero: true, position: 'right' },
        },
      },
    });
  }

  // ── Top products chart ──
  if (topRes.ok) {
    const tp = await topRes.json();
    _mkChart('top-products-canvas', {
      type: 'bar',
      data: {
        labels: tp.items.map(p => p.name),
        datasets: [{
          label: topMetric === 'revenue' ? `Revenue (${selectedCurrency})` : 'Units Sold',
          data:  tp.items.map(p => topMetric === 'revenue' ? currencyValueFromRwf(p.revenue) : p.quantity),
          backgroundColor: 'rgba(200, 205, 211,0.7)',
          borderColor: '#c8cdd3', borderWidth: 1,
        }],
      },
      options: _chartOptions(),
    });
  }

  // ── Revenue per user chart + table ──
  if (userRes.ok) {
    const users = await userRes.json();
    _mkChart('revenue-user-canvas', {
      type: 'bar',
      data: {
        labels: users.map(u => u.username),
        datasets: [{ label: `Total Spent (${selectedCurrency})`, data: users.map(u => currencyValueFromRwf(u.total)), backgroundColor: 'rgba(76,175,80,0.7)', borderColor: '#4caf50', borderWidth: 1 }],
      },
      options: _chartOptions(),
    });
    const tbody = document.getElementById('top-customers-table');
    if (tbody) {
      tbody.innerHTML = users.length
        ? users.map((u, i) => `
            <tr>
              <td>${i + 1}</td>
              <td>${esc(u.username)}</td>
              <td style="color:var(--muted);font-size:0.85rem">${esc(u.email)}</td>
              <td>${esc(u.orders)}</td>
              <td style="color:var(--gold);font-weight:600">${money(u.total)}</td>
            </tr>`).join('')
        : '<tr><td colspan="5" style="color:var(--muted)">No customer data yet.</td></tr>';
    }
  }

  await _populateDashboardFilters();
}

async function loadCategories() {
  const res = await adminFetch('categories/');
  if (!res.ok) return;
  adminState.categories = await res.json();

  // Update product form dropdown
  const catSelect = document.getElementById('product-category');
  if (catSelect) {
    catSelect.innerHTML = adminState.categories
      .map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
      .join('');
  }

  // Update category pill list
  const catList = document.getElementById('category-list');
  if (catList) {
    catList.innerHTML = adminState.categories.length
      ? adminState.categories.map(c =>
          `<span class="category-admin-item"><span><strong>${esc(c.name)}</strong> <small>(${Number(c.product_count || 0)} products)</small></span><span class="category-admin-actions"><button type="button" class="btn btn-dark" onclick="editCategory(${Number(c.id)})">Edit</button><button type="button" class="btn btn-dark" onclick="deleteCategory(${Number(c.id)})">Delete</button></span></span>`
        ).join('')
      : '<span style="color:var(--muted);font-size:0.9rem">No categories yet.</span>';
  }

  // Also refresh the dashboard filter dropdown
  const filterCat = document.getElementById('filter-category');
  if (filterCat) {
    const current = filterCat.value;
    filterCat.innerHTML = '<option value="">All categories</option>' +
      adminState.categories.map(c =>
        `<option value="${esc(c.slug)}" ${current === c.slug ? 'selected' : ''}>${esc(c.name)}</option>`
      ).join('');
  }
}

async function loadProducts() {
  const res = await adminFetch('products/');
  if (!res.ok) {
    showToast(readableApiError(await res.json(), `Products could not load (${res.status}).`));
    return;
  }
  adminState.products = await res.json();
  document.getElementById('products-table').innerHTML = adminState.products.map(p => `
    <tr>
      <td>${esc(p.name)}</td>
      <td>${esc(p.category_name)}</td>
      <td>${money(p.price)}</td>
      <td>${esc(p.stock)}</td>
      <td>${p.is_active ? 'Visible' : 'Hidden'}</td>
      <td class="table-actions">
        <button class="btn btn-dark" data-id="${esc(p.id)}" onclick="editProduct(${Number(p.id)})">Edit</button>
        <button class="btn btn-dark" data-id="${esc(p.id)}" onclick="deleteProduct(${Number(p.id)})">Delete</button>
      </td>
    </tr>
  `).join('');
}

function resetProductForm() {
  document.getElementById('product-form').reset();
  document.getElementById('product-id').value = '';
  document.getElementById('product-active').checked = true;
  document.getElementById('product-images-current').innerHTML = '';
}

function editProduct(id) {
  const p = adminState.products.find(item => item.id === id);
  if (!p) return;
  document.getElementById('product-id').value = p.id;
  document.getElementById('product-name').value = p.name;
  document.getElementById('product-slug').value = p.slug;
  document.getElementById('product-category').value = p.category;
  document.getElementById('product-price').value = p.price;
  document.getElementById('product-stock').value = p.stock;
  document.getElementById('product-shipping-days').value = p.shipping_days || 3;
  document.getElementById('product-description').value = p.description;
  document.getElementById('product-featured').checked = p.is_featured;
  document.getElementById('product-active').checked = p.is_active;
  const existingImages = Array.isArray(p.images) && p.images.length ? p.images : (p.image_url ? [p.image_url] : []);
  document.getElementById('product-images-current').innerHTML = existingImages.length
    ? `<small>Current gallery (${existingImages.length}/4)</small><div class="admin-product-image-thumbnails">${existingImages.map(url => `<img src="${esc(url)}" alt="${esc(p.name)}" />`).join('')}</div>`
    : '<small>No images uploaded yet.</small>';
  showView('products');
}

async function deleteProduct(id) {
  if (!confirm('Delete this product?')) return;
  const res = await adminFetch(`products/${id}/`, { method: 'DELETE' });
  if (res.ok) {
    showToast('Product deleted.');
    loadProducts();
  }
}

async function saveProduct(e) {
  e.preventDefault();
  const id = document.getElementById('product-id').value;
  const fd = new FormData();
  fd.append('name', document.getElementById('product-name').value);
  fd.append('slug', document.getElementById('product-slug').value);
  fd.append('category', document.getElementById('product-category').value);
  fd.append('price', document.getElementById('product-price').value);
  fd.append('stock', document.getElementById('product-stock').value);
  fd.append('shipping_days', document.getElementById('product-shipping-days').value || '3');
  fd.append('description', document.getElementById('product-description').value);
  fd.append('is_featured', document.getElementById('product-featured').checked ? 'true' : 'false');
  fd.append('is_active', document.getElementById('product-active').checked ? 'true' : 'false');
  const images = Array.from(document.querySelectorAll('.product-image-input'))
    .flatMap(input => Array.from(input.files || []));
  if (images.length > 4) { showToast('Choose no more than four product images.'); return; }
  if (!id && !images.length) { showToast('Choose at least one image for this product.'); return; }
  images.forEach(image => fd.append('images', image));
  const res = await adminFetch(id ? `products/${id}/` : 'products/', { method: id ? 'PATCH' : 'POST', body: fd });
  if (res.ok) {
    showToast('Product saved.');
    resetProductForm();
    loadProducts();
    loadDashboard();
  } else {
    showToast(readableApiError(await res.json(), `Product could not be saved (${res.status}).`));
  }
}

async function addCategory(e) {
  e.preventDefault();
  const id = document.getElementById('category-id').value;
  const name = document.getElementById('category-name').value.trim();
  const slug = document.getElementById('category-slug').value.trim();
  if (!name || !slug) { showToast('Name and slug are required.'); return; }
  const res = await adminFetch(id ? `categories/${Number(id)}/` : 'categories/', {
    method: id ? 'PATCH' : 'POST',
    body: JSON.stringify({ name, slug }),
  });
  if (res.ok) {
    resetCategoryForm();
    await loadCategories();
    await loadProducts();
    showToast(id ? `Category "${name}" updated.` : `Category "${name}" added.`);
  } else {
    let msg = 'Category could not be saved.';
    try {
      const err = await res.clone().json();
      const flat = Object.values(err).flat().join(' ');
      if (flat) msg = flat;
    } catch {}
    showToast(msg);
  }
}

function editCategory(categoryId) {
  const category = adminState.categories.find(item => Number(item.id) === Number(categoryId));
  if (!category) return;
  document.getElementById('category-id').value = category.id;
  document.getElementById('category-name').value = category.name;
  document.getElementById('category-slug').value = category.slug;
  document.getElementById('category-submit-btn').textContent = 'Save Category';
  document.getElementById('category-cancel-btn').style.display = '';
  document.getElementById('category-name').focus();
}

function resetCategoryForm() {
  document.getElementById('category-form').reset();
  document.getElementById('category-id').value = '';
  document.getElementById('category-submit-btn').textContent = 'Add Category';
  document.getElementById('category-cancel-btn').style.display = 'none';
}

async function deleteCategory(categoryId) {
  const category = adminState.categories.find(item => Number(item.id) === Number(categoryId));
  if (!category) return;
  const count = Number(category.product_count || 0);
  if (count) {
    showToast(`Move or delete the ${count} product(s) in “${category.name}” before deleting this category.`);
    return;
  }
  if (!confirm(`Delete category “${category.name}”?`)) return;
  const res = await adminFetch(`categories/${Number(categoryId)}/`, { method: 'DELETE' });
  if (res.ok) {
    if (Number(document.getElementById('category-id').value) === Number(categoryId)) resetCategoryForm();
    await loadCategories();
    showToast(`Category "${category.name}" deleted.`);
    return;
  }
  let message = 'Category could not be deleted.';
  try { message = (await res.json()).detail || message; } catch {}
  showToast(message);
}

async function loadOrders() {
  const res = await adminFetch('orders/');
  if (!res.ok) return;
  const orders = await res.json();
  window._adminOrders = orders;
  if ((document.getElementById('order-search')?.value || '').trim()) filterOrders();
  else renderOrders(orders);
}

function filterOrders() {
  const query = (document.getElementById('order-search')?.value || '').trim().toLowerCase();
  const matches = (window._adminOrders || []).filter(order =>
    String(order.id).includes(query) ||
    (order.customer_name || '').toLowerCase().includes(query) ||
    (order.customer_email || '').toLowerCase().includes(query) ||
    (order.customer_username || '').toLowerCase().includes(query)
  );
  renderOrders(matches, Boolean(query));
}

function renderOrders(orders, filtered = false) {
  const table = document.getElementById('orders-table');
  if (!table) return;
  const statuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
  if (!orders.length) {
    table.innerHTML = `<tr><td colspan="8" class="muted">${filtered ? 'No orders match your search.' : 'No orders found.'}</td></tr>`;
    return;
  }
  table.innerHTML = orders.map(o => `
    <tr>
      <td>#${Number(o.id)}</td>
      <td>${esc(o.customer_name)}${o.customer_username ? `<br><small>@${esc(o.customer_username)}</small>` : ''}<br><small>${esc(o.customer_email)}</small></td>
      <td>${orderMoney(o)}</td>
      <td>
        <select class="status-select" onchange="updateOrderStatus(${Number(o.id)}, this.value)">
          ${statuses.map(s => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td>${esc(o.payment_reference || 'No reference submitted')}</td>
      <td>${o.payment_proof_url ? `<a href="${esc(o.payment_proof_url)}" target="_blank" rel="noopener">View screenshot</a>` : '<span class="muted">None uploaded</span>'}</td>
      <td>${o.shipment?.tracking_number ? `<strong>${esc(o.shipment.tracking_number)}</strong><br><small>${esc(o.shipment.status || 'pending')}</small>` : '<span class="muted">Not set</span>'}</td>
      <td style="white-space:nowrap"><button class="btn btn-dark" onclick="openTrackingEditor(${Number(o.id)})">Tracking</button> <button class="btn btn-dark" onclick="printInvoice(${Number(o.id)})">Print Invoice</button> <button class="btn btn-dark" onclick="downloadInvoice(${Number(o.id)})">Download PDF</button></td>
    </tr>
  `).join('');
}

async function loadShipments() {
  const table = document.getElementById('shipments-table');
  if (!table) return;
  const res = await adminFetch('shipments/');
  if (!res.ok) {
    table.innerHTML = '<tr><td colspan="9" class="muted">Could not load shipments.</td></tr>';
    return;
  }
  window._adminShipments = await res.json();
  filterShipments();
}

function filterShipments() {
  const q = (document.getElementById('shipment-search')?.value || '').trim().toLowerCase();
  const rows = (window._adminShipments || []).filter(order => {
    const shipment = order.shipment || {};
    return [order.id, order.customer_name, order.customer_username, order.customer_email,
      shipment.tracking_number, shipment.current_location].some(value => String(value || '').toLowerCase().includes(q));
  });
  const table = document.getElementById('shipments-table');
  if (!table) return;
  if (!rows.length) {
    table.innerHTML = `<tr><td colspan="9" class="muted">${q ? 'No shipments match your search.' : 'No confirmed orders need shipment tracking yet.'}</td></tr>`;
    return;
  }
  table.innerHTML = rows.map(order => {
    const shipment = order.shipment || {};
    const status = shipment.status || 'pending';
    const eta = shipment.estimated_arrival ? new Date(`${shipment.estimated_arrival}T00:00:00`).toLocaleDateString() : 'Not set';
    const updated = shipment.updated_at ? new Date(shipment.updated_at).toLocaleString() : 'Not updated';
    return `<tr>
      <td>#${Number(order.id)}</td>
      <td>${esc(order.customer_name)}<br><small>${esc(order.customer_email || order.customer_username || '')}</small></td>
      <td>${esc(order.status)}</td>
      <td>${shipment.tracking_number ? `<code>${esc(shipment.tracking_number)}</code>` : '<span class="muted">Not set</span>'}</td>
      <td><span class="pill">${esc(status.replace('_', ' '))}</span></td>
      <td>${esc(shipment.current_location || '—')}</td>
      <td>${esc(eta)}</td>
      <td>${esc(updated)}</td>
      <td><button type="button" class="btn btn-gold" onclick="openTrackingEditor(${Number(order.id)})">Update tracking</button></td>
    </tr>`;
  }).join('');
}

function openTrackingEditor(orderId) {
  const order = [...(window._adminOrders || []), ...(window._adminShipments || [])]
    .find(item => Number(item.id) === Number(orderId));
  if (!order) { showToast('Order details are unavailable. Refresh the Orders page and try again.'); return; }
  const shipment = order.shipment || {};
  document.getElementById('tracking-order-id').value = orderId;
  document.getElementById('tracking-modal-title').textContent = `Shipment for Order #${orderId}`;
  document.getElementById('tracking-number').value = shipment.tracking_number || '';
  document.getElementById('tracking-status').value = shipment.status || 'pending';
  document.getElementById('tracking-location').value = shipment.current_location || '';
  document.getElementById('tracking-arrival').value = shipment.estimated_arrival || '';
  document.getElementById('admin-tracking-modal').style.display = 'flex';
}

function closeTrackingModal(event) {
  if (!event || event.target === event.currentTarget) {
    document.getElementById('admin-tracking-modal').style.display = 'none';
  }
}

async function saveAdminTracking(event) {
  event.preventDefault();
  const orderId = document.getElementById('tracking-order-id').value;
  const payload = {
    tracking_number: document.getElementById('tracking-number').value.trim(),
    status: document.getElementById('tracking-status').value,
    current_location: document.getElementById('tracking-location').value.trim(),
    estimated_arrival: document.getElementById('tracking-arrival').value || null,
  };
  const button = event.submitter;
  if (button) { button.disabled = true; button.textContent = 'Saving…'; }
  try {
    const res = await adminFetch(`orders/${orderId}/tracking/`, { method: 'PATCH', body: JSON.stringify(payload) });
    if (!res.ok) {
      let message = 'Shipment update failed.';
      try {
        const error = await res.json();
        message = Object.values(error).flat().join(' ') || message;
      } catch {}
      showToast(message);
      return;
    }
    closeTrackingModal();
    showToast('Shipment tracking updated.');
    await loadOrders();
    await loadShipments();
  } finally {
    if (button) { button.disabled = false; button.textContent = 'Save Shipment'; }
  }
}

async function updateOrderStatus(id, status) {
  const res = await adminFetch(`orders/${id}/status/`, { method: 'PATCH', body: JSON.stringify({ status }) });
  showToast(res.ok ? 'Order updated.' : 'Order update failed.');
}

async function downloadInvoice(id) {
  const res = await adminFetch(`orders/${id}/invoice/`);
  if (!res.ok) { showToast('Could not generate invoice PDF.'); return; }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `invoice-${id}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function printInvoice(id) {
  const invoiceTab = window.open('about:blank', '_blank');
  if (!invoiceTab) { showToast('Allow pop-ups to open the printable invoice.'); return; }
  const res = await adminFetch(`orders/${id}/invoice/`);
  if (!res.ok) {
    invoiceTab.close();
    showToast('Could not generate invoice PDF.');
    return;
  }
  const url = URL.createObjectURL(await res.blob());
  invoiceTab.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ── Customers ────────────────────────────────────────────────────────────────
let _allCustomers = [];

async function loadCustomers() {
  const res = await adminFetch('customers/');
  if (!res.ok) {
    document.getElementById('customers-table').innerHTML = '<tr><td colspan="8" class="muted">Failed to load customers.</td></tr>';
    return;
  }
  _allCustomers = await res.json();
  renderCustomers(_allCustomers);
}

async function loadArchiveMedia() {
  const container = document.getElementById('archive-items');
  if (!container) return;
  const res = await adminFetch('archives/');
  if (!res.ok) {
    container.innerHTML = '<p class="muted">Could not load archive items. Please check your admin access.</p>';
    return;
  }
  const items = await res.json();
  if (!items.length) {
    container.innerHTML = '<p class="muted">No archive items yet. Upload a picture or video above.</p>';
    return;
  }
  container.innerHTML = items.map(item => {
    const mediaItems = item.media_items?.length ? item.media_items : [{
      media_type: item.media_type, image_url: item.image_url, video_url: item.video_url, is_muted: item.is_muted,
    }];
    return `
    <article class="archive-admin-card">
      <div class="archive-admin-preview ${mediaItems.length > 1 ? 'archive-admin-gallery' : ''}">
        ${mediaItems.map(media => media.media_type === 'video'
          ? `<video src="${esc(media.video_url)}" controls preload="metadata" ${media.is_muted ? 'muted' : ''}></video>`
          : `<img src="${esc(media.image_url)}" alt="${esc(item.title)}" loading="lazy" />`).join('')}
      </div>
      <div class="archive-admin-copy">
        <h2>${esc(item.title)}</h2>
        ${item.caption ? `<p>${esc(item.caption)}</p>` : ''}
        ${mediaItems.length < 3 ? `<label class="btn btn-dark archive-add-media">Add photos/videos<input type="file" accept="image/*,video/*" multiple data-archive-add-media="${Number(item.id)}" data-current-count="${mediaItems.length}" /></label>` : '<small>Maximum 3 media items reached.</small>'}
        ${mediaItems.some(media => media.media_type === 'video') ? `<label><input type="checkbox" data-archive-action="muted" data-archive-id="${Number(item.id)}" ${item.is_muted ? 'checked' : ''} /> Mute video on Archives page</label>` : ''}
        <label><input type="checkbox" data-archive-action="featured" data-archive-id="${Number(item.id)}" ${item.is_featured ? 'checked' : ''} /> Feature on homepage</label>
        <label><input type="checkbox" data-archive-action="active" data-archive-id="${Number(item.id)}" ${item.is_active ? 'checked' : ''} /> Visible in Archives</label>
        <button class="btn btn-dark" type="button" data-archive-action="delete" data-archive-id="${Number(item.id)}">Delete</button>
      </div>
    </article>`;
  }).join('');
  container.onchange = async event => {
    const addMediaInput = event.target.closest('input[data-archive-add-media]');
    if (addMediaInput && container.contains(addMediaInput)) {
      const files = [...addMediaInput.files];
      if (!files.length) return;
      if (files.length + Number(addMediaInput.dataset.currentCount) > 3) {
        showToast('Each archive post can contain no more than three photos or videos.');
        addMediaInput.value = '';
        return;
      }
      const payload = new FormData();
      files.forEach(file => payload.append('media_files', file));
      addMediaInput.disabled = true;
      try {
        const response = await adminFetch(`archives/${Number(addMediaInput.dataset.archiveAddMedia)}/`, {
          method: 'PATCH', body: payload,
        });
        if (response.ok) {
          showToast(`${files.length} media item${files.length === 1 ? '' : 's'} added to archive post.`);
          loadArchiveMedia();
        } else {
          const data = await response.json();
          showToast(data.detail || data.media_files || 'Could not add media to archive post.');
        }
      } catch (error) {
        showToast(error.message || 'Could not add media to archive post.');
      } finally {
        addMediaInput.disabled = false;
        addMediaInput.value = '';
      }
      return;
    }
    const input = event.target.closest('input[data-archive-action]');
    if (!input || !container.contains(input)) return;
    const field = { featured: 'is_featured', active: 'is_active', muted: 'is_muted' }[input.dataset.archiveAction];
    const previewVideos = input.dataset.archiveAction === 'muted'
      ? input.closest('.archive-admin-card')?.querySelectorAll('video') : [];
    previewVideos?.forEach(video => { video.muted = input.checked; });
    const response = await adminFetch(`archives/${Number(input.dataset.archiveId)}/`, {
      method: 'PATCH', body: JSON.stringify({ [field]: input.checked }),
    });
    if (!response.ok) {
      input.checked = !input.checked;
      previewVideos?.forEach(video => { video.muted = input.checked; });
      showToast('Could not update archive item.');
    }
  };
  container.onclick = async event => {
    const button = event.target.closest('button[data-archive-action="delete"]');
    if (!button || !container.contains(button)) return;
    if (!confirm('Delete this archive item?')) return;
    button.disabled = true;
    button.textContent = 'Deleting…';
    const response = await adminFetch(`archives/${Number(button.dataset.archiveId)}/`, { method: 'DELETE' });
    if (response.ok) {
      button.closest('.archive-admin-card')?.remove();
      if (!container.querySelector('.archive-admin-card')) {
        container.innerHTML = '<p class="muted">No archive items yet. Upload a picture or video above.</p>';
      }
      showToast('Archive item and media deleted.');
    } else {
      const data = await response.json();
      button.disabled = false;
      button.textContent = 'Delete';
      showToast(readableApiError(data, `Could not delete archive item (${response.status}).`));
    }
  };
}

async function saveArchiveMedia(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const files = [...document.getElementById('archive-media').files];
  if (!files.length) { showToast('Choose at least one picture or video.'); return; }
  if (files.length > 3) { showToast('Choose no more than three photos or videos per post.'); return; }
  const payload = new FormData();
  payload.append('title', document.getElementById('archive-title').value.trim());
  payload.append('caption', document.getElementById('archive-caption').value.trim());
  payload.append('is_muted', String(document.getElementById('archive-muted').checked));
  payload.append('is_featured', String(document.getElementById('archive-featured').checked));
  payload.append('is_active', String(document.getElementById('archive-active').checked));
  files.forEach(file => payload.append('media_files', file));
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  submit.textContent = `Uploading ${files.length} media item${files.length === 1 ? '' : 's'}…`;
  try {
    const res = await adminFetch('archives/', { method: 'POST', body: payload });
    if (!res.ok) {
      const data = await res.json();
      showToast(data.detail || data.media_files || data.image?.[0] || data.video?.[0] || 'Could not post archive item.');
      return;
    }
    form.reset();
    document.getElementById('archive-active').checked = true;
    document.getElementById('archive-muted').checked = true;
    showToast('Archive post published.');
    loadArchiveMedia();
  } catch (error) {
    showToast(error.message || 'Archive upload failed.');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Post to Archives';
  }
}

function filterCustomers() {
  const q = (document.getElementById('customer-search')?.value || '').toLowerCase();
  renderCustomers(q ? _allCustomers.filter(c =>
    c.username.toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q) || customerIdLabel(c.customer_id).toLowerCase().includes(q)
  ) : _allCustomers);
}

function customerIdLabel(id) {
  return `CUS-${String(id).padStart(6, '0')}`;
}

function renderCustomers(customers) {
  const tbody = document.getElementById('customers-table');
  if (!tbody) return;
  if (!customers.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="muted">No customers found.</td></tr>';
    return;
  }
  tbody.innerHTML = customers.map(c => `
    <tr>
      <td>${esc(customerIdLabel(c.customer_id))}</td>
      <td>${esc(c.username)}${c.admin_role ? `<br><small style="color:var(--gold)">${esc(c.admin_role)}</small>` : ''}</td>
      <td style="color:var(--muted);font-size:0.85rem">${esc(c.email || '—')}</td>
      <td>${esc(c.order_count || 0)}</td>
      <td style="color:var(--gold);font-weight:600">${esc(customerSpendingText(c))}</td>
      <td><span class="pill ${c.is_active ? '' : 'pill-red'}">${c.is_active ? 'Active' : 'Inactive'}</span></td>
      <td style="color:var(--muted);font-size:0.8rem">${esc(formatAdminDate(c.date_joined))}</td>
      <td class="table-actions">
        <button class="btn btn-dark" type="button" data-customer-action="orders" data-customer-id="${Number(c.id)}" data-customer-name="${esc(c.username)}">Orders</button>
        <button class="btn btn-dark" type="button" data-customer-action="status" data-customer-id="${Number(c.id)}" data-customer-active="${!c.is_active}">${c.is_active ? 'Deactivate' : 'Activate'}</button>
        <button class="btn btn-dark" type="button" data-customer-action="delete" data-customer-id="${Number(c.id)}" data-customer-name="${esc(c.username)}">Delete User</button>
      </td>
    </tr>
  `).join('');

  tbody.onclick = (event) => {
    const button = event.target.closest('[data-customer-action]');
    if (!button || !tbody.contains(button)) return;
    const id = Number(button.dataset.customerId);
    if (!Number.isInteger(id) || id < 1) return;
    if (button.dataset.customerAction === 'orders') {
      openCustomerOrders(id, button.dataset.customerName || 'Customer');
    } else if (button.dataset.customerAction === 'status') {
      setCustomerActive(id, button.dataset.customerActive === 'true');
    } else if (button.dataset.customerAction === 'delete') {
      deleteCustomer(id, button.dataset.customerName || 'Customer', button);
    }
  };
}

function formatAdminDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

async function deleteCustomer(id, username, button = null) {
  if (!confirm(`Delete user ${username}? This cannot be undone.`)) return;
  if (button) { button.disabled = true; button.textContent = 'Deleting…'; }
  try {
    const res = await adminFetch(`customers/${id}/`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`User ${username} deleted.`);
      await loadCustomers();
    } else {
      const data = await res.json();
      showToast(data.detail || `Could not delete ${username} (HTTP ${res.status}).`);
      if (button) { button.disabled = false; button.textContent = 'Delete User'; }
    }
  } catch (error) {
    console.error('Customer deletion failed:', error);
    showToast('Could not reach the server. User was not deleted.');
    if (button) { button.disabled = false; button.textContent = 'Delete User'; }
  }
}

async function setCustomerActive(id, isActive) {
  const res = await adminFetch(`customers/${id}/status/`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });
  if (res.ok) loadCustomers();
}

async function openCustomerOrders(userId, username) {
  document.getElementById('modal-title').textContent = `Orders — ${username}`;
  document.getElementById('modal-orders-table').innerHTML = '<tr><td colspan="5">Loading…</td></tr>';
  document.getElementById('customer-orders-modal').style.display = 'flex';
  const res = await adminFetch(`customers/${userId}/orders/`);
  if (!res.ok) {
    document.getElementById('modal-orders-table').innerHTML = '<tr><td colspan="5">Failed to load.</td></tr>';
    return;
  }
  const orders = await res.json();
  document.getElementById('modal-orders-table').innerHTML = orders.length
    ? orders.map(o => `
        <tr>
          <td>#${Number(o.id)}</td>
          <td>${esc(o.payment_amount != null
            ? formatCurrencyAmount(o.payment_amount, o.payment_currency || 'RWF')
            : formatCurrencyAmount(o.total_price, 'RWF'))}</td>
          <td>${esc(o.status)}</td>
          <td>${esc(new Date(o.order_date).toLocaleDateString())}</td>
          <td>${esc(o.item_count)}</td>
        </tr>`).join('')
    : '<tr><td colspan="5" class="muted">No orders found.</td></tr>';
}

function closeCustomerOrders() {
  document.getElementById('customer-orders-modal').style.display = 'none';
}

async function loadInventory() {
  const res = await adminFetch('inventory/');
  if (!res.ok) return;
  const products = await res.json();
  document.getElementById('inventory-table').innerHTML = products.map(p => `
    <tr>
      <td>${esc(p.name)}</td>
      <td>${esc(p.stock)}</td>
      <td><span class="alert-pill ${p.stock <= 5 ? 'low' : ''}">${p.stock <= 5 ? 'Low stock' : 'OK'}</span></td>
      <td>${money(p.price)}</td>
      <td>${p.is_active ? 'Visible' : 'Hidden'}</td>
    </tr>
  `).join('');
}

async function importInventory(e) {
  e.preventDefault();
  const file = document.getElementById('inventory-file').files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append('file', file);
  const res = await adminFetch('inventory/import/', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  showToast(res.ok ? `Imported ${Number(data.imported || 0)} products.` : 'Import failed.');
  loadInventory();
  loadProducts();
}

async function downloadWithToken(e, href) {
  e.preventDefault();
  const res = await adminFetch('inventory/export/');
  if (!res.ok) return false;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'inventory.csv';
  a.click();
  URL.revokeObjectURL(url);
  return false;
}

async function loadReports() {
  const res = await adminFetch('reports/');
  if (!res.ok) return;
  const data = await res.json();
  document.getElementById('monthly-sales').innerHTML =
    data.monthly_sales.map(row =>
      `<div class="pill">${esc(row.label)}: ${money(row.revenue)} (${esc(row.orders)} orders)</div>`
    ).join('') || '<p class="muted">No sales yet.</p>';
  document.getElementById('product-performance').innerHTML =
    data.product_performance.map(row =>
      `<div class="pill">${esc(row.name)}: ${esc(row.quantity)} sold - ${money(row.revenue)}</div>`
    ).join('') || '<p class="muted">No product performance yet.</p>';
}

async function loadTransactions() {
  const res = await adminFetch('transactions/');
  if (!res.ok) return;
  const rows = await res.json();
  document.getElementById('transactions-table').innerHTML = rows.length
    ? rows.map(t => {
        const isPending = t.status === 'pending';
        const actions = isPending
          ? `<button class="btn btn-gold" onclick="transactionAction(${Number(t.order_id)}, 'confirm')">Confirm Payment</button>
             <button class="btn btn-dark" onclick="transactionAction(${Number(t.order_id)}, 'reject')">Reject Payment</button>`
          : `<span class="muted">${esc(t.status)}</span>`;
        return `<tr>
          <td>#${Number(t.order_id)}</td>
          <td>${esc(t.customer_name)}<br><small>${esc(t.customer_email)}</small></td>
          <td><code>${esc(t.payment_reference)}</code></td>
          <td>${formatCurrencyAmount(t.amount, t.currency || 'RWF')}</td>
          <td>${t.payment_proof_url ? `<a href="${esc(t.payment_proof_url)}" target="_blank" rel="noopener">View screenshot</a>` : '<span class="muted">None uploaded</span>'}</td>
          <td>${esc(t.status)}</td>
          <td>${esc(t.date)}</td>
          <td class="table-actions">${actions}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="8" class="muted">No transactions yet.</td></tr>';
}

async function transactionAction(orderId, action) {
  const res = await adminFetch(`transactions/${orderId}/action/`, {
    method: 'PATCH',
    body: JSON.stringify({ action }),
  });
  showToast(res.ok ? `Payment ${action}ed.` : 'Action failed.');
  if (res.ok) loadTransactions();
}

async function loadSettings() {
  const res = await adminFetch('settings/');
  if (!res.ok) return;
  const data = await res.json();
  adminState.settingsDraft = JSON.parse(JSON.stringify(data));
  renderSettings(data);
  const currencyRes = await adminFetch('currency-rates/');
  if (currencyRes.ok) {
    const rates = await currencyRes.json();
    document.getElementById('currency-usd-lrd').value = rates.usd_to_lrd;
    document.getElementById('currency-usd-rwf').value = rates.usd_to_rwf;
    updateCurrencyRatePreview();
  }
}

function updateCurrencyRatePreview() {
  const usdToLrd = Number(document.getElementById('currency-usd-lrd')?.value);
  const usdToRwf = Number(document.getElementById('currency-usd-rwf')?.value);
  const preview = document.getElementById('currency-rwf-lrd-preview');
  if (preview && usdToLrd > 0 && usdToRwf > 0) {
    preview.textContent = `1 RWF ≈ ${(usdToLrd / usdToRwf).toFixed(4)} LRD (calculated from the USD rates).`;
  }
}

async function saveCurrencyRates() {
  const usdToLrd = Number(document.getElementById('currency-usd-lrd').value);
  const usdToRwf = Number(document.getElementById('currency-usd-rwf').value);
  if (!(usdToLrd > 0) || !(usdToRwf > 0)) {
    showToast('Enter positive exchange rates.');
    return;
  }
  const button = document.getElementById('currency-rates-save');
  button.disabled = true;
  const res = await adminFetch('currency-rates/', {
    method: 'PATCH',
    body: JSON.stringify({ usd_to_lrd: usdToLrd, usd_to_rwf: usdToRwf }),
  });
  const data = await res.json().catch(() => ({}));
  button.disabled = false;
  if (!res.ok) {
    showToast(data.detail || 'Could not save currency rates.');
    return;
  }
  document.getElementById('currency-usd-lrd').value = data.usd_to_lrd;
  document.getElementById('currency-usd-rwf').value = data.usd_to_rwf;
  updateCurrencyRatePreview();
  window.dispatchEvent(new CustomEvent('currencyratesupdated', { detail: data }));
  showToast('Currency rates saved.');
}

function renderSettings(data) {
  document.getElementById('settings-grid').innerHTML = Object.entries(data).map(([key, value]) => {
    const editable = adminState.role === 'super_admin' && typeof value === 'object' && !Array.isArray(value);
    const body = editable
      ? Object.entries(value).map(([k, v]) =>
          `<label class="setting-label">${esc(k)}<input class="setting-input" data-section="${esc(key)}" data-key="${esc(k)}" value="${esc(v)}" /></label>`
        ).join('')
      : `<pre>${esc(JSON.stringify(value, null, 2))}</pre>`;
    return `<div class="setting-card"><h2>${esc(key.replaceAll('_', ' '))}</h2>${body}</div>`;
  }).join('');

  if (adminState.role === 'super_admin') {
    document.querySelectorAll('.setting-input').forEach(input => {
      input.addEventListener('input', e => {
        const { section, key } = e.target.dataset;
        if (!adminState.settingsDraft[section]) adminState.settingsDraft[section] = {};
        adminState.settingsDraft[section][key] = e.target.value;
      });
    });
  }
}

async function saveSettings() {
  const res = await adminFetch('settings/', { method: 'PATCH', body: JSON.stringify(adminState.settingsDraft) });
  showToast(res.ok ? 'Settings saved.' : 'Save failed.');
  if (res.ok) { const data = await res.json(); renderSettings(data); }
}

async function loadAll() {
  if (!isLoggedIn()) {
    document.getElementById('admin-auth-warning').style.display = 'block';
    return;
  }
  await loadAdminRole();
  const allowed = ROLE_TABS[adminState.role] || [];
  await Promise.all([
    allowed.includes('dashboard')    && loadDashboard(),
    allowed.includes('products')     && loadCategories(),
    allowed.includes('products')     && loadProducts(),
    allowed.includes('archives')     && loadArchiveMedia(),
    allowed.includes('orders')       && loadOrders(),
    allowed.includes('shipments')    && loadShipments(),
    allowed.includes('customers')    && loadCustomers(),
    allowed.includes('refunds')      && loadAdminRefunds(),
    allowed.includes('inventory')    && loadInventory(),
    allowed.includes('reports')      && loadReports(),
    allowed.includes('transactions') && loadTransactions(),
    allowed.includes('settings')     && loadSettings(),
  ].filter(Boolean));
  _startAutoRefresh();
}

function adminLogout() {
  removeToken();
  document.cookie = 'access_token=; path=/; max-age=0; SameSite=Lax';
  window.location.href = '/login/';
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.admin-tab').forEach(btn => btn.addEventListener('click', () => showView(btn.dataset.tab)));
  document.getElementById('dashboard-apply-btn')?.addEventListener('click', loadDashboard);
  document.getElementById('dashboard-reset-btn')?.addEventListener('click', resetDashboardFilters);
  document.getElementById('dashboard-refresh-btn')?.addEventListener('click', loadDashboard);
  document.getElementById('trend-range')?.addEventListener('change', loadDashboard);
  renderAdminRevenueCurrencyOptions();
  document.getElementById('admin-revenue-currency')?.addEventListener('change', event => {
    localStorage.setItem(ADMIN_REVENUE_CURRENCY_KEY, event.target.value);
    loadDashboard();
  });
  document.getElementById('top-metric')?.addEventListener('change', loadDashboard);
  document.getElementById('product-form').addEventListener('submit', saveProduct);
  document.getElementById('archive-form').addEventListener('submit', saveArchiveMedia);
  document.getElementById('category-form').addEventListener('submit', addCategory);
  document.getElementById('import-form').addEventListener('submit', importInventory);
  document.getElementById('admin-tracking-form').addEventListener('submit', saveAdminTracking);
  document.getElementById('customer-orders-modal').addEventListener('click', e => {
    if (e.target === e.currentTarget) closeCustomerOrders();
  });
  const refreshCurrencyCharts = () => {
    if (document.getElementById('tab-dashboard')?.classList.contains('active')) loadDashboard();
  };
  window.addEventListener('currencychange', refreshCurrencyCharts);
  window.addEventListener('currencyratesupdated', refreshCurrencyCharts);
  loadAll();
});

// ── Admin Refunds ───────────────────────────────────────────────────────────────────────

async function loadAdminRefunds() {
  const statusFilter = document.getElementById('admin-refund-filter')?.value || '';
  const qs = statusFilter ? `?status=${statusFilter}` : '';

  const table = document.getElementById('admin-refunds-table');
  const metricsEl = document.getElementById('refund-metrics');
  if (!table) return;

  let listRes;
  let reportRes;
  try {
    [listRes, reportRes] = await Promise.all([
      adminFetch(`refunds/${qs}`),
      adminFetch('refunds/reports/'),
    ]);
  } catch {
    table.innerHTML = '<tr><td colspan="7" class="muted">Failed to load refunds.</td></tr>';
    return;
  }

  if (reportRes.ok) {
    const r = await reportRes.json();
    const byStatus = r.by_status && typeof r.by_status === 'object' ? r.by_status : {};
    if (metricsEl) {
      metricsEl.innerHTML = [
        metric('Total Refunds',  r.total_refunds),
        metric('Refund Rate',    r.refund_rate + '%'),
        metric('Pending',        byStatus.pending || 0),
        metric('Approved',       byStatus.approved || 0),
        metric('Processed',      byStatus.processed || 0),
      ].join('');
    }
  }

  if (!listRes.ok) {
    table.innerHTML = '<tr><td colspan="7" class="muted">Failed to load refunds.</td></tr>';
    return;
  }
  const payload = await listRes.json();
  const refunds = Array.isArray(payload) ? payload : (Array.isArray(payload.results) ? payload.results : null);
  if (!refunds) {
    table.innerHTML = '<tr><td colspan="7" class="muted">Failed to load refunds.</td></tr>';
    return;
  }
  const REFUND_STATUSES = ['pending', 'approved', 'rejected', 'processed'];
  table.innerHTML = refunds.length
    ? refunds.map(r => `
        <tr>
          <td>#${Number(r.id)}</td>
          <td>#${Number(r.order_id)}</td>
          <td>${esc(r.customer)}</td>
          <td style="max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(r.reason)}">${esc(r.reason)}</td>
          <td>
            <select class="status-select" onchange="updateRefundStatus(${Number(r.id)}, this.value)">
              ${REFUND_STATUSES.map(s => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </td>
          <td style="color:var(--muted);font-size:0.8rem">${esc(r.created_at)}</td>
          <td class="table-actions">
            <button class="btn btn-dark" onclick="promptRefundNote(${Number(r.id)})">Note</button>
          </td>
        </tr>`).join('')
    : '<tr><td colspan="7" class="muted">No refund requests yet.</td></tr>';
}

async function updateRefundStatus(refundId, newStatus) {
  const res = await adminFetch(`refunds/${refundId}/action/`, {
    method: 'PATCH',
    body: JSON.stringify({ status: newStatus }),
  });
  showToast(res.ok ? `Refund marked as ${newStatus}.` : 'Update failed.');
  if (res.ok) loadAdminRefunds();
}

async function promptRefundNote(refundId) {
  const note = prompt('Add admin note for this refund:');
  if (note === null) return;
  const res = await adminFetch(`refunds/${refundId}/action/`, {
    method: 'PATCH',
    body: JSON.stringify({ admin_note: note }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    showToast(data.detail || 'Failed to save note.');
    return;
  }
  showToast('Note saved.');
  await loadAdminRefunds();
}
