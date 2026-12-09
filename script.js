/* =========================================================
   AquaTrack — Core application script (Vanilla JS)
   ---------------------------------------------------------
   Load order on every page:
     js/icons.js  -> local SVG icon set
     js/config.js -> editable settings (UPI ID, coupons, support no.)
     js/data.js   -> real shop listings + demo catalogue
     js/qrcode.js -> offline QR code generator
     script.js    -> THIS FILE: shared helpers, storage, cart,
                     auth, orders, UPI, navbar/footer, cards
     js/pages.js  -> page-specific initialisers
   All persistence uses LocalStorage (frontend demo only).
   ========================================================= */

/* ---------------- 1. SMALL HELPERS ---------------- */
const CFG = window.AQ_CONFIG;
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
const rupee = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const getParam = (name) => new URLSearchParams(location.search).get(name);
const NA = 'Information unavailable';

// Escape any user / stored text before injecting into HTML
function esc(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fmtDate(d, withTime) {
  const date = new Date(d);
  if (isNaN(date)) return '—';
  const opts = { day: 'numeric', month: 'short', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  return date.toLocaleString('en-IN', opts);
}
function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
const isMobileNo = (p) => /^[6-9]\d{9}$/.test(String(p || ''));
const isPin = (p) => /^44\d{4}$/.test(String(p || ''));
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || ''));

/* ---------------- 2. ICONS (local, offline) ---------------- */
// Replaces <i data-lucide="name"></i> with inline SVG from js/icons.js
function renderIcons(root = document) {
  const set = window.AQ_ICONS || {};
  $$('i[data-lucide]', root).forEach((el) => {
    const name = el.getAttribute('data-lucide');
    const inner = set[name] || set['droplet'] || '';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon ' + (el.getAttribute('class') || ''));
    if (el.getAttribute('style')) svg.setAttribute('style', el.getAttribute('style'));
    svg.innerHTML = inner;
    el.replaceWith(svg);
  });
}
// Backwards-compatible shim for older code that called lucide.createIcons()
window.lucide = window.lucide || { createIcons: () => renderIcons() };

/* ---------------- 3. STORAGE (LocalStorage with error handling) ---------------- */
const KEYS = {
  cart: 'aquatrack_cart',
  users: 'aquatrack_users',
  session: 'aquatrack_session',
  orders: 'aquatrack_orders',
  subs: 'aquatrack_subscriptions',
  products: 'aquatrack_products',
  shops: 'aquatrack_shops',
  messages: 'aquatrack_messages',
  area: 'aquatrack_user_area',
  draft: 'aquatrack_checkout_draft'
};
const Store = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) {
      console.warn('[AquaTrack] Could not read', key, e);
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.warn('[AquaTrack] Could not save', key, e);
      showToast('Could not save data — browser storage may be full or disabled.', 'error');
      return false;
    }
  },
  remove(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }
};

/* ---------------- 4. DATA ACCESS (seed + admin edits) ---------------- */
function getShops() {
  const saved = Store.get(KEYS.shops, null);
  return Array.isArray(saved) ? saved : window.AQ_SHOPS_SEED.slice();
}
function saveShops(list) { Store.set(KEYS.shops, list); }
const getShop = (id) => getShops().find((s) => s.id === id);

function getProducts() {
  const saved = Store.get(KEYS.products, null);
  return Array.isArray(saved) ? saved : window.AQ_PRODUCTS_SEED.slice();
}
function saveProducts(list) { Store.set(KEYS.products, list); }
const getProduct = (id) => getProducts().find((p) => p.id === id);
const categoryOf = (key) => window.AQ_CATEGORIES.find((c) => c.key === key) || window.AQ_CATEGORIES[0];
const productImage = (p) => p.image || categoryOf(p.category).image;
const areaInfo = (name) => window.AQ_AREAS.find((a) => a.name.toLowerCase() === String(name || '').toLowerCase());
const shopProducts = (shopId) => getProducts().filter((p) => p.shopId === shopId);

// Haversine distance (km) — used for approximate distance sorting
function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371, toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ---------------- 5. LINK BUILDERS (call / WhatsApp / Maps) ---------------- */
const telLink = (phone) => 'tel:' + (String(phone).startsWith('0') ? phone : '+91' + phone);
function waLink(phone, text) {
  const t = text ? '?text=' + encodeURIComponent(text) : '';
  return phone ? 'https://wa.me/91' + phone + t : 'https://wa.me/' + t;
}
function mapsQuery(shop) {
  return [shop.name, shop.address || shop.area, shop.address && /nagpur/i.test(shop.address) ? '' : 'Nagpur, Maharashtra']
    .filter(Boolean).join(', ');
}
const mapsSearchUrl = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const mapsEmbedUrl = (q, zoom = 15) => 'https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&z=' + zoom + '&output=embed';

