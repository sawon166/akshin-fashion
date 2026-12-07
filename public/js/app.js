// Akshin Fashion — storefront SPA (#/ routing). All visible content comes from /api/* (admin-editable).
let S = null, CATS = [], PRODS = [], BANNERS = [];
let cart = JSON.parse(localStorage.getItem('akshin_cart') || '[]');
let me = null;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tk = n => '৳' + Number(n || 0).toLocaleString('en-IN');
// Event delegation (CSP blocks inline onclick="..." handlers, so every
// clickable element uses data-act instead — never add inline handlers).
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act, v = t.dataset.v, id = t.dataset.id;
  if (t.tagName === 'A') e.preventDefault();
  switch (act) {
    case 'go': go(t.dataset.h); break;
    case 'order': orderNow(id, t.dataset.detail === '1'); break;
    case 'addcart': addToCart(id, t.dataset.detail === '1'); break;
    case 'color': pickColor(v); break;
    case 'size': pickSize(v); break;
    case 'thumb': pickThumb(v); break;
    case 'qty': qtyChange(Number(v)); break;
    case 'hero-move': heroMove(Number(v)); break;
    case 'hero-go': heroGo(Number(v)); break;
    case 'banner-go': bannerGo(Number(v)); break;
    case 'banner': bannerClick(v || ''); break;
    case 'closedrawer': closeDrawer(); break;
    case 'togglesub': t.nextElementSibling.classList.toggle('open'); break;
    case 'cartqty': cartQtyCh(Number(t.dataset.k), Number(v)); break;
    case 'cartremove': cartRemove(Number(t.dataset.k)); break;
    case 'authtab': authTab(v); break;
    case 'logout': logout(); break;
    case 'sizechart': { const el = document.getElementById('sizeChart'); if (el) el.scrollIntoView({ behavior: 'smooth' }); break; }
    case 'reload': location.reload(); break;
  }
});
document.addEventListener('change', e => { if (e.target.id === 'coArea' && window.coRecalc) window.coRecalc(); });
const api = (u, o) => fetch(u, { headers: { 'Content-Type': 'application/json' }, ...(o || {}) }).then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error || 'Request failed'); return j; }));
function toast(m) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = m; $('#toastWrap').appendChild(d); setTimeout(() => d.remove(), 2600); }
function saveCart() { localStorage.setItem('akshin_cart', JSON.stringify(cart)); renderCartPill(); }
function cartQty() { return cart.reduce((s, i) => s + i.qty, 0); }
function cartTotal() { return cart.reduce((s, i) => s + i.qty * i.price, 0); }
function renderCartPill() { $('#cartCount').textContent = cartQty(); $('#cartTotal').textContent = tk(cartTotal()); }
function normPhone(v) { let p = String(v || '').replace(/[\s\-()]/g, ''); if (p.startsWith('+880')) p = '0' + p.slice(4); else if (p.startsWith('880')) p = '0' + p.slice(3); else if (/^1[3-9]\d{8}$/.test(p)) p = '0' + p; return p; }
function discountPct(p) { return p.oldPrice && p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0; }
function prodImg(p) { const m = p.mainColor && (p.images || []).find(i => i.color === p.mainColor); return (m && m.url) || (p.images && p.images[0] && p.images[0].url) || '/images/p-salwar-red.svg'; }
function cardHTML(p) {
  const pct = discountPct(p);
  const soldPct = p.flashSale && p.sold ? Math.min(100, Math.round(p.sold / ((p.sold || 0) + (p.stock || 20)) * 100)) : 0;
  return `<div class="card" data-act="go" data-h="#/product/${p.id}">
    <div class="ph">${pct ? `<span class="badge">-${pct}%</span>` : ''}<img src="${esc(prodImg(p))}" alt="${esc(p.name)}" loading="lazy"></div>
    <div class="body"><h3>${esc(p.name)}</h3>
    <div><span class="price">${tk(p.price)}</span>${p.oldPrice > p.price ? `<span class="old">${tk(p.oldPrice)}</span>` : ''}</div>
    ${p.flashSale ? `<div class="sold-bar"><i style="width:${soldPct}%"></i></div><div class="sold-txt">Sold: ${p.sold || 0}</div>` : ''}
    <div class="btns"><button class="btn-order" data-act="order" data-id="${p.id}">Order Now</button>
    <button class="btn-cart" data-act="addcart" data-id="${p.id}" aria-label="Add to cart">🛒</button></div>
    </div></div>`;
}
function gridHTML(list) { return list.length ? `<div class="grid">${list.map(cardHTML).join('')}</div>` : `<div class="empty">কোনো পণ্য পাওয়া যায়নি।</div>`; }
function catName(id) { const c = CATS.find(x => x.id === id); return c ? c.name : ''; }
function subName(pid, sid) { const c = CATS.find(x => x.id === pid); const s = c && (c.subcategories || []).find(y => y.id === sid); return s ? s.name : ''; }

