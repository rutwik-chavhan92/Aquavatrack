# AquaTrack — Pure Water. Fast Delivery. At Your Doorstep.

A frontend prototype of an RO water can delivery platform for **Nagpur, Maharashtra**.
It's built with HTML5, CSS3 and vanilla JavaScript, and all data is kept in LocalStorage. There is no backend and no framework.

## Run it in VS Code
1. Open the `AquaTrack` folder in VS Code.
2. Install the **Live Server** extension (by Ritwick Dey).
3. Right-click `index.html` and choose **Open with Live Server**.
   You can also just double-click `index.html`, since everything works from disk.

The site needs no internet connection: icons, the QR generator and the illustrations are all local.
Google Fonts and the embedded Google Maps panels do need internet. Without it, the site falls back to system fonts and the map panels stay blank.

## Pages
| Page | File |
|---|---|
| Home (hero search, popular shops, best sellers, how it works, plans, testimonials, contact) | `index.html` |
| Explore Shops (area-wise finder, PIN search, filters, distance sort, area map) | `shops.html` |
| Shop details (call / WhatsApp / Google Maps, embedded map, products) | `shop-details.html?id=...` |
| Products (6 categories, search, shop filter, price sort) | `products.html` |
| Cart (quantities, coupons, delivery charges) | `cart.html` |
| Checkout (validation, shop / date / slot, UPI QR + intent links, COD) | `checkout.html` |
| My Orders + tracking + confirmation | `orders.html?id=...` |
| Subscriptions | `subscriptions.html` |
| Login / Signup (demo auth) | `login.html` |
| About Us | `about.html` |
| Admin dashboard (demo login `admin` / `admin123`) | `admin.html` |

## Folder structure
```
index.html … admin.html   pages
style.css                 all styles (responsive, mobile-first)
script.js                 core: storage, cart, auth, orders, UPI, navbar/footer, cards
js/config.js              ← EDIT: UPI ID, support number, coupons, delivery fee, admin login
js/data.js                real shop listings, areas/PINs, demo products, plans
js/pages.js               page-specific logic
js/qrcode.js              offline QR code generator (UPI QR)
js/icons.js               local icon set (Lucide, ISC licence)
images/                   photos + SVG illustrations (products/, fallback.svg)
```

## Demo coupon codes
`AQUA10` (10% off) · `FIRST50` (₹50 off above ₹200) · `NAGPUR20` (₹20 off above ₹100) · `FREEDEL` (free delivery)

## Data honesty
* **Shops** are real public listings (Grotal, magicpin, Justdial, TradeIndia), checked in Dec 2026, and each card links to its source. Fields we couldn't verify show *Information unavailable*. No ratings or hours were invented.
* We could not find any independently verifiable listing for **Pratap Nagar** or **Medical Square**. For those areas the site shows *Information unavailable* and a Google Maps area search instead.
* **Prices, plans and testimonials** are illustrative and labelled that way on the site.
* **Payments**: clicking "Pay" never marks an order as paid. The status goes *Pending*, then *Awaiting Verification* (once the customer taps "I have paid") or *Demo Payment*. Real verification needs a payment gateway or a backend.
* **Authentication and admin** are frontend demos only. They are not secure.