/* ---------------- 6. TOASTS + MODALS ---------------- */
function showToast(message, type = 'info') {
  let wrap = $('#toastWrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'toastWrap';
    wrap.className = 'toast-wrap';
    wrap.setAttribute('aria-live', 'polite');
    document.body.appendChild(wrap);
  }
  const icon = type === 'success' ? 'check-circle-2' : type === 'error' ? 'alert-circle' : 'info';
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<i data-lucide="${icon}"></i><span>${esc(message)}</span>`;
  wrap.appendChild(el);
  renderIcons(el);
  setTimeout(() => { el.classList.add('hide'); setTimeout(() => el.remove(), 300); }, 3000);
}

// Generic modal. Returns the overlay element. Close with closeModal(el).
function openModal(html, opts = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay show';
  overlay.innerHTML = `<div class="modal ${opts.wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true">
      <button class="modal-close" data-close-modal aria-label="Close"><i data-lucide="x"></i></button>
      ${html}
    </div>`;
  document.body.appendChild(overlay);
  document.body.classList.add('no-scroll');
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-modal]')) closeModal(overlay);
  });
  renderIcons(overlay);
  return overlay;
}
function closeModal(overlay) {
  if (!overlay) return;
  overlay.remove();
  if (!$('.modal-overlay')) document.body.classList.remove('no-scroll');
}
// Promise-based confirm dialog (nicer than window.confirm)
function confirmDialog(message, okLabel = 'Yes, continue', title = 'Please confirm') {
  return new Promise((resolve) => {
    const m = openModal(`<div class="modal-center"><div class="confirm-icon"><i data-lucide="alert-circle"></i></div>
      <h3>${esc(title)}</h3><p class="muted" style="margin:10px 0 20px">${esc(message)}</p>
      <div class="btn-row center-row"><button class="btn btn-ghost" data-no>Cancel</button><button class="btn btn-primary" data-yes>${esc(okLabel)}</button></div></div>`);
    m.querySelector('[data-yes]').onclick = () => { closeModal(m); resolve(true); };
    m.querySelector('[data-no]').onclick = () => { closeModal(m); resolve(false); };
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close-modal]')) resolve(false); });
  });
}

/* ---------------- 7. CART ---------------- */
const EMPTY_CART = () => ({ shopId: null, items: [], coupon: null });
function getCart() {
  const c = Store.get(KEYS.cart, null);
  if (!c || !Array.isArray(c.items)) return EMPTY_CART();
  // Drop items whose product no longer exists (e.g. deleted by admin)
  c.items = c.items.filter((i) => getProduct(i.id));
  if (!c.items.length) c.shopId = null;
  return c;
}
function saveCart(cart) {
  Store.set(KEYS.cart, cart);
  updateCartBadge();
}
const cartCount = () => getCart().items.reduce((s, i) => s + i.qty, 0);
function updateCartBadge() {
  const count = cartCount();
  $$('.cart-count').forEach((el) => {
    el.textContent = count;
    el.style.display = count > 0 ? 'grid' : 'none';
  });
}

// Add a product. AquaTrack allows ONE shop per order (like Swiggy/Zomato).
async function addToCart(productId, qty = 1, opts = {}) {
  const product = getProduct(productId);
  if (!product) { showToast('Product not found.', 'error'); return false; }
  if (product.stock <= 0) { showToast('Sorry, this product is out of stock.', 'error'); return false; }
  let cart = getCart();
  if (cart.shopId && cart.shopId !== product.shopId && cart.items.length) {
    const cur = getShop(cart.shopId);
    const next = getShop(product.shopId);
    const ok = await confirmDialog(
      `Your cart has items from "${cur ? cur.name : 'another shop'}". One order can contain items from one shop only. Clear the cart and add from "${next ? next.name : 'this shop'}"?`,
      'Clear & add', 'Replace cart items?'
    );
    if (!ok) return false;
    cart = EMPTY_CART();
  }
  cart.shopId = product.shopId;
  const line = cart.items.find((i) => i.id === productId);
  const newQty = (line ? line.qty : 0) + qty;
  if (newQty > product.stock) { showToast(`Only ${product.stock} available.`, 'error'); return false; }
  if (line) line.qty = newQty; else cart.items.push({ id: productId, qty });
  saveCart(cart);
  if (!opts.silent) showToast(`${product.name} added to cart`, 'success');
  bumpCart();
  return true;
}
function setQty(productId, qty) {
  const cart = getCart();
  const line = cart.items.find((i) => i.id === productId);
  const product = getProduct(productId);
  if (!line || !product) return;
  if (qty > product.stock) { showToast(`Only ${product.stock} available.`, 'error'); return; }
  line.qty = qty;
  if (line.qty <= 0) cart.items = cart.items.filter((i) => i.id !== productId);
  if (!cart.items.length) { cart.shopId = null; cart.coupon = null; }
  saveCart(cart);
}
function removeFromCart(productId) { setQty(productId, 0); showToast('Item removed from cart', 'info'); }
function clearCart() { Store.remove(KEYS.cart); updateCartBadge(); }
function bumpCart() {
  $$('.cart-btn').forEach((b) => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); });
}

// Validate a coupon code against a subtotal. Returns {ok, msg, coupon}
function checkCoupon(code, subtotal) {
  if (!code) return { ok: false, msg: 'Enter a coupon code.' };
  const key = String(code).trim().toUpperCase();
  const c = CFG.coupons[key];
  if (!c) return { ok: false, msg: 'Invalid coupon code.' };
  if (subtotal < c.min) return { ok: false, msg: `Add items worth ${rupee(c.min - subtotal)} more to use ${key}.` };
  return { ok: true, msg: `${key} applied — ${c.label}`, code: key, coupon: c };
}
// Price breakdown for the cart
function cartTotals(cart = getCart()) {
  const lines = cart.items.map((i) => {
    const p = getProduct(i.id);
    return { ...i, product: p, lineTotal: p.price * i.qty };
  });
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  let delivery = subtotal === 0 ? 0 : subtotal >= CFG.delivery.freeAbove ? 0 : CFG.delivery.baseFee;
  let discount = 0;
  let coupon = null;
  if (cart.coupon) {
    const chk = checkCoupon(cart.coupon, subtotal);
    if (chk.ok) {
      coupon = chk.code;
      if (chk.coupon.type === 'percent') discount = Math.round((subtotal * chk.coupon.value) / 100);
      else if (chk.coupon.type === 'flat') discount = chk.coupon.value;
      else if (chk.coupon.type === 'delivery') delivery = 0;
    }
  }
  discount = Math.min(discount, subtotal);
  const total = Math.max(0, subtotal - discount + delivery);
  return { lines, subtotal, delivery, discount, coupon, total };
}

/* ---------------- 8. DEMO AUTHENTICATION ----------------
   WARNING: frontend-only demo. Passwords are hashed in the
   browser and stored in LocalStorage — NOT secure for production. */
async function hashPassword(pw) {
  try {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('aq::' + pw));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* fall through */ }
  let h = 0; // simple fallback hash (insecure-context browsers)
  for (const ch of 'aq::' + pw) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 'f' + h.toString(16);
}
const getUsers = () => Store.get(KEYS.users, []);
function currentUser() {
  const s = Store.get(KEYS.session, null);
  if (!s) return null;
  return getUsers().find((u) => u.email === s.email) || null;
}
async function registerUser(data) {
  const users = getUsers();
  if (users.some((u) => u.email.toLowerCase() === data.email.toLowerCase())) throw new Error('An account with this email already exists. Please log in.');
  if (users.some((u) => u.mobile === data.mobile)) throw new Error('This mobile number is already registered.');
  const user = {
    name: data.name, mobile: data.mobile, email: data.email.toLowerCase(),
    address: data.address, area: data.area, pin: data.pin,
    passwordHash: await hashPassword(data.password), createdAt: new Date().toISOString()
  };
  users.push(user);
  Store.set(KEYS.users, users);
  Store.set(KEYS.session, { email: user.email, at: Date.now() });
  return user;
}
async function loginUser(idOrEmail, password) {
  const id = String(idOrEmail).trim().toLowerCase();
  const user = getUsers().find((u) => u.email === id || u.mobile === id);
  if (!user) throw new Error('No account found. Please sign up first.');
  if (user.passwordHash !== (await hashPassword(password))) throw new Error('Incorrect password.');
  Store.set(KEYS.session, { email: user.email, at: Date.now() });
  return user;
}
function logoutUser() {
  Store.remove(KEYS.session);
  showToast('Logged out', 'info');
  setTimeout(() => (location.href = 'index.html'), 500);
}

/* ---------------- 9. ORDERS + TRACKING ---------------- */
const STAGES = [
  { label: 'Order Placed', icon: 'receipt', note: 'We have received your order.' },
  { label: 'Shop Confirmed', icon: 'store', note: 'The RO shop has accepted your order.' },
  { label: 'Preparing Water Can', icon: 'droplets', note: 'Cans are being filled and sealed.' },
  { label: 'Out for Delivery', icon: 'bike', note: 'Your delivery partner is on the way.' },
  { label: 'Delivered', icon: 'package-check', note: 'Enjoy pure, fresh water!' }
];
const PAYMENT_STATUSES = ['Pending', 'Awaiting Verification', 'Demo Payment', 'Cash on Delivery', 'Verified by Admin (manual)'];
const getOrders = () => Store.get(KEYS.orders, []);
const saveOrders = (list) => Store.set(KEYS.orders, list);
const getOrder = (id) => getOrders().find((o) => o.id === id);
function updateOrder(id, patch) {
  const list = getOrders();
  const i = list.findIndex((o) => o.id === id);
  if (i < 0) return null;
  list[i] = { ...list[i], ...patch, updatedAt: new Date().toISOString() };
  saveOrders(list);
  return list[i];
}
// Unique, readable IDs e.g. AQ-261209-4821
function makeId(prefix, existing) {
  const d = new Date();
  const ymd = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  let id;
  do { id = `${prefix}-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`; } while (existing.includes(id));
  return id;
}
const newOrderId = () => makeId('AQ', getOrders().map((o) => o.id));

// Current tracking stage: admin/manual override, otherwise simulated by time
function orderStage(order) {
  if (order.status === 'Cancelled') return -1;
  if (order.manualStage != null) return order.manualStage;
  const step = (CFG.trackingStepSeconds || 20) * 1000;
  return Math.min(STAGES.length - 1, Math.floor((Date.now() - new Date(order.createdAt).getTime()) / step));
}
const orderStageLabel = (o) => (orderStage(o) < 0 ? 'Cancelled' : STAGES[orderStage(o)].label);

/* ---------------- 10. UPI PAYMENT HELPERS ----------------
   Generates standard UPI deep links + a scannable QR code.
   NOTE: clicking "Pay" does NOT confirm payment. Real
   verification needs a payment gateway / trusted backend. */
function upiQuery(amount, ref) {
  // Exactly the fields required: pa, pn, am, cu, tn (= order / subscription ID)
  const enc = (v) => encodeURIComponent(v).replace(/%40/g, '@');
  return [
    'pa=' + enc(CFG.upi.id),
    'pn=' + enc(CFG.upi.payeeName),
    'am=' + Number(amount).toFixed(2),
    'cu=INR',
    'tn=' + enc(ref)
  ].join('&');
}
function upiLinks(amount, ref, note) {
  const q = upiQuery(amount, ref);
  return {
    generic: 'upi://pay?' + q,
    gpay: 'tez://upi/pay?' + q,
    phonepe: 'phonepe://pay?' + q,
    paytm: 'paytmmp://pay?' + q
  };
}
function upiQR(amount, ref, note, size = 220) {
  try {
    return window.AQQR.toSVG(upiLinks(amount, ref, note).generic, { size });
  } catch (e) {
    console.error(e);
    return '<p class="muted">QR could not be generated.</p>';
  }
}
async function copyText(text, label = 'Copied') {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e2) { /* ignore */ }
    ta.remove();
  }
  showToast(label + ': ' + text, 'success');
}
// Reusable payment panel (used on checkout, orders and subscriptions)
function upiPanelHTML(amount, ref, note) {
  const l = upiLinks(amount, ref, note);
  return `
    <div class="upi-panel">
      <div class="upi-qr-wrap">
        <div class="upi-qr">${upiQR(amount, ref, note)}</div>
        <div class="upi-amount">${rupee(amount)}</div>
        <div class="upi-ref">Ref: ${esc(ref)}</div>
      </div>
      <div class="upi-side">
        <label class="mini-label">Pay to UPI ID</label>
        <div class="upi-id-row"><span class="upi-id">${esc(CFG.upi.id)}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(CFG.upi.id)}" data-copy-label="UPI ID copied"><i data-lucide="copy"></i> Copy</button></div>
        <a class="btn btn-primary btn-block" href="${l.generic}" data-upi-pay><i data-lucide="smartphone"></i> Pay ${rupee(amount)} using UPI</a>
        <div class="upi-apps">
          <a href="${l.gpay}" class="upi-app gpay" data-upi-pay><span>G</span>Google Pay</a>
          <a href="${l.phonepe}" class="upi-app phonepe" data-upi-pay><span>Pe</span>PhonePe</a>
          <a href="${l.paytm}" class="upi-app paytm" data-upi-pay><span>P</span>Paytm</a>
        </div>
        <ol class="upi-steps">
          <li><strong>On mobile:</strong> tap a button above — your UPI app opens with the amount pre-filled.</li>
          <li><strong>On desktop:</strong> scan the QR with any UPI app.</li>
          <li>Check the payee is <strong>${esc(CFG.upi.payeeName)}</strong> and amount is <strong>${rupee(amount)}</strong>, then enter your UPI PIN <em>only inside your UPI app</em>.</li>
          <li>Come back and tap <strong>"I have paid"</strong> — status becomes <em>Awaiting Verification</em>.</li>
        </ol>
      </div>
    </div>`;
}

/* ---------------- 11. NAVBAR / FOOTER / FLOATING BUTTONS ---------------- */
function navbarHTML(active) {
  const links = [
    { href: 'index.html', label: 'Home', key: 'home', icon: 'home' },
    { href: 'shops.html', label: 'Explore Shops', key: 'shops', icon: 'store' },
    { href: 'products.html', label: 'Products', key: 'products', icon: 'package' },
    { href: 'subscriptions.html', label: 'Subscriptions', key: 'subscriptions', icon: 'repeat' },
    { href: 'orders.html', label: 'My Orders', key: 'orders', icon: 'clipboard-list' },
    { href: 'about.html', label: 'About Us', key: 'about', icon: 'info' }
  ];
  const user = currentUser();
  const navLinks = links.map((l) =>
    `<a href="${l.href}" class="nav-link ${active === l.key ? 'active' : ''}"><i data-lucide="${l.icon}" class="nav-ico"></i>${l.label}</a>`).join('');
  const account = user
    ? `<div class="user-menu">
         <button class="user-chip" data-user-toggle aria-haspopup="true"><span class="avatar">${esc(user.name.charAt(0).toUpperCase())}</span><span class="uname">${esc(user.name.split(' ')[0])}</span><i data-lucide="chevron-down"></i></button>
         <div class="user-dropdown">
           <div class="ud-head"><strong>${esc(user.name)}</strong><span>${esc(user.email)}</span></div>
           <a href="orders.html"><i data-lucide="clipboard-list"></i> My Orders</a>
           <a href="subscriptions.html#mysub"><i data-lucide="repeat"></i> My Subscription</a>
           <a href="admin.html"><i data-lucide="layout-dashboard"></i> Admin (demo)</a>
           <button data-logout><i data-lucide="log-out"></i> Logout</button>
         </div>
       </div>`
    : `<a href="login.html" class="btn btn-primary btn-sm desktop-cta ${active === 'login' ? 'active' : ''}"><i data-lucide="log-in"></i> Login / Signup</a>`;
  return `
  <header class="navbar" id="navbar">
    <div class="container nav-container">
      <a href="index.html" class="logo" aria-label="AquaTrack home">
        <span class="logo-icon"><i data-lucide="droplets"></i></span>
        <span class="logo-text">Aqua<span>Track</span><small>Nagpur</small></span>
      </a>
      <nav class="nav-links" id="navLinks" aria-label="Main">
        ${navLinks}
        ${user ? `<button class="nav-link mobile-only" data-logout><i data-lucide="log-out" class="nav-ico"></i>Logout (${esc(user.name.split(' ')[0])})</button>`
               : `<a href="login.html" class="nav-link mobile-only ${active === 'login' ? 'active' : ''}"><i data-lucide="log-in" class="nav-ico"></i>Login / Signup</a>`}
      </nav>
      <div class="nav-actions">
        ${account}
        <a href="cart.html" class="cart-btn ${active === 'cart' ? 'active' : ''}" aria-label="Cart">
          <i data-lucide="shopping-cart"></i>
          <span class="cart-count" style="display:none">0</span>
        </a>
        <button class="hamburger" id="hamburger" aria-label="Toggle menu" aria-expanded="false"><i data-lucide="menu"></i></button>
      </div>
    </div>
  </header>`;
}

function footerHTML() {
  const sp = CFG.supportPhone;
  const areas = window.AQ_AREAS.map((a) => `<a href="shops.html?area=${encodeURIComponent(a.name)}">${a.name}</a>`).join('');
  return `
  <footer class="footer">
    <div class="footer-wave" aria-hidden="true"><svg viewBox="0 0 1440 80" preserveAspectRatio="none"><path d="M0,40 C240,80 480,0 720,30 C960,60 1200,10 1440,40 L1440,0 L0,0 Z" fill="currentColor"/></svg></div>
    <div class="container footer-grid">
      <div>
        <a href="index.html" class="logo footer-logo"><span class="logo-icon"><i data-lucide="droplets"></i></span><span class="logo-text">Aqua<span>Track</span></span></a>
        <p class="footer-tag">${esc(CFG.tagline)}</p>
        <p>A Nagpur-based platform concept connecting homes and offices with nearby RO water suppliers.</p>
      </div>
      <div>
        <h4>Explore</h4>
        <a href="shops.html">Explore Shops</a><a href="products.html">Products</a><a href="subscriptions.html">Subscriptions</a>
        <a href="orders.html">My Orders &amp; Tracking</a><a href="about.html">About Us</a><a href="admin.html">Admin Dashboard (demo)</a>
      </div>
      <div class="footer-areas">
        <h4>Areas in Nagpur</h4>
        <div class="area-links">${areas}</div>
      </div>
      <div>
        <h4>Support</h4>
        <p class="contact-line"><i data-lucide="map-pin"></i> Nagpur, Maharashtra, India</p>
        <p class="contact-line"><i data-lucide="phone"></i> ${sp ? `<a href="${telLink(sp)}">+91 ${esc(sp)}</a>` : 'Support number: configure in js/config.js'}</p>
        ${CFG.supportEmail ? `<p class="contact-line"><i data-lucide="mail"></i> <a href="mailto:${esc(CFG.supportEmail)}">${esc(CFG.supportEmail)}</a></p>` : ''}
        <p class="contact-line"><i data-lucide="indian-rupee"></i> UPI: ${esc(CFG.upi.id)}</p>
        <a href="index.html#contact" class="btn btn-light btn-sm" style="margin-top:10px"><i data-lucide="send"></i> Contact us</a>
      </div>
    </div>
    <div class="footer-bottom container">
      <p>© ${new Date().getFullYear()} AquaTrack · College project prototype. Shop details come from public listings (sources linked on each shop). Prices, plans and testimonials are illustrative. Payments are not verified automatically.</p>
    </div>
  </footer>`;
}

function floatingHTML() {
  const msg = 'Hi AquaTrack! I need help with a water can order in Nagpur.';
  return `
    <a class="wa-float" href="${waLink(CFG.supportPhone || '', msg)}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp" title="${CFG.supportPhone ? 'Chat with AquaTrack support' : 'Share via WhatsApp (support number not configured)'}">
      <svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.2.6 4.4 1.7 6.3L3 29l7.3-1.9c1.8 1 3.8 1.5 5.8 1.5 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23.1c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4a10.4 10.4 0 0 1-1.6-5.5C5.3 9.8 10.1 5.1 16 5.1s10.6 4.7 10.6 10.5S21.9 26.1 16 26.1zm5.8-7.8c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.6-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.7 5.8 5.1 2.9 1.1 3.4.9 4 .8.6-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/></svg>
    </a>
    <button class="to-top" aria-label="Back to top" data-to-top><i data-lucide="arrow-right" style="transform:rotate(-90deg)"></i></button>`;
}

function renderChrome() {
  const page = document.body.dataset.page || 'home';
  const navRoot = $('#navbar-root');
  const footRoot = $('#footer-root');
  if (navRoot) navRoot.innerHTML = navbarHTML(page);
  if (footRoot) footRoot.innerHTML = footerHTML();
  const fl = document.createElement('div');
  fl.innerHTML = floatingHTML();
  document.body.append(...fl.children);
  updateCartBadge();
}

/* ---------------- 12. CARD RENDERERS ---------------- */
function productCard(p, opts = {}) {
  const shop = getShop(p.shopId);
  const cat = categoryOf(p.category);
  const inStock = p.stock > 0;
  return `
  <article class="product-card reveal" data-product-card="${esc(p.id)}">
    <div class="product-media">
      <span class="product-size-badge">${esc(cat.label)}</span>
      ${p.bestseller ? '<span class="bestseller-badge"><i data-lucide="trending-up"></i> Best seller</span>' : ''}
      <img src="${esc(productImage(p))}" alt="${esc(p.name)}" loading="lazy" data-fallback />
    </div>
    <div class="product-body">
      <h3>${esc(p.name)}</h3>
      <a class="product-shop" href="shop-details.html?id=${encodeURIComponent(p.shopId)}"><i data-lucide="store"></i> ${shop ? esc(shop.name) + ' · ' + esc(shop.area) : 'Shop unavailable'}</a>
      ${opts.compact ? '' : `<p class="product-desc">${esc(p.desc || '')}</p>`}
      <div class="product-meta">
        <span class="price">${rupee(p.price)} <small>/ ${esc(p.unit || 'item')}</small></span>
        <span class="avail ${inStock ? 'in' : 'out'}"><i data-lucide="${inStock ? 'check-circle-2' : 'x-circle'}"></i> ${inStock ? `Available: ${p.stock}` : 'Out of stock'}</span>
      </div>
      <span class="demo-chip" title="Actual shop pricing is not published online — this is an editable sample price."><i data-lucide="tag"></i> Sample price (demo)</span>
      <div class="btn-row">
        <button class="btn btn-outline btn-sm" data-add-cart="${esc(p.id)}" ${inStock ? '' : 'disabled'}><i data-lucide="plus"></i> Add to Cart</button>
        <button class="btn btn-primary btn-sm" data-buy-now="${esc(p.id)}" ${inStock ? '' : 'disabled'}><i data-lucide="zap"></i> Buy Now</button>
      </div>
    </div>
  </article>`;
}

// Action buttons for a real shop (Call / WhatsApp / Maps)
function shopActionsHTML(s) {
  const hasMobile = isMobileNo(s.phone);
  const callNo = s.phone || s.altPhone;
  const msg = `Hello ${s.name}, I found your listing on AquaTrack. Do you deliver RO water cans in ${s.area}, Nagpur?`;
  return `
    <div class="shop-actions">
      ${callNo ? `<a href="${telLink(callNo)}" class="sa-btn sa-call"><i data-lucide="phone"></i> Call</a>`
               : `<span class="sa-btn sa-disabled" title="${NA}"><i data-lucide="phone-off"></i> No number</span>`}
      ${hasMobile ? `<a href="${waLink(s.phone, msg)}" target="_blank" rel="noopener" class="sa-btn sa-wa"><i data-lucide="message-circle"></i> WhatsApp</a>`
                  : `<span class="sa-btn sa-disabled" title="${NA}"><i data-lucide="message-circle"></i> WhatsApp N/A</span>`}
      <a href="${mapsSearchUrl(mapsQuery(s))}" target="_blank" rel="noopener" class="sa-btn sa-map"><i data-lucide="map"></i> Google Maps</a>
    </div>`;
}

function shopCard(s, opts = {}) {
  const prods = shopProducts(s.id);
  const minPrice = prods.length ? Math.min(...prods.map((p) => p.price)) : null;
  const sizes = [...new Set(prods.map((p) => categoryOf(p.category).label))];
  const dist = opts.distance != null ? `<span class="dist-pill"><i data-lucide="navigation"></i> ~${opts.distance.toFixed(1)} km</span>` : '';
  return `
  <article class="shop-card reveal">
    <div class="shop-media">
      <img src="${esc(s.image || 'images/shop-placeholder.svg')}" alt="${esc(s.name)}" loading="lazy" data-fallback />
      <span class="shop-area-tag"><i data-lucide="map-pin"></i> ${esc(s.area)}</span>
      <span class="listing-badge ${s.adminAdded ? 'admin' : ''}"><i data-lucide="${s.adminAdded ? 'pencil' : 'shield-check'}"></i> ${s.adminAdded ? 'Added by admin (demo)' : 'Public listing'}</span>
    </div>
    <div class="shop-body">
      <div class="shop-title-row"><h3>${esc(s.name)}</h3>${dist}</div>
      <div class="shop-cat">${esc(s.category || 'Water supplier')}${s.locality ? ' · ' + esc(s.locality) : ''}</div>
      <ul class="shop-facts">
        <li><i data-lucide="map-pin"></i><span>${s.address ? esc(s.address) + (s.pin ? ' – ' + esc(s.pin) : '') : `<em class="na">Address: ${NA}</em>`}</span></li>
        <li><i data-lucide="phone"></i><span>${s.phone ? '+91 ' + esc(s.phone) : s.altPhone ? esc(s.altPhone) : `<em class="na">Phone: ${NA}</em>`}</span></li>
        <li><i data-lucide="clock"></i><span>${s.hours ? esc(s.hours) : `<em class="na">Hours: ${NA}</em>`}</span></li>
        <li><i data-lucide="truck"></i><span>${s.delivery === true ? 'Home delivery available' : s.delivery === false ? 'No home delivery' : `<em class="na">Delivery: ${NA} — call to confirm</em>`}</span></li>
        <li><i data-lucide="star"></i><span>${s.rating ? `${esc(s.rating.value)} (${esc(s.rating.count)} reviews on ${esc(s.rating.site)})` : '<em class="na">Rating: not available</em>'}</span></li>
      </ul>
      <div class="size-chips">${sizes.length ? sizes.map((z) => `<span>${esc(z)}</span>`).join('') + `<span class="from">from ${rupee(minPrice)}*</span>` : '<span class="muted-chip">Not on AquaTrack catalogue yet</span>'}</div>
      ${shopActionsHTML(s)}
      <a href="shop-details.html?id=${encodeURIComponent(s.id)}" class="btn btn-primary btn-block btn-sm"><i data-lucide="eye"></i> View shop${prods.length ? ' & order' : ''}</a>
      ${s.source ? `<a class="source-link" href="${esc(s.source.url)}" target="_blank" rel="noopener">Source: ${esc(s.source.name)} <i data-lucide="external-link"></i></a>` : ''}
    </div>
  </article>`;
}

/* ---------------- 13. UI BEHAVIOURS ---------------- */
function setupReveal(root = document) {
  const els = $$('.reveal:not(.visible)', root);
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('visible')); return; }
  const obs = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('visible'); obs.unobserve(en.target); } });
  }, { threshold: 0.08 });
  els.forEach((e) => obs.observe(e));
}
// Replace broken images with a water-themed fallback
function setupImageFallbacks() {
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName === 'IMG' && !img.dataset.failed) {
      img.dataset.failed = '1';
      img.src = 'images/fallback.svg';
    }
  }, true);
}
// Re-render icons/reveal after any dynamic HTML change
function refreshUI(root = document) { renderIcons(root); setupReveal(root); }

function bindGlobalEvents() {
  document.addEventListener('click', async (e) => {
    const t = e.target;
    const add = t.closest('[data-add-cart]');
    if (add) { e.preventDefault(); await addToCart(add.dataset.addCart, 1); return; }

    const buy = t.closest('[data-buy-now]');
    if (buy) {
      e.preventDefault();
      const id = buy.dataset.buyNow;
      const inCart = getCart().items.some((i) => i.id === id);
      if (inCart || (await addToCart(id, 1, { silent: true }))) location.href = 'checkout.html';
      return;
    }
    const copy = t.closest('[data-copy]');
    if (copy) { e.preventDefault(); copyText(copy.dataset.copy, copy.dataset.copyLabel || 'Copied'); return; }

    if (t.closest('[data-upi-pay]')) {
      // Deep links only work on phones with a UPI app installed
      if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        showToast('UPI app links open on mobile phones. On a computer, please scan the QR code.', 'info');
      }
      return;
    }
    if (t.closest('[data-logout]')) { e.preventDefault(); logoutUser(); return; }

    const ut = t.closest('[data-user-toggle]');
    if (ut) { ut.parentElement.classList.toggle('open'); return; }
    if (!t.closest('.user-menu')) $$('.user-menu.open').forEach((m) => m.classList.remove('open'));

    if (t.closest('#hamburger')) {
      const nav = $('#navbar');
      nav.classList.toggle('nav-open');
      $('#hamburger').setAttribute('aria-expanded', nav.classList.contains('nav-open'));
      return;
    }
    if (t.closest('.nav-link')) { const nav = $('#navbar'); if (nav) nav.classList.remove('nav-open'); }
    if (t.closest('[data-to-top]')) window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { const m = $$('.modal-overlay').pop(); if (m) closeModal(m); }
  });

  // Navbar shadow + back-to-top visibility
  const onScroll = () => {
    const y = window.scrollY;
    const nav = $('#navbar');
    if (nav) nav.classList.toggle('scrolled', y > 10);
    const tt = $('.to-top');
    if (tt) tt.classList.toggle('show', y > 600);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Keep cart badge in sync across tabs
  window.addEventListener('storage', (e) => { if (e.key === KEYS.cart) updateCartBadge(); });
}

function hideLoader() {
  const l = $('#pageLoader');
  if (l) { l.classList.add('done'); setTimeout(() => l.remove(), 500); }
}

/* ---------------- 14. BOOT ---------------- */
document.addEventListener('DOMContentLoaded', () => {
  try {
    setupImageFallbacks();
    renderChrome();
    bindGlobalEvents();
    const page = document.body.dataset.page;
    const init = window.AQ_PAGES && window.AQ_PAGES[page];
    if (typeof init === 'function') init();
  } catch (err) {
    console.error('[AquaTrack] Page error:', err);
    showToast('Something went wrong loading this page. Please refresh.', 'error');
  } finally {
    refreshUI();
    setTimeout(hideLoader, 250);
  }
});
window.addEventListener('load', hideLoader);
