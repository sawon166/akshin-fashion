// Akshin Fashion — Admin panel JS. Passwords are never displayed; customers list excludes password hashes (server strips them).
let view = 'dashboard';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tk = n => '৳' + Number(n || 0).toLocaleString('en-IN');
const api = (u, o) => fetch(u, { headers: { 'Content-Type': 'application/json' }, ...(o || {}) }).then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error || 'Request failed'); return j; }));
function toast(m) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; $('#toastWrap').appendChild(d); setTimeout(() => d.remove(), 2600); }
$('#adminShop').onclick = () => render();
document.querySelectorAll('#adminNav button[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; document.querySelectorAll('#adminNav button[data-v]').forEach(x => x.classList.toggle('active', x === b)); render(); });
// CSP (server.js: script-src 'self', no 'unsafe-inline') blocks inline event-handler
// attributes such as onclick="..." / onchange="..." in real browsers, so every
// button in this panel uses data-act / data-id attributes instead, and this single
// delegated listener handles them all. Do not reintroduce inline handlers.
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id, col } = el.dataset;
  if (act === 'modal-backdrop') { if (e.target === el) closeModal(); return; }
  if (act === 'logout') return adminLogout();
  if (act === 'search-orders') return searchOrders();
  if (act === 'edit-product') return editProduct(id || undefined);
  if (act === 'edit-category') return editCategory(id || undefined);
  if (act === 'edit-banner') return editBanner(id || undefined);
  if (act === 'del-item') return delItem(col, id);
  if (act === 'view-order') return viewOrder(id);
  if (act === 'close-modal') return closeModal();
  if (act === 'upload-img') return uploadImg();
  if (act === '2fa-setup') return setup2fa();
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-act="set-status"]');
  if (el) setStatus(el.dataset.id, el.value);
});