// ---------- routing ----------
window.go = h => { location.hash = h; };
window.addEventListener('hashchange', render);
function hideLoader() { const l = document.getElementById('loader'); if (!l) return; l.classList.add('hide'); setTimeout(() => { l.style.display = 'none'; }, 600); }
async function boot() {
  try {
    [S, CATS, PRODS, BANNERS] = await Promise.all([api('/api/settings'), api('/api/categories'), api('/api/products'), api('/api/banners')]);
  } catch (e) { document.getElementById('app').innerHTML = '<div class="empty">সার্ভারের সাথে সংযোগ হচ্ছে না — <a href="#" data-act="reload" style="color:#7a1f2b;font-weight:700">আবার চেষ্টা করুন</a></div>'; hideLoader(); return; }
  try { const r = await api('/api/auth/me'); me = r.customer; } catch (e) { me = null; }
  try { applySettings(); renderNav(); renderCartPill(); render(); } catch (e) { document.getElementById('app').innerHTML = '<div class="empty">পেজটি লোড হতে সমস্যা হয়েছে — <a href="#" data-act="reload" style="color:#7a1f2b;font-weight:700">আবার চেষ্টা করুন</a></div>'; }
  setTimeout(hideLoader, 400);
}
function applySettings() {
  if (!S) return;
  document.title = S.shopName + ' — Women\'s Fashion Bangladesh';
  $('#shopName').childNodes[0].textContent = S.shopName + ' ';
  $('#shopTagline').textContent = (S.tagline || '').toUpperCase().slice(0, 40);
  $('#announceText').textContent = (S.announcement || '') + '   •   ' + (S.announcement || '');
  $('#footShop').textContent = S.shopName; $('#footText').textContent = S.footerText || '';
  $('#footPhone').textContent = S.phoneDisplay || S.phone || ''; $('#footEmail').textContent = S.email || '';
  $('#footCopy').textContent = '© 2026 ' + S.shopName + ' — All rights reserved.';
  $('#footFb').href = S.facebook || '#'; $('#footIg').href = S.instagram || '#';
  $('#footWa').href = S.whatsapp ? 'https://wa.me/' + S.whatsapp : '#';
  $('#floatFb').href = S.facebook || '#'; $('#floatCall').href = 'tel:' + (S.phone || '');
  $('#floatWa').href = S.whatsapp ? 'https://wa.me/' + S.whatsapp : '#';
  $('#footCats').innerHTML = CATS.map(c => `<a href="#/category/${c.id}">${esc(c.name)}</a>`).join('');
}
function renderNav() {
  $('#catNav').innerHTML = `<a href="#/">হোম</a>` + CATS.map(c => `<a href="#/category/${c.id}">${esc(c.name)}</a>`).join('');
  $('#drawerBody').innerHTML = `<a class="item" href="#/" data-act="closedrawer">🏠 Home</a>` +
    CATS.map(c => `<div><div class="cat-head" data-act="togglesub"><span>${esc(c.name)}</span><span>▾</span></div>
      <div class="sub">${(c.subcategories || []).map(s => `<a href="#/category/${c.id}?sub=${s.id}" data-act="closedrawer">${esc(s.name)}</a>`).join('')}<a href="#/category/${c.id}" data-act="closedrawer">সব দেখুন →</a></div></div>`).join('') +
    `<a class="item" href="#/track" data-act="closedrawer">🚚 Track Order</a><a class="item" href="#/account" data-act="closedrawer">👤 My Account</a>`;
}
window.closeDrawer = () => $('#drawer').classList.remove('open');
$('#hambBtn').onclick = () => $('#drawer').classList.add('open');
$('#drawerBg').onclick = closeDrawer;
$('#shopName').onclick = () => { if (location.hash && location.hash !== '#/') location.hash = '#/'; else render(); window.scrollTo({ top: 0 }); };
$('#cartBtn').onclick = () => go('#/cart');
$('#trackBtn').onclick = () => go('#/track');
$('#accountBtn').onclick = () => go('#/account');
$('#searchBtn').onclick = doSearch;
$('#searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
function doSearch() { const q = $('#searchInput').value.trim(); if (q) go('#/search?q=' + encodeURIComponent(q)); }

function render() {
  closeDrawer(); window.scrollTo({ top: 0 });
  const h = (location.hash || '#/').replace(/^#\/?/, '');
  const [path, query] = h.split('?'); const qs = new URLSearchParams(query || '');
  const seg = path.split('/').filter(Boolean);
  if (!seg.length) return homePage();
  if (seg[0] === 'category') return categoryPage(seg[1], qs.get('sub'));
  if (seg[0] === 'product') return productPage(seg[1]);
  if (seg[0] === 'cart') return cartPage();
  if (seg[0] === 'checkout') return checkoutPage();
  if (seg[0] === 'order') return orderPage(seg[1]);
  if (seg[0] === 'track') return trackPage();
  if (seg[0] === 'account') return accountPage();
  if (seg[0] === 'search') return searchPage(qs.get('q') || '');
  return homePage();
}
// ---------- home ----------
let heroTimer = null;
function homePage() {
  if (!S || !PRODS.length) { $('#app').innerHTML = '<div class="empty">পণ্য লোড হচ্ছে না — <a href="#" data-act="reload" style="color:#7a1f2b;font-weight:700">আবার চেষ্টা করুন</a></div>'; return; }
  const heroes = BANNERS.filter(b => b.type === 'hero');
  const sides = BANNERS.filter(b => b.type === 'side').slice(0, 2);
  const wide = BANNERS.find(b => b.type === 'wide');
  const flash = PRODS.filter(p => p.flashSale);
  const featured = PRODS.filter(p => p.featured);
  const app = $('#app');
  app.innerHTML = `
  <section class="hero-grid">
    <div class="slider" id="slider">
      ${heroes.map((b, i) => `<img src="${esc(b.image)}" class="${i === 0 ? 'active' : ''}" data-link="${esc(b.link || '')}" alt="${esc(b.title)}">`).join('')}
      <div class="cap"><h2>${esc(heroes[0]?.title || S.shopName)}</h2><p>${esc(heroes[0]?.subtitle || '')}</p><a href="#" data-act="banner-go" data-v="0">Shop Now →</a></div>
      <button class="arrow prev" data-act="hero-move" data-v="-1">‹</button><button class="arrow next" data-act="hero-move" data-v="1">›</button>
      <div class="dots">${heroes.map((_, i) => `<button class="${i === 0 ? 'active' : ''}" data-act="hero-go" data-v="${i}"></button>`).join('')}</div>
    </div>
    <div class="side-banners">${sides.map(b => `<a href="#" data-act="banner" data-v="${esc(b.link || '')}"><img src="${esc(b.image)}" alt="${esc(b.title)}"><span class="t"><b>${esc(b.title)}</b>${esc(b.subtitle || '')}</span></a>`).join('')}</div>
  </section>
  <section><div class="sec-head"><h2>Top Categories</h2></div>
    <div class="cats">${CATS.map(c => `<a class="cat-circle" href="#/category/${c.id}"><span class="ring"><img src="${esc(c.image || '/images/cat-salwar.svg')}" alt="${esc(c.name)}"></span><b>${esc(c.name)}</b></a>`).join('')}</div></section>
  ${flash.length ? `<section class="flash"><div class="top"><h2>⚡ FLASH SALE</h2><div class="countdown" id="cd"></div></div>
    <div style="height:14px"></div>${gridHTML(flash.slice(0, 5))}</section>` : ''}
  ${PRODS.filter(p => p.oldPrice > p.price && !p.flashSale).length ? `<section class="flash" style="background:linear-gradient(135deg,#3d0a14,#8b1e3f)"><div class="top"><h2>🔥 HOT DEAL</h2><div class="countdown" id="cd2"></div></div>
    <div style="height:14px"></div>${gridHTML(PRODS.filter(p => p.oldPrice > p.price && !p.flashSale).slice(0, 5))}</section>` : ''}
  ${featured.length ? `<section><div class="sec-head"><h2>Featured Products</h2><p>Hand-picked for you</p></div>${gridHTML(featured.slice(0, 10))}</section>` : ''}
  ${CATS.slice(0, 3).map(c => { const list = PRODS.filter(p => p.categoryId === c.id); return list.length ? `<section><div class="sec-head"><h2>${esc(c.name)}</h2></div>${gridHTML(list.slice(0, 5))}<div class="view-more"><a href="#/category/${c.id}">View All →</a></div></section>` : ''; }).join('')}
  <section><div class="sec-head"><h2>All Products</h2></div>${gridHTML(PRODS)}</section>
  ${wide ? `<section><div class="wide-banner" data-act="banner" data-v="${esc(wide.link || '')}" style="cursor:pointer"><img src="${esc(wide.image)}" alt="${esc(wide.title)}"><span class="t"><b>${esc(wide.title)}</b>${esc(wide.subtitle || '')}</span></div></section>` : ''}
  <section class="reviews"><div class="sec-head"><h2>💬 Customer Reviews</h2><p>আমাদের কাস্টমাররা যা বললেন</p></div><div id="revBox"></div>
    <form class="rev-form" id="revForm"><input name="name" placeholder="আপনার নাম *" required><select name="stars"><option value="5">★★★★★ (5)</option><option value="4">★★★★ (4)</option><option value="3">★★★ (3)</option><option value="2">★★ (2)</option><option value="1">★ (1)</option></select>
    <textarea name="text" rows="2" placeholder="আপনার রিভিউ লিখুন... *" required></textarea><button class="btn-gold" type="submit" style="grid-column:1/-1">রিভিউ জমা দিন ✓</button></form></section>
  <section><div class="support">${(S.supportItems || [{ icon: '🚚', title: 'Fast Delivery', text: 'Inside Dhaka ৳80 / Outside ৳150 • 6+ FREE' }, { icon: '💵', title: 'Cash on Delivery', text: 'Pay when you receive your order' }, { icon: '💬', title: 'Easy Support', text: 'Message us on Facebook / WhatsApp' }]).map(x => `<div>${esc(x.icon)} <b>${esc(x.title)}</b><span>${esc(x.text)}</span></div>`).join('')}</div></section>`;
  renderReviews(); startHero(); startCountdown();
}
window.bannerClick = l => { if (l) { if (l.startsWith('#')) location.hash = l.slice(1); else location.href = l; } /* no link = nowhere */ };
window.bannerGo = i => { const b = BANNERS.filter(x => x.type === 'hero')[i]; if (b && b.link) bannerClick(b.link); };
let heroIdx = 0;
function heroImgs() { return [...document.querySelectorAll('#slider img')]; }
window.heroGo = i => { heroIdx = i; const imgs = heroImgs(); imgs.forEach((im, k) => im.classList.toggle('active', k === i)); document.querySelectorAll('.dots button').forEach((d, k) => d.classList.toggle('active', k === i)); const b = BANNERS.filter(x => x.type === 'hero')[i]; const cap = document.querySelector('.slider .cap'); if (cap && b) { cap.querySelector('h2').textContent = b.title; cap.querySelector('p').textContent = b.subtitle || ''; cap.querySelector('a').setAttribute('onclick', `bannerGo(${i})`); } };
window.heroMove = d => { const n = heroImgs().length; if (n) heroGo((heroIdx + d + n) % n); };
function startHero() { clearInterval(heroTimer); heroIdx = 0; heroTimer = setInterval(() => heroMove(1), 5000); }
function startCountdown() {
  const renderCd = (el, endTs) => { if (!el || !endTs) return; let d = Math.max(0, endTs - Date.now()); const dd = Math.floor(d / 864e5), hh = Math.floor(d / 36e5) % 24, mm = Math.floor(d / 6e4) % 60, ss = Math.floor(d / 1e3) % 60;
    el.innerHTML = `<div>${dd}<small>Days</small></div><div>${hh}<small>Hours</small></div><div>${mm}<small>Mins</small></div><div>${ss}<small>Secs</small></div>`; };
  const tick = () => { renderCd($('#cd'), S.flashSaleEndsAt ? new Date(S.flashSaleEndsAt).getTime() : 0); renderCd($('#cd2'), S.hotDealEndsAt ? new Date(S.hotDealEndsAt).getTime() : (S.flashSaleEndsAt ? new Date(S.flashSaleEndsAt).getTime() : 0)); };
  tick(); setInterval(tick, 1000);
}
// ---------- category / search ----------
function categoryPage(id, sub) {
  const c = CATS.find(x => x.id === id); if (!c) return homePage();
  let list = PRODS.filter(p => p.categoryId === id);
  if (sub) list = list.filter(p => p.subcategoryId === sub);
  const subs = c.subcategories || [];
  $('#app').innerHTML = `<section><div class="sec-head"><h2>${esc(c.name)}${sub ? ' — ' + esc(subName(id, sub)) : ''}</h2></div>
  ${subs.length ? `<div style="text-align:center;margin-bottom:16px">${subs.map(s => `<a href="#/category/${id}?sub=${s.id}" style="display:inline-block;margin:4px;padding:9px 16px;border:1.5px solid #f0d7de;border-radius:999px;background:#fff;font-weight:700;${sub === s.id ? 'background:#7a1f2b;color:#fff' : ''}">${esc(s.name)}</a>`).join('')}<a href="#/category/${id}" style="display:inline-block;margin:4px;padding:9px 16px;border-radius:999px;font-weight:700">All</a></div>` : ''}
  ${gridHTML(list)}</section>`;
}
function searchPage(q) {
  const list = PRODS.filter(p => (p.name + ' ' + (p.description || '')).toLowerCase().includes(q.toLowerCase()));
  $('#app').innerHTML = `<section><div class="sec-head"><h2>Search: "${esc(q)}"</h2><p>${list.length} product(s) found</p></div>${gridHTML(list)}</section>`;
}
// ---------- product detail ----------
let curProd = null, curColor = '', curSize = '', curQty = 1, curImg = '';
window.pickColor = c => { curColor = c; const imgs = (curProd.images || []).filter(i => !i.color || i.color === c); if (imgs.length) { curImg = imgs[0].url; $('#mainImg').src = curImg; } document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('active', b.dataset.color === c)); renderThumbs(); };
window.pickSize = s => { curSize = s; document.querySelectorAll('.size-btn').forEach(b => b.classList.toggle('active', b.dataset.size === s)); };
window.pickThumb = u => { curImg = u; $('#mainImg').src = u; document.querySelectorAll('.thumbs img').forEach(i => i.classList.toggle('active', i.dataset.url === u)); };
window.qtyChange = d => { curQty = Math.max(1, curQty + d); $('#qtyVal').textContent = curQty; };
function renderThumbs() {
  const list = (curProd.images || []).filter(i => !curColor || !i.color || i.color === curColor);
  const box = $('#thumbs'); if (!box) return;
  box.innerHTML = (list.length ? list : curProd.images || []).map(i => `<img src="${esc(i.url)}" data-url="${esc(i.url)}" class="${i.url === curImg ? 'active' : ''}" data-act="thumb" data-v="${esc(i.url)}">`).join('');
}
function productPage(id) {
  const p = PRODS.find(x => x.id === id); if (!p) return homePage();
  curProd = p; curColor = (p.colors && p.colors[0] && p.colors[0].name) || ''; curSize = (p.sizes && p.sizes[0]) || ''; curQty = 1;
  const first = (p.images || []).find(i => !i.color || i.color === curColor) || (p.images || [])[0];
  curImg = first ? first.url : prodImg(p);
  const pct = discountPct(p); const d = S.delivery || {};
  const waText = encodeURIComponent('আমি এই পণ্যটি সম্পর্কে জানতে চাই: ' + p.name + ' (' + tk(p.price) + ') — ' + S.shopName);
  const waLink = S.whatsapp ? `https://wa.me/${S.whatsapp}?text=${waText}` : '#';
  $('#app').innerHTML = `<section><div class="detail">
    <div class="gallery"><div class="main"><img id="mainImg" src="${esc(curImg)}" alt="${esc(p.name)}"></div><div class="thumbs" id="thumbs"></div></div>
    <div>
      <h1 style="margin:0 0 6px;font-size:24px">${esc(p.name)}</h1>
      <div><span class="price" style="font-size:26px">${tk(p.price)}</span>${p.oldPrice > p.price ? `<span class="old" style="font-size:17px">${tk(p.oldPrice)}</span> <span class="badge" style="position:static">-${pct}% OFF</span>` : ''}</div>
      <p style="color:#5a4a4e;line-height:1.7">${esc(p.description || '')}</p>
      <p style="color:#2e7d32;font-weight:700">✓ In Stock (${p.stock ?? '—'} available) • Cash on Delivery</p>
      <div class="lbl">Colour</div>
      <div class="swatches">${(p.colors || []).map(c => `<button class="swatch ${c.name === curColor ? 'active' : ''}" data-color="${esc(c.name)}" data-act="color" data-v="${esc(c.name)}"><i style="background:${esc(c.hex || '#ccc')}"></i>${esc(c.name)}</button>`).join('') || '<span>—</span>'}</div>
      <div class="lbl lbl-bn">সাইজ সিলেক্ট করুন (বডির মাপ ইঞ্চিতে)</div>
      <p class="hint">যেমন: 38 সিলেক্ট করলে বডির মাপ 38 ইঞ্চি</p>
      <div class="sizes" style="margin-top:10px">${(p.sizes || []).map(s => `<button class="size-btn ${s === curSize ? 'active' : ''}" data-size="${esc(s)}" data-act="size" data-v="${esc(s)}">${esc(s)}</button>`).join('')}
      <button class="size-chart-btn" data-act="sizechart">📏 Size Chart</button></div>
      <div class="lbl">Quantity</div>
      <div class="qty"><button data-act="qty" data-v="-1">−</button><span id="qtyVal">1</span><button data-act="qty" data-v="1">+</button></div>
      <button class="btn-order-now" data-act="order" data-id="${p.id}" data-detail="1">🛍️ Order Now</button>
      <div class="btn-row"><button class="btn-cart2" data-act="addcart" data-id="${p.id}" data-detail="1">🛒 Add to Cart</button>
      <a class="btn-wa" href="${waLink}" target="_blank" rel="noopener" style="text-align:center">💬 এই পণ্যটি সম্পর্কে বিস্তারিত জানতে মেসেজ করুন</a></div>
      <div class="cod-box"><h3>🚚 Cash on Delivery</h3><div class="cod-cards">
        <div>Inside Dhaka<b>${tk(d.insideDhaka ?? 80)}</b></div>
        <div>Dhaka Sub-Urban<b>${tk(d.suburban ?? 120)}</b></div>
        <div>Outside Dhaka<b>${tk(d.outsideDhaka ?? 150)}</b></div></div>
        <p style="margin:10px 0 0;font-weight:700;color:#2e7d32">🎉 ${(S.freeDeliveryMinPieces || 6)}+ পিস নিলে ডেলিভারি সম্পূর্ণ ফ্রি!</p></div>
      <div class="size-chart" id="sizeChart"><h3 style="color:#7a1f2b">📏 Size Chart — ${esc(p.name)}</h3>
        ${p.sizeChartImage ? `<img src="${esc(p.sizeChartImage)}" style="border-radius:12px;margin-bottom:10px">` : ''}
        <p style="line-height:1.8">${esc(p.sizeChartText || 'Free size — waist adjustable.')}</p></div>
    </div></div>
    <section style="margin-top:24px"><div class="sec-head"><h2>Related Products</h2></div>${gridHTML(PRODS.filter(x => x.categoryId === p.categoryId && x.id !== p.id).slice(0, 5))}</section></section>`;
  renderThumbs();
}
window.addToCart = (id, fromDetail) => {
  const p = PRODS.find(x => x.id === id); if (!p) return;
  const color = fromDetail ? curColor : (p.mainColor || p.colors?.[0]?.name || '');
  const size = fromDetail ? curSize : (p.sizes?.[0] || '');
  const qty = fromDetail ? curQty : 1;
  const img = fromDetail ? curImg : prodImg(p);
  const key = id + '|' + color + '|' + size;
  const ex = cart.find(i => i.key === key);
  if (ex) ex.qty += qty; else cart.push({ key, productId: id, name: p.name, price: p.price, image: img, color, size, qty });
  saveCart(); toast('Added to cart ✓');
};
window.orderNow = (id, fromDetail) => {
  const p = PRODS.find(x => x.id === id); if (!p) return;
  const color = fromDetail ? curColor : (p.mainColor || p.colors?.[0]?.name || '');
  const size = fromDetail ? curSize : (p.sizes?.[0] || '');
  const qty = fromDetail ? curQty : 1;
  const img = fromDetail ? curImg : prodImg(p);
  sessionStorage.setItem('akshin_buy_now', JSON.stringify([{ productId: id, name: p.name, price: p.price, image: img, color, size, qty }]));
  go('#/checkout?buy=1');
};
// ---------- cart / checkout ----------
function cartPage() {
  if (!cart.length) { $('#app').innerHTML = `<div class="panel"><h2>Your Cart</h2><div class="empty">Your cart is empty.<br><br><a class="btn-gold" href="#/">Continue Shopping →</a></div></div>`; return; }
  $('#app').innerHTML = `<div class="panel" style="max-width:820px"><h2>Your Cart (${cartQty()} items)</h2>
  ${cart.map((i, k) => `<div class="cart-item"><img src="${esc(i.image)}"><div class="grow"><b>${esc(i.name)}</b><br><span style="color:#7a6a6e">${esc(i.color || '')} ${i.size ? '• Size ' + esc(i.size) : ''}</span><br><b style="color:#7a1f2b">${tk(i.price)}</b> × ${i.qty} = <b>${tk(i.price * i.qty)}</b></div>
  <button data-act="cartqty" data-k="${k}" data-v="-1">−</button><span style="padding:0 8px;font-weight:800">${i.qty}</span><button data-act="cartqty" data-k="${k}" data-v="1">+</button>
  <button class="btn-danger" data-act="cartremove" data-k="${k}">Remove</button></div>`).join('')}
  <div style="display:flex;justify-content:space-between;font-size:18px;font-weight:800;margin:16px 0"><span>Subtotal</span><span>${tk(cartTotal())}</span></div>
  <p style="color:#2e7d32;font-weight:700">🎉 ${(S.freeDeliveryMinPieces || 6)}+ পিস নিলে ডেলিভারি সম্পূর্ণ ফ্রি! (Now: ${cartQty()} pcs)</p>
  <button class="btn-order-now" data-act="go" data-h="#/checkout">Proceed to Checkout →</button></div>`;
}
window.cartQtyCh = (k, d) => { cart[k].qty = Math.max(1, cart[k].qty + d); saveCart(); render(); };
window.cartRemove = k => { cart.splice(k, 1); saveCart(); render(); };
function checkoutItems() {
  const bn = sessionStorage.getItem('akshin_buy_now');
  if (new URLSearchParams(location.hash.split('?')[1] || '').get('buy') === '1' && bn) return JSON.parse(bn);
  return cart;
}
function checkoutPage() {
  const items = checkoutItems();
  if (!items.length) { go('#/cart'); return; }
  const sub = items.reduce((s, i) => s + i.price * i.qty, 0); const qty = items.reduce((s, i) => s + i.qty, 0);
  const d = S.delivery || {}; const free = qty >= (S.freeDeliveryMinPieces || 6);
  const area = 'insideDhaka';
  const charge = free ? 0 : (d.insideDhaka ?? 80);
  $('#app').innerHTML = `<div class="panel"><h2>Checkout — Cash on Delivery</h2>
  <p style="color:#7a6a6e">No online payment. Pay in cash when you receive your order.</p>
  ${items.map(i => `<div class="cart-item"><img src="${esc(i.image)}"><div class="grow"><b>${esc(i.name)}</b><br>${esc(i.color || '')} ${i.size ? '• Size ' + esc(i.size) : ''} × ${i.qty}</div><b>${tk(i.price * i.qty)}</b></div>`).join('')}
  <div style="margin:14px 0;line-height:1.9"><div style="display:flex;justify-content:space-between"><span>Subtotal</span><b>${tk(sub)}</b></div>
  <div style="display:flex;justify-content:space-between"><span id="coDelLabel">Delivery (${free ? 'FREE — 6+ pieces' : 'Inside Dhaka'})</span><b id="coDelVal">${free ? 'FREE' : tk(charge)}</b></div>
  <div style="display:flex;justify-content:space-between;font-size:18px;color:#7a1f2b"><span>COD Total</span><b id="coTotalVal">${tk(sub + charge)}</b></div></div>
  <form id="coForm">
  <div class="field"><label>Full Name *</label><input name="name" required value="${esc(me?.name || '')}"></div>
  <div class="field"><label>Mobile Number *</label><div class="phone-wrap"><span>+880</span><input name="phone" id="coPhone" required inputmode="tel" placeholder="1XXXXXXXXX" value="${esc((me?.phone || '').replace(/^0/, ''))}"></div><small style="color:#7a6a6e">Type 1XXXXXXXXX — +880 / 0 will be adjusted automatically.</small></div>
  <div class="field"><label>Delivery Area *</label><select name="area" id="coArea"><option value="insideDhaka">Inside Dhaka — ${tk(d.insideDhaka ?? 80)}</option><option value="suburban">Dhaka Sub-Urban — ${tk(d.suburban ?? 120)}</option><option value="outsideDhaka">Outside Dhaka — ${tk(d.outsideDhaka ?? 150)}</option></select></div>
  <div class="field"><label>Full Delivery Address *</label><textarea name="address" rows="3" required>${esc(me?.address || '')}</textarea></div>
  <div class="field"><label>Email (optional)</label><input name="email" type="email" value="${esc(me?.email || '')}"></div>
  <button class="btn-order-now" type="submit" id="coSubmit">✅ Confirm Order — ${tk(sub + charge)} (COD)</button>
  </form></div>`;
  window.coRecalc = () => {
    const d2 = S.delivery || {}; const areaSel = $('#coArea').value;
    const ch = free ? 0 : (areaSel === 'suburban' ? (d2.suburban ?? 120) : areaSel === 'outsideDhaka' ? (d2.outsideDhaka ?? 150) : (d2.insideDhaka ?? 80));
    const label = free ? 'FREE — 6+ pieces' : areaSel === 'suburban' ? 'Dhaka Sub-Urban' : areaSel === 'outsideDhaka' ? 'Outside Dhaka' : 'Inside Dhaka';
    $('#coDelLabel').textContent = 'Delivery (' + label + ')'; $('#coDelVal').textContent = ch ? tk(ch) : 'FREE';
    $('#coTotalVal').textContent = tk(sub + ch); $('#coSubmit').textContent = '✅ Confirm Order — ' + tk(sub + ch) + ' (COD)';
  };
  $('#coForm').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const phone = normPhone(fd.get('phone'));
    if (!/^01[3-9]\d{8}$/.test(phone)) { toast('Enter a valid mobile: 01XXXXXXXXX'); return; }
    const area = fd.get('area');
    try {
      const r = await api('/api/orders', { method: 'POST', body: JSON.stringify({ name: fd.get('name'), phone, email: fd.get('email'), address: fd.get('address'), area, items }) });
      sessionStorage.removeItem('akshin_buy_now');
      if (!new URLSearchParams(location.hash.split('?')[1] || '').get('buy')) cart = [];
      saveCart(); go('#/order/' + r.order.id);
    } catch (err) { toast(err.message); }
  };
}
// ---------- order confirmed / track ----------
function invoiceHTML(o) {
  return `<div class="invoice"><h2 style="color:#7a1f2b;margin:0">${esc(S.shopName)}</h2><p style="color:#7a6a6e;margin:4px 0">${esc(S.tagline || '')} • ${esc(S.phoneDisplay || S.phone || '')}</p>
  <hr><p><b>Invoice:</b> ${esc(o.invoice)} &nbsp;|&nbsp; <b>Date:</b> ${new Date(o.date).toLocaleString('en-GB')} &nbsp;|&nbsp; <b>Status:</b> <span class="status-pill ${o.status}">${esc(o.status)}</span></p>
  <p><b>Customer:</b> ${esc(o.customer.name)} — ${esc(o.customer.phone)}<br><b>Address:</b> ${esc(o.customer.address)} (${esc(o.customer.area)})<br><b>Payment:</b> ${esc(o.payment)}</p>
  <table><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>
  ${o.items.map(i => `<tr><td><img src="${esc(i.image)}" style="width:44px;height:54px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-right:8px">${esc(i.name)}<br><small>${esc(i.color || '')} ${i.size ? '• Size ' + esc(i.size) : ''}</small></td><td>${i.qty}</td><td>${tk(i.price)}</td><td>${tk(i.price * i.qty)}</td></tr>`).join('')}</table>
  <div style="text-align:right;line-height:1.9"><div>Subtotal: <b>${tk(o.subtotal)}</b></div><div>Discount: <b>${tk(o.discount || 0)}</b></div><div>Delivery: <b>${o.deliveryCharge ? tk(o.deliveryCharge) : 'FREE'}</b></div><div style="font-size:19px;color:#7a1f2b">COD Total: <b>${tk(o.total)}</b></div></div></div>`;
}
async function orderPage(id) {
  $('#app').innerHTML = '<div class="empty">Loading invoice…</div>';
  try { const o = await api('/api/orders/' + id); $('#app').innerHTML = `<div class="panel" style="max-width:820px"><h2 style="color:#2e7d32">🎉 Order Confirmed!</h2><p>Thank you! We will call you to confirm. Keep your invoice number: <b>${esc(o.invoice)}</b></p>${invoiceHTML(o)}<br><a class="btn-gold" href="#/">Continue Shopping →</a> <a class="btn-gold" href="#/track">Track Order</a></div>`; }
  catch (e) { $('#app').innerHTML = '<div class="empty">Order not found.</div>'; }
}
function trackPage() {
  $('#app').innerHTML = `<div class="panel"><h2>🚚 Track Order</h2><p>Enter the mobile number you used when ordering — no invoice number needed.</p>
  <form id="trForm"><div class="field"><label>Mobile Number *</label><div class="phone-wrap"><span>+880</span><input id="trPhone" required inputmode="tel" placeholder="1XXXXXXXXX"></div></div>
  <button class="btn-order-now" type="submit">Track My Orders</button></form><div id="trResult" style="margin-top:18px"></div></div>`;
  $('#trForm').onsubmit = async e => { e.preventDefault(); const ph = normPhone($('#trPhone').value);
    if (!/^01[3-9]\d{8}$/.test(ph)) { toast('Enter a valid mobile'); return; }
    try { const list = await api('/api/orders/track?phone=' + ph);
      $('#trResult').innerHTML = list.length ? list.map(o => `<div style="border:1px solid #f0d7de;border-radius:12px;padding:14px;margin-bottom:12px"><b>${esc(o.invoice)}</b> — <span class="status-pill ${o.status}">${esc(o.status)}</span><br><small>${new Date(o.date).toLocaleString('en-GB')} • ${o.items.length} item(s) • Total ${tk(o.total)}</small><br><a href="#/order/${o.id}" style="color:#7a1f2b;font-weight:700">View Invoice →</a></div>`).join('') : '<div class="empty">No orders found for this number.</div>';
    } catch (err) { toast(err.message); } };
}
// ---------- account ----------
function accountPage() {
  if (me) {
    $('#app').innerHTML = `<div class="panel"><h2>👤 My Account</h2><p>Welcome, <b>${esc(me.name)}</b></p>
    <div id="myOrders"></div>
    <h3 style="color:#7a1f2b">Edit Profile</h3>
    <form id="pfForm"><div class="field"><label>Name</label><input name="name" value="${esc(me.name)}"></div>
    <div class="field"><label>Email</label><input name="email" value="${esc(me.email || '')}"></div>
    <div class="field"><label>Address</label><textarea name="address" rows="2">${esc(me.address || '')}</textarea></div>
    <button class="btn-gold" type="submit">Save Profile</button></form>
    <h3 style="color:#7a1f2b;margin-top:22px">Change Password</h3>
    <form id="pwForm"><div class="field"><label>Current Password</label><input name="currentPassword" type="password" required></div>
    <div class="field"><label>New Password</label><input name="newPassword" type="password" required></div>
    <button class="btn-gold" type="submit">Change Password</button></form>
    <br><button class="btn-danger" data-act="logout">Logout</button></div>`;
    api('/api/auth/me').then(r => { $('#myOrders').innerHTML = '<h3 style="color:#7a1f2b">My Orders</h3>' + ((r.orders || []).length ? r.orders.map(o => `<div style="border-bottom:1px solid #f3e3e8;padding:10px 0"><b>${esc(o.invoice)}</b> — <span class="status-pill ${o.status}">${esc(o.status)}</span> — ${tk(o.total)} <a href="#/order/${o.id}" style="color:#7a1f2b;font-weight:700">Invoice →</a></div>`).join('') : '<p>No orders yet.</p>'); });
    $('#pfForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target); try { const r = await api('/api/auth/profile', { method: 'PUT', body: JSON.stringify({ name: fd.get('name'), email: fd.get('email'), address: fd.get('address') }) }); me = r.customer; toast('Profile saved ✓'); } catch (err) { toast(err.message); } };
    $('#pwForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target); try { await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword') }) }); toast('Password changed ✓'); e.target.reset(); } catch (err) { toast(err.message); } };
    return;
  }
  $('#app').innerHTML = `<div class="panel"><h2>👤 My Account</h2>
  <div class="tabs"><button id="tabReg" class="active" data-act="authtab" data-v="reg">Registration</button><button id="tabLog" data-act="authtab" data-v="log">Login</button></div>
  <form id="regForm"><div class="field"><label>Full Name *</label><input name="name" required></div>
  <div class="field"><label>Mobile Number *</label><div class="phone-wrap"><span>+880</span><input name="phone" required inputmode="tel" placeholder="1XXXXXXXXX"></div></div>
  <div class="field"><label>Email (optional)</label><input name="email" type="email"></div>
  <div class="field"><label>Address (optional)</label><textarea name="address" rows="2"></textarea></div>
  <div class="field"><label>Password *</label><input name="password" type="password" required minlength="8"><small style="color:#7a6a6e">Min 8 chars — upper + lower + number + symbol.</small></div>
  <div class="field"><label>Confirm Password *</label><input name="confirmPassword" type="password" required></div>
  <button class="btn-order-now" type="submit">Create Account</button></form>
  <form id="logForm" style="display:none"><div class="field"><label>Mobile or Email *</label><input name="login" required placeholder="01XXXXXXXXX or email"></div>
  <div class="field"><label>Password *</label><input name="password" type="password" required></div>
  <button class="btn-order-now" type="submit">Login</button></form></div>`;
  window.authTab = t => { $('#tabReg').classList.toggle('active', t === 'reg'); $('#tabLog').classList.toggle('active', t === 'log'); $('#regForm').style.display = t === 'reg' ? '' : 'none'; $('#logForm').style.display = t === 'log' ? '' : 'none'; };
  $('#regForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
    try { const r = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name: fd.get('name'), phone: normPhone(fd.get('phone')), email: fd.get('email'), address: fd.get('address'), password: fd.get('password'), confirmPassword: fd.get('confirmPassword') }) }); me = r.customer; toast('Account created — welcome! ✓'); render(); } catch (err) { toast(err.message); } };
  $('#logForm').onsubmit = async e => { e.preventDefault(); const fd = new FormData(e.target);
    try { const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ login: fd.get('login'), password: fd.get('password') }) }); me = r.customer; toast('Logged in ✓'); render(); } catch (err) { toast(err.message); } };
}
window.logout = async () => { await api('/api/auth/logout', { method: 'POST' }); me = null; toast('Logged out'); render(); };
// ---------- customer reviews (free, stored in visitor's browser) ----------
const SAMPLE_REVIEWS = [
  { name: 'Fatema Begum', stars: 5, text: 'সালোয়ারটা খুব সুন্দর, কাপড় সুতি আর নরম। ২০০ টাকায় এত ভালো হবে ভাবিনি!' },
  { name: 'Nusrat Jahan', stars: 5, text: 'লাল প্লাজুটা নিয়েছি, কালার একদম ছবির মতো। ডেলিভারি ২ দিনে পেয়ে গেছি।' },
  { name: 'Rina Akter', stars: 4, text: 'Cash on Delivery থাকায় নিশ্চিন্তে অর্ডার করেছি। সাইজ ঠিকঠাক এসেছে।' },
  { name: 'Shamima Khatun', stars: 5, text: '৬ পিস নিয়েছি, ডেলিভারি ফ্রি পেয়েছি। সবাইকে বলেছি Akshin Fashion থেকে নিতে।' }
];
function getReviews() { try { return JSON.parse(localStorage.getItem('akshin_reviews') || 'null') || SAMPLE_REVIEWS; } catch (e) { return SAMPLE_REVIEWS; } }
function renderReviews() {
  const box = $('#revBox'); if (!box) return;
  const list = getReviews();
  const avg = (list.reduce((s, r) => s + r.stars, 0) / list.length).toFixed(1);
  box.innerHTML = `<div class="rev-summary"><b>${avg} ★</b><br><span style="color:#7a6a6e">${list.length}টি রিভিউ • গড় রেটিং</span></div>
  <div class="rev-grid">${list.map(r => `<div class="rev-card"><span class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</span><b>${esc(r.name)}</b><p>${esc(r.text)}</p></div>`).join('')}</div>`;
  const f = $('#revForm'); if (f) f.onsubmit = e => { e.preventDefault(); const fd = new FormData(e.target);
    const list2 = getReviews(); list2.unshift({ name: fd.get('name'), stars: Number(fd.get('stars')), text: fd.get('text') });
    localStorage.setItem('akshin_reviews', JSON.stringify(list2)); renderReviews(); toast('ধন্যবাদ! আপনার রিভিউ জমা হয়েছে ✓'); e.target.reset(); };
}
// ---------- Live Support AI Chat (free, rule-based, no paid API) ----------
function chatAnswer(q) {
  const t = String(q || '').toLowerCase();
  const d = (S && S.delivery) || {}; const freeMin = (S && S.freeDeliveryMinPieces) || 6;
  if (/দাম|price|কত|টাকা|200|২০০/.test(t)) return 'সালোয়ার মাত্র ২০০ টাকা পিস (আগের দাম ৩০০ টাকা)। ৪ কালার: লাল, কালো, সাদা, নেভি ব্লু।';
  if (/কালার|color|colour|রং/.test(t)) return '৪টি কালার আছে: লাল, কালো, সাদা ও নেভি ব্লু। সবগুলোই সুতি, রেডি-মেড।';
  if (/কাট|cut|প্লাজু|প্যান্ট|palazzo|pant/.test(t)) return '২টি কাট আছে: সুতি প্লাজু ও সুতি প্যান্ট কাট — দুটোরই দাম একই, ২০০ টাকা পিস।';
  if (/ডেলিভারি|delivery|পৌঁছ|কবে|সময়|দিন/.test(t)) return `ডেলিভারি: ঢাকার ভিতরে ${d.insideDhaka ?? 80} টাকা, সাব-আরবান ${d.suburban ?? 120} টাকা, ঢাকার বাইরে ${d.outsideDhaka ?? 150} টাকা। ${freeMin}+ পিস নিলে ডেলিভারি সম্পূর্ণ ফ্রি! সাধারণত ২-৩ দিনে পৌঁছে যায়।`;
  if (/cod|ক্যাশ|নগদ|পেমেন্ট|payment|টাকা দেব/.test(t)) return 'Cash on Delivery (COD) — পণ্য হাতে পেয়ে তারপর টাকা দেবেন। অনলাইনে আগে টাকা দিতে হয় না।';
  if (/অর্ডার|order|কিনব|কিনতে/.test(t)) return 'অর্ডার করতে: পছন্দের সালোয়ারে Order Now চাপুন → নাম, মোবাইল (+880), ঠিকানা ও ডেলিভারি এরিয়া লিখুন → Confirm Order চাপুন। আমরা কল করে কনফার্ম করবো।';
  if (/ট্র্যাক|track|অর্ডার.*কোথায়|স্ট্যাটাস|status/.test(t)) return 'Track Order-এ গিয়ে অর্ডারের মোবাইল নম্বর (+880 ছাড়া 1XXXXXXXXX) লিখলেই আপনার অর্ডারের অবস্থা দেখতে পাবেন।';
  if (/সাইজ|size|মাপ/.test(t)) return 'সাইজ সিলেক্ট করুন (বডির মাপ ইঞ্চিতে) — যেমন 38 সিলেক্ট করলে বডির মাপ 38 ইঞ্চি। প্রোডাক্ট পেজে Size Chart বাটনও আছে।';
  if (/হ্যালো|hello|hi|সালাম|আসসালামু/.test(t)) return 'আসসালামু আলাইকুম! Akshin Fashion-এ স্বাগতম 🌸 দাম, কালার, ডেলিভারি বা অর্ডার — যেকোনো প্রশ্ন করুন।';
  return 'দুঃখিত, বুঝতে পারিনি। দাম, কালার, ডেলিভারি, অর্ডার বা Track Order — এগুলো নিয়ে জিজ্ঞেস করুন। অথবা WhatsApp-এ মানুষের সাথে কথা বলুন।';
}
function chatSay(text, who) { const b = $('#chatBody'); if (!b) return; const d = document.createElement('div'); d.className = 'chat-msg ' + who; d.textContent = text; b.appendChild(d); b.scrollTop = b.scrollHeight; }
function initChat() {
  const fab = $('#chatFab'), panel = $('#chatPanel'); if (!fab || !panel) return;
  $('#chatWa').href = S && S.whatsapp ? 'https://wa.me/' + S.whatsapp : '#';
  fab.onclick = () => { const open = panel.style.display !== 'none'; panel.style.display = open ? 'none' : 'block'; if (!open && !$('#chatBody').children.length) chatSay('আসসালামু আলাইকুম! আমি Akshin Fashion-এর AI সহকারী 🌸\nদাম, কালার, ডেলিভারি, অর্ডার বা Track Order — যেকোনো প্রশ্ন করুন।', 'bot'); };
  $('#chatClose').onclick = () => panel.style.display = 'none';
  const quick = ['দাম কত?', 'কালার কী কী?', 'ডেলিভারি চার্জ?', 'অর্ডার করবো কীভাবে?', 'Track Order'];
  $('#chatQuick').innerHTML = quick.map(q => `<button type="button">${q}</button>`).join('');
  $('#chatQuick').querySelectorAll('button').forEach(b => b.onclick = () => { chatSay(b.textContent, 'user'); setTimeout(() => chatSay(chatAnswer(b.textContent), 'bot'), 300); });
  $('#chatForm').onsubmit = e => { e.preventDefault(); const v = $('#chatInput').value.trim(); if (!v) return; chatSay(v, 'user'); $('#chatInput').value = ''; setTimeout(() => chatSay(chatAnswer(v), 'bot'), 300); };
}
boot();
initChat();