async function boot() {
  try { const r = await api('/api/admin/me'); if (r.admin) { $('#adminNav').style.display = ''; render(); } else showLogin(); }
  catch (e) { showLogin(); }
  document.getElementById('loader').classList.add('hide');
}
function showLogin() {
  $('#adminApp').innerHTML = `<div class="panel" style="max-width:440px;margin:40px auto"><h2>Admin Login</h2>
  <p style="color:#7a6a6e">Log in with the admin email and password set in the hosting env vars (ADMIN_EMAIL / ADMIN_PASSWORD).</p>
  <form id="loginForm"><div class="field"><label>Email</label><input name="email" type="email" required value="admin@akshin.com"></div>
  <div class="field"><label>Password</label><input name="password" type="password" required></div>
  <div class="field"><label>Authenticator Code <small style="color:#7a6a6e">(only if 2FA is on)</small></label><input name="token" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code"></div>
  <button class="btn" type="submit" style="width:100%">Login</button></form></div>`;
  $('#loginForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
    try { await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: fd.get('email'), password: fd.get('password'), token: fd.get('token') || undefined }) }); $('#adminNav').style.display = ''; render(); }
    catch (err) { toast(err.message); } };
}
window.adminLogout = async () => { await api('/api/admin/logout', { method: 'POST' }); $('#adminNav').style.display = 'none'; showLogin(); };
async function render() {
  const app = $('#adminApp');
  if (view === 'dashboard') {
    const d = await api('/api/admin/dashboard');
    app.innerHTML = `<div class="cards">
      <div class="stat"><b>${tk(d.totalSales)}</b><span>Total Sales</span></div>
      <div class="stat"><b>${d.totalOrders}</b><span>Total Orders (${d.pendingOrders} pending)</span></div>
      <div class="stat"><b>${d.totalProducts}</b><span>Products</span></div>
      <div class="stat"><b>${d.totalCustomers}</b><span>Customers</span></div></div>
    <div class="panel"><h2>Recent Orders</h2>${ordersTable(d.recentOrders)}</div>`;
  }
  if (view === 'orders') {
    const list = await api('/api/admin/orders');
    app.innerHTML = `<div class="panel"><h2>Orders (${list.length})</h2>
    <div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap"><input id="ordSearch" placeholder="Search by phone / invoice / name" style="flex:1;padding:10px;border:1.5px solid #f0d7de;border-radius:9px"><button class="btn-ghost" data-act="search-orders">Search</button></div>
    <div id="ordList">${ordersTable(list)}</div></div>`;
  }
  if (view === 'products') {
    const [list, cats] = await Promise.all([api('/api/admin/products'), api('/api/categories')]);
    window._cats = cats;
    app.innerHTML = `<div class="panel"><h2>Products (${list.length})</h2><button class="btn" data-act="edit-product">+ Add Product</button><br><br>
    <table><tr><th>Product</th><th>Price</th><th>Stock</th><th>Sold</th><th>Flash</th><th></th></tr>
    ${list.map(p => `<tr><td><img src="${esc((p.images && p.images[0] && p.images[0].url) || '')}" style="width:40px;height:50px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:8px">${esc(p.name)}<br><small>${esc(p.id)}</small></td><td>${tk(p.price)} ${p.oldPrice ? `<s>${tk(p.oldPrice)}</s>` : ''}</td><td>${p.stock ?? '—'}</td><td>${p.sold || 0}</td><td>${p.flashSale ? '⚡' : ''}${p.featured ? ' ⭐' : ''}</td>
    <td><button class="btn-ghost" data-act="edit-product" data-id="${p.id}">Edit</button> <button class="btn-danger" data-act="del-item" data-col="products" data-id="${p.id}">Delete</button></td></tr>`).join('')}</table></div>`;
    window._prods = list;
  }
  if (view === 'categories') {
    const list = await api('/api/categories');
    app.innerHTML = `<div class="panel"><h2>Categories</h2><button class="btn" data-act="edit-category">+ Add Category</button><br><br>
    ${list.map(c => `<div style="border-bottom:1px solid #f3e3e8;padding:12px 0"><b>${esc(c.name)}</b> <small>(${(c.subcategories || []).length} sub-categories: ${(c.subcategories || []).map(s => esc(s.name)).join(', ')})</small><br><button class="btn-ghost" data-act="edit-category" data-id="${c.id}">Edit</button> <button class="btn-danger" data-act="del-item" data-col="categories" data-id="${c.id}">Delete</button></div>`).join('')}</div>`;
    window._cats = list;
  }
  if (view === 'banners') {
    const list = await api('/api/admin/banners');
    app.innerHTML = `<div class="panel"><h2>Banners</h2><button class="btn" data-act="edit-banner">+ Add Banner</button><br><br>
    <table><tr><th>Banner</th><th>Type</th><th>Link</th><th>Order</th><th></th></tr>
    ${list.map(b => `<tr><td><img src="${esc(b.image)}" style="width:70px;height:44px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:8px">${esc(b.title)}</td><td>${esc(b.type)}</td><td><small>${esc(b.link || '(no link — click goes nowhere)')}</small></td><td>${b.order ?? ''}</td>
    <td><button class="btn-ghost" data-act="edit-banner" data-id="${b.id}">Edit</button> <button class="btn-danger" data-act="del-item" data-col="banners" data-id="${b.id}">Delete</button></td></tr>`).join('')}</table></div>`;
    window._banners = list;
  }
  if (view === 'customers') {
    const list = await api('/api/admin/customers');
    app.innerHTML = `<div class="panel"><h2>Customers (${list.length})</h2><p style="color:#7a6a6e">Passwords are stored hashed and are never shown here.</p>
    <table><tr><th>Name</th><th>Mobile</th><th>Email</th><th>Address</th><th>Joined</th></tr>
    ${list.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email || '')}</td><td>${esc(c.address || '')}</td><td>${new Date(c.createdAt).toLocaleDateString('en-GB')}</td></tr>`).join('')}</table></div>`;
  }
  if (view === 'settings') {
    const s = await api('/api/admin/settings');
    app.innerHTML = `<div class="panel"><h2>Shop Settings — everything visible on the site</h2>
    <form id="setForm"><div class="grid2">
    <div class="field"><label>Shop Name</label><input name="shopName" value="${esc(s.shopName || '')}"></div>
    <div class="field"><label>Tagline</label><input name="tagline" value="${esc(s.tagline || '')}"></div>
    <div class="field"><label>Phone (+880…)</label><input name="phone" value="${esc(s.phone || '')}"></div>
    <div class="field"><label>Phone Display</label><input name="phoneDisplay" value="${esc(s.phoneDisplay || '')}"></div>
    <div class="field"><label>WhatsApp (880…)</label><input name="whatsapp" value="${esc(s.whatsapp || '')}"></div>
    <div class="field"><label>Email</label><input name="email" value="${esc(s.email || '')}"></div>
    <div class="field"><label>Facebook URL</label><input name="facebook" value="${esc(s.facebook || '')}"></div>
    <div class="field"><label>Instagram URL</label><input name="instagram" value="${esc(s.instagram || '')}"></div></div>
    <div class="field"><label>Announcement Bar Text</label><input name="announcement" value="${esc(s.announcement || '')}"></div>
    <div class="field"><label>Footer Text</label><textarea name="footerText" rows="2">${esc(s.footerText || '')}</textarea></div>
    <div class="field"><label>Support Strip — one per line: Icon | Title | Text (3 lines)</label><textarea name="supportItems" rows="3">${esc((s.supportItems || []).map(x => (x.icon || '') + ' | ' + x.title + ' | ' + x.text).join('\n'))}</textarea></div>
    <h3 style="color:#7a1f2b">Delivery Charges (৳)</h3><div class="grid2">
    <div class="field"><label>Inside Dhaka</label><input name="d_inside" type="number" value="${s.delivery?.insideDhaka ?? 80}"></div>
    <div class="field"><label>Dhaka Sub-Urban</label><input name="d_sub" type="number" value="${s.delivery?.suburban ?? 120}"></div>
    <div class="field"><label>Outside Dhaka</label><input name="d_out" type="number" value="${s.delivery?.outsideDhaka ?? 150}"></div>
    <div class="field"><label>Free delivery from (pieces)</label><input name="freeMin" type="number" value="${s.freeDeliveryMinPieces ?? 6}"></div></div>
    <div class="field"><label>Flash Sale Ends At</label><input name="flashSaleEndsAt" value="${esc(s.flashSaleEndsAt || '')}"></div>
    <button class="btn" type="submit">Save Settings</button></form>
    <h3 style="color:#7a1f2b;margin-top:26px">Change Admin Password</h3>
    <form id="pwForm"><div class="field"><label>Current Password</label><input name="currentPassword" type="password" required></div>
    <div class="field"><label>New Password</label><input name="newPassword" type="password" required minlength="8"><small style="color:#7a6a6e">Min 8 chars — upper + lower + number + symbol.</small></div>
    <button class="btn-ghost" type="submit">Change Password</button></form>
    <h3 style="color:#7a1f2b;margin-top:26px">Two-Factor Authentication (2FA)</h3>
    <div id="twoFaPanel"><p style="color:#7a6a6e">Loading…</p></div></div>`;
    $('#setForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
      const body = { shopName: fd.get('shopName'), tagline: fd.get('tagline'), phone: fd.get('phone'), phoneDisplay: fd.get('phoneDisplay'), whatsapp: fd.get('whatsapp'), email: fd.get('email'), facebook: fd.get('facebook'), instagram: fd.get('instagram'), announcement: fd.get('announcement'), footerText: fd.get('footerText'), supportItems: fd.get('supportItems').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [icon, title, text] = l.split('|').map(x => x.trim()); return { icon: icon || '✓', title: title || '', text: text || '' }; }), flashSaleEndsAt: fd.get('flashSaleEndsAt'), freeDeliveryMinPieces: +fd.get('freeMin'), delivery: { insideDhaka: +fd.get('d_inside'), suburban: +fd.get('d_sub'), outsideDhaka: +fd.get('d_out') } };
      try { await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) }); toast('Settings saved ✓'); } catch (err) { toast(err.message); } };
    $('#pwForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
      try { await api('/api/admin/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword') }) }); toast('Admin password changed ✓'); e.target.reset(); } catch (err) { toast(err.message); } };
    load2fa();
  }
}
// --- Admin 2FA (TOTP) panel in Settings ---
async function load2fa() {
  const el = document.getElementById('twoFaPanel'); if (!el) return;
  try {
    const st = await api('/api/admin/2fa/status');
    if (st.enabled) {
      el.innerHTML = `<p><b style="color:#1b7a3d">✓ 2FA is ON</b> — admin login needs the 6-digit code from your authenticator app, in addition to the password.</p>
      <form id="disable2faForm"><div class="field"><label>Current Admin Password</label><input name="password" type="password" required></div>
      <button class="btn-danger" type="submit">Disable 2FA</button></form>`;
      el.querySelector('#disable2faForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
        try { await api('/api/admin/2fa/disable', { method: 'POST', body: JSON.stringify({ password: fd.get('password') }) }); toast('2FA disabled'); load2fa(); } catch (err) { toast(err.message); } };
    } else {
      el.innerHTML = `<p>2FA is <b>OFF</b>. With 2FA on, admin login needs a 6-digit code from an authenticator app (Google Authenticator, Authy, etc.) as well as the password.</p>
      <button class="btn" data-act="2fa-setup">Enable 2FA</button><div id="twoFaSetup" style="margin-top:12px"></div>`;
    }
  } catch (err) { el.innerHTML = `<p style="color:#a33">${esc(err.message)}</p>`; }
}
window.setup2fa = async () => {
  const box = document.getElementById('twoFaSetup'); if (!box) return;
  box.innerHTML = '<p style="color:#7a6a6e">Generating secret…</p>';
  try {
    const s = await api('/api/admin/2fa/setup');
    box.innerHTML = `<div class="field"><label>Step 1 — open Google Authenticator on your phone, tap +, then scan this QR code</label>
    ${s.qr ? `<img src="${s.qr}" alt="2FA QR code" style="display:block;width:200px;height:200px;margin:8px auto;border:1px solid #f0d7de;border-radius:12px">` : ''}
    <small style="color:#7a6a6e">QR না পড়লে, অ্যাপে "Enter a setup key" বেছে এই সিক্রেটটি টাইপ করুন:</small>
    <input readonly value="${esc(s.secret)}" style="width:100%;padding:10px;border:1.5px solid #f0d7de;border-radius:9px"></div>
    <form id="enable2faForm"><div class="field"><label>Step 2 — 6-digit code from the app</label><input name="token" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required placeholder="123456"></div>
    <button class="btn" type="submit">Verify &amp; Enable 2FA</button></form>`;
    box.querySelector('#enable2faForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
      try { await api('/api/admin/2fa/enable', { method: 'POST', body: JSON.stringify({ token: fd.get('token') }) }); toast('2FA enabled ✓'); load2fa(); } catch (err) { toast(err.message); } };
  } catch (err) { box.innerHTML = `<p style="color:#a33">${esc(err.message)}</p>`; }
};
function ordersTable(list) {
  if (!list.length) return '<p>No orders.</p>';
  return `<table><tr><th>Invoice</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr>
  ${list.map(o => `<tr><td><b>${esc(o.invoice)}</b><br><small>${new Date(o.date).toLocaleString('en-GB')}</small></td>
  <td>${esc(o.customer.name)}<br>${esc(o.customer.phone)}<br><small>${esc(o.customer.address || '')}</small></td>
  <td>${o.items.map(i => esc(i.name) + ' ×' + i.qty).join('<br>')}</td><td><b>${tk(o.total)}</b><br><small>${esc(o.payment)}</small></td>
  <td><select data-act="set-status" data-id="${o.id}">${['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
  <td><button class="btn-ghost" data-act="view-order" data-id="${o.id}">Invoice</button></td></tr>`).join('')}</table>`;
}
window.setStatus = async (id, st) => { try { await api('/api/admin/orders/' + id + '/status', { method: 'PUT', body: JSON.stringify({ status: st }) }); toast('Status: ' + st); } catch (e) { toast(e.message); } };
window.searchOrders = async () => { const q = $('#ordSearch').value.trim(); const list = await api('/api/admin/orders?phone=' + encodeURIComponent(q) + '&q=' + encodeURIComponent(q)); $('#ordList').innerHTML = ordersTable(list); };
window.viewOrder = async id => { const o = await api('/api/orders/' + id);
  $('#modalWrap').innerHTML = `<div class="modal" data-act="modal-backdrop"><div class="box"><h2 style="color:#7a1f2b">Invoice ${esc(o.invoice)}</h2>
  <p>${esc(o.customer.name)} — ${esc(o.customer.phone)}<br>${esc(o.customer.address)} (${esc(o.customer.area)})<br>${new Date(o.date).toLocaleString('en-GB')} • ${esc(o.status)}</p>
  <table><tr><th>Item</th><th>Qty</th><th>Total</th></tr>${o.items.map(i => `<tr><td>${esc(i.name)} (${esc(i.color || '')} ${i.size || ''})</td><td>${i.qty}</td><td>${tk(i.price * i.qty)}</td></tr>`).join('')}</table>
  <p style="text-align:right">Subtotal ${tk(o.subtotal)} • Delivery ${o.deliveryCharge ? tk(o.deliveryCharge) : 'FREE'} • <b>COD Total ${tk(o.total)}</b></p>
  <button class="btn" data-act="close-modal">Close</button></div></div>`; };
window.closeModal = () => $('#modalWrap').innerHTML = '';
window.delItem = async (col, id) => { if (!confirm('Delete this item?')) return; await api('/api/admin/' + col + '/' + id, { method: 'DELETE' }); toast('Deleted'); render(); };
// --- product form (colours/sizes/images as JSON-friendly text fields) ---
window.editProduct = (id) => {
  const p = id ? (window._prods || []).find(x => x.id === id) : null;
  const cats = window._cats || [];
  const val = (v, d) => p ? (v ?? d) : d;
  $('#modalWrap').innerHTML = `<div class="modal"><div class="box"><h2 style="color:#7a1f2b">${p ? 'Edit Product' : 'Add Product'}</h2>
  <form id="pForm"><div class="grid2">
  <div class="field"><label>Name *</label><input name="name" required value="${esc(val(p?.name, ''))}"></div>
  <div class="field"><label>Category</label><select name="categoryId">${cats.map(c => `<option value="${c.id}" ${p?.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
  <div class="field"><label>Price (৳) *</label><input name="price" type="number" required value="${val(p?.price, 200)}"></div>
  <div class="field"><label>Old Price (৳)</label><input name="oldPrice" type="number" value="${val(p?.oldPrice, '')}"></div>
  <div class="field"><label>Stock</label><input name="stock" type="number" value="${val(p?.stock, 50)}"></div>
  <div class="field"><label>Sold</label><input name="sold" type="number" value="${val(p?.sold, 0)}"></div></div>
  <div class="field"><label>Sub-category ID</label><input name="subcategoryId" value="${esc(val(p?.subcategoryId, ''))}" placeholder="e.g. sub-plazo"></div>
  <div class="field"><label>Sizes (comma separated)</label><input name="sizes" value="${esc((p?.sizes || ['38', '40', '42']).join(', '))}"></div>
  <div class="field"><label>Colours — one per line: Name|#hex (e.g. Red|#c62828)</label><textarea name="colors" rows="3">${esc((p?.colors || [{ name: 'Red', hex: '#c62828' }]).map(c => c.name + '|' + c.hex).join('\n'))}</textarea></div>
  <div class="field"><label>Images — one per line: URL | Colour (colour optional; blank = all colours)</label><textarea name="images" rows="3">${esc((p?.images || []).map(i => i.url + (i.color ? ' | ' + i.color : '')).join('\n'))}</textarea></div>
  <div class="field"><label>Image Upload (adds URL below)</label><input type="file" id="upFile" accept="image/*"> <button type="button" class="btn-ghost" data-act="upload-img">Upload</button> <span id="upMsg"></span></div>
  <div class="field"><label>Description</label><textarea name="description" rows="3">${esc(val(p?.description, ''))}</textarea></div>
  <div class="field"><label>Size Chart Text</label><textarea name="sizeChartText" rows="2">${esc(val(p?.sizeChartText, ''))}</textarea></div>
  <div class="field"><label>Size Chart Image URL</label><input name="sizeChartImage" value="${esc(val(p?.sizeChartImage, ''))}"></div>
  <div class="field"><label><input type="checkbox" name="flashSale" ${p?.flashSale ? 'checked' : ''}> Flash Sale &nbsp; <input type="checkbox" name="featured" ${p?.featured ? 'checked' : ''}> Featured</label></div>
  <button class="btn" type="submit">Save Product</button> <button type="button" class="btn-ghost" data-act="close-modal">Cancel</button></form></div></div>`;
  $('#pForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
    const parseLines = (txt, fn) => txt.split('\n').map(s => s.trim()).filter(Boolean).map(fn);
    const body = { name: fd.get('name'), categoryId: fd.get('categoryId'), subcategoryId: fd.get('subcategoryId') || '', price: +fd.get('price'), oldPrice: +fd.get('oldPrice') || 0, stock: +fd.get('stock'), sold: +fd.get('sold'), sizes: fd.get('sizes').split(',').map(s => s.trim()).filter(Boolean), colors: parseLines(fd.get('colors'), l => { const [name, hex] = l.split('|').map(s => s.trim()); return { name, hex: hex || '#ccc' }; }), images: parseLines(fd.get('images'), l => { const [url, color] = l.split('|').map(s => s.trim()); return { url, color: color || '' }; }), description: fd.get('description'), sizeChartText: fd.get('sizeChartText'), sizeChartImage: fd.get('sizeChartImage'), flashSale: !!fd.get('flashSale'), featured: !!fd.get('featured') };
    try { if (p) await api('/api/admin/products/' + p.id, { method: 'PUT', body: JSON.stringify(body) }); else await api('/api/admin/products', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Product saved ✓'); render(); } catch (err) { toast(err.message); } };
};
window.uploadImg = async () => { const f = $('#upFile').files[0]; if (!f) return toast('Choose a file first'); const fd = new FormData(); fd.append('image', f);
  const r = await fetch('/api/admin/upload', { method: 'POST', body: fd }); const j = await r.json();
  if (j.url) { const ta = document.querySelector('#pForm textarea[name="images"]'); ta.value = (ta.value ? ta.value + '\n' : '') + j.url; $('#upMsg').textContent = 'Uploaded: ' + j.url; } else toast(j.error || 'Upload failed'); };
window.editCategory = (id) => {
  const c = id ? (window._cats || []).find(x => x.id === id) : null;
  $('#modalWrap').innerHTML = `<div class="modal"><div class="box"><h2 style="color:#7a1f2b">${c ? 'Edit Category' : 'Add Category'}</h2>
  <form id="cForm"><div class="field"><label>Name *</label><input name="name" required value="${esc(c?.name || '')}"></div>
  <div class="field"><label>Image URL</label><input name="image" value="${esc(c?.image || '')}"></div>
  <div class="field"><label>Sub-categories — one per line: Name (IDs auto-generated on save if new)</label><textarea name="subs" rows="4">${esc((c?.subcategories || []).map(s => s.name).join('\n'))}</textarea></div>
  <button class="btn" type="submit">Save Category</button> <button type="button" class="btn-ghost" data-act="close-modal">Cancel</button></form></div></div>`;
  $('#cForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
    const subs = fd.get('subs').split('\n').map(s => s.trim()).filter(Boolean).map((n, i) => ({ id: (c?.subcategories || [])[i]?.id || 'sub-' + Date.now() + '-' + i, name: n }));
    const body = { name: fd.get('name'), image: fd.get('image'), subcategories: subs, order: c?.order || 99 };
    try { if (c) await api('/api/admin/categories/' + c.id, { method: 'PUT', body: JSON.stringify(body) }); else await api('/api/admin/categories', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Category saved ✓'); render(); } catch (err) { toast(err.message); } };
};
window.editBanner = (id) => {
  const b = id ? (window._banners || []).find(x => x.id === id) : null;
  $('#modalWrap').innerHTML = `<div class="modal"><div class="box"><h2 style="color:#7a1f2b">${b ? 'Edit Banner' : 'Add Banner'}</h2>
  <form id="bForm"><div class="field"><label>Type</label><select name="type"><option ${b?.type === 'hero' ? 'selected' : ''}>hero</option><option ${b?.type === 'side' ? 'selected' : ''}>side</option><option ${b?.type === 'wide' ? 'selected' : ''}>wide</option></select></div>
  <div class="field"><label>Title *</label><input name="title" required value="${esc(b?.title || '')}"></div>
  <div class="field"><label>Subtitle</label><input name="subtitle" value="${esc(b?.subtitle || '')}"></div>
  <div class="field"><label>Image URL *</label><input name="image" required value="${esc(b?.image || '')}"></div>
  <div class="field"><label>Link (e.g. #/category/cat-salwar — leave blank and the click goes nowhere)</label><input name="link" value="${esc(b?.link || '')}"></div>
  <div class="field"><label>Order</label><input name="order" type="number" value="${b?.order ?? 1}"></div>
  <div class="field"><label><input type="checkbox" name="active" ${b?.active !== false ? 'checked' : ''}> Active</label></div>
  <button class="btn" type="submit">Save Banner</button> <button type="button" class="btn-ghost" data-act="close-modal">Cancel</button></form></div></div>`;
  $('#bForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
    const body = { type: fd.get('type'), title: fd.get('title'), subtitle: fd.get('subtitle'), image: fd.get('image'), link: fd.get('link'), order: +fd.get('order'), active: !!fd.get('active') };
    try { if (b) await api('/api/admin/banners/' + b.id, { method: 'PUT', body: JSON.stringify(body) }); else await api('/api/admin/banners', { method: 'POST', body: JSON.stringify(body) }); closeModal(); toast('Banner saved ✓'); render(); } catch (err) { toast(err.message); } };
};
boot();
