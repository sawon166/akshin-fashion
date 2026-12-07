# Akshin Fashion — E-commerce Website

Complete, production-ready Node.js e-commerce website for **Akshin Fashion**
(Bangladesh women's clothing), with a customer storefront and a separate
professional admin panel. All content on the site — shop name, phone,
WhatsApp, Facebook, announcement, delivery charges, categories, products,
prices, images, banners, footer text — is editable from the admin panel;
nothing the owner needs to change is hard-coded.

**Akshin content only:** the shop's real products come first — ready-made
cotton salwars in 4 colours (Red, Black, White, Navy Blue) and 2 cuts
(সুতি প্লাজু / সুতি প্যান্ট কাট) at **200 tk/piece**, Cash on Delivery,
delivery Inside Dhaka ৳80 / Dhaka Sub-Urban ৳120 / Outside Dhaka ৳150,
**FREE delivery on 6+ pieces**. Other women's-clothing categories
(Three Piece, Saree, Kurti, Lehenga, Hijab) are seeded so new items can be
added from admin at any time. No other shop's name, logo, photos or
marketing text is used anywhere — only the layout/design structure is
inspired by common Bangladeshi fashion-store layouts.

## Features

- **Storefront:** announcement marquee, sticky header (text shop name,
  search, cart pill with total + count, account icon, Track Order), desktop
  category bar, mobile hamburger drawer (Home on top, expandable
  sub-categories, Track Order, My Account), hero slider (dots/arrows) +
  2 stacked side banners, round Top Categories, Flash Sale with countdown
  + sold progress bars, Hot Deal section with its own countdown, category sections, All Products, wide promo banner,
  support strip (editable in admin → Settings), dark footer, floating Facebook / Call / WhatsApp buttons.
- **Product page:** unlimited images with thumbnails, per-colour images
  (picking a colour switches the main photo; cart/order keep that colour's
  photo), large bold Colour / Quantity labels, Bengali size label
  "সাইজ সিলেক্ট করুন (বডির মাপ ইঞ্চিতে)" + hint, Size Chart button scrolling
  to that product's size chart, full-width Order Now (shine animation) +
  Add to Cart + WhatsApp ("এই পণ্যটি সম্পর্কে বিস্তারিত জানতে মেসেজ করুন")
  side by side, Cash on Delivery box (3 delivery areas).
- **Cart & COD checkout:** Cash on Delivery only, no online payment, no
  coupon field. Phone field with fixed +880 prefix — typing +880 or 0 is
  auto-adjusted to the 11-digit number. Free delivery on 6+ pieces.
- **Order Confirmed invoice page** (shop, invoice no., date, customer,
  items with photos, subtotal, discount, delivery, COD total).
- **Track Order** by mobile number only — no invoice number needed.
- **Customer accounts:** registration (name, +880 mobile, optional
  email/address, password + confirm) + login tab, My Account (edit profile,
  change password, logout, my orders), checkout pre-fills. Passwords are
  hashed with bcryptjs and never shown in admin.
- **Admin panel (`/admin`):** dashboard (sales / orders / products /
  customers), orders (status pipeline, search by phone, view invoice),
  products CRUD (prices, stock, sizes, colours with per-colour images,
  multiple images, description, size chart, flash sale + sold count,
  featured), categories CRUD, banners CRUD (hero / side / wide, link, order
  — a banner with no link goes nowhere when clicked), settings (shop info,
  delivery charges, free-delivery threshold, social links, announcement),
  customers list (no passwords shown), admin password change.

## Tech

Node.js (JavaScript) + Express, `server.js` entry, Node 22, no build step.
Data in `data/db.json` (JSON file store) + uploads in `public/uploads`
(multer). Sessions with `express-session`.

## Run locally

```bash
cd akshin-fashion
npm install
npm start
# Storefront: http://localhost:3000
# Admin:      http://localhost:3000/admin
```

Admin login — set it yourself first (there is NO default password):

1. Copy `.env.example` to `.env` and set a long random `SESSION_SECRET`
   (generate one: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   and a strong `ADMIN_PASSWORD` (min 8 chars, upper + lower + digit + symbol).
2. Start the server. The admin account is created from those env vars only.
3. Log in at `/admin` with `ADMIN_EMAIL` / your `ADMIN_PASSWORD`.

If an admin account already exists in `data/db.json` from an older version,
log in with its existing password, then change it immediately in
Admin → Settings → Change Admin Password. Never share the admin password.

## Deploy — Vercel

1. Push this folder to a GitHub repo.
2. Vercel → Add New → Project → import the repo.
3. Framework: **Other**. Build command: none. Output: none.
   (The included `vercel.json` routes everything to `server.js` via
   `@vercel/node`.)
4. Environment variables: `SESSION_SECRET` (long random string),
   `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
5. Deploy. Note: Vercel's filesystem is ephemeral, so `data/db.json`
   changes made in admin will not persist across redeploys/instances —
   back up `db.json` regularly, or move the store to a hosted database
   for long-term production.

## Deploy — Hostinger (Node.js hosting)

1. Hostinger → Hosting → Advanced → **Node.js** → Create Application.
2. Framework: **Other**, Node.js version: **22**, Application root: the
   folder you upload this project to, Entry file / Startup file:
   **`server.js`**.
3. Upload the project files (File Manager / Git) and run `npm install`
   (via the Node.js panel terminal, or SSH).
4. Set environment variables in the Node.js panel:
   `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
   Leave `PORT` unset — Hostinger assigns it.
5. Start / Restart the app. On Hostinger the `data/db.json` file persists,
   so admin edits and orders are kept.

## Project structure

```
server.js            Express app + all APIs (public + admin), session auth
package.json         express, bcryptjs, express-session, multer
vercel.json          Vercel routing to server.js
.env.example         env vars to copy
data/db.json         Seed data: settings, categories, products, banners, orders
public/index.html    Storefront shell
public/admin.html    Admin shell
public/css/style.css Storefront styles (maroon / rose pink / gold)
public/css/admin.css Admin styles (same palette)
public/js/app.js     Storefront SPA (#/ routing, cart, checkout, track, account)
public/js/admin.js   Admin panel (dashboard, orders, CRUD, settings)
public/images/       Local placeholder SVG artwork (Akshin only, no copied photos)
public/uploads/      Admin-uploaded product/banner images
```

## Security

Hardened to current best practice for a small shop — **no site can honestly
promise it is "unhackable"**, and this one does not. What is in place:

- **Headers (helmet):** Content-Security-Policy (self-only scripts/styles/
  images), HSTS, X-Frame-Options DENY, nosniff, no-referrer, no `X-Powered-By`.
  A Permissions-Policy header disables camera/microphone/geolocation.
- **Brute-force protection:** rate limits on all `/api/` routes, stricter
  limits on login/register and on order creation (30 orders / 15 min / IP),
  plus **account lockout — 5 failed logins lock
  that account for 15 minutes** (admin + customer).
- **Passwords:** bcrypt with 12 rounds; strong policy everywhere (min 8
  chars, upper + lower + digit + symbol) for admin and customer passwords.
  Password hashes are stripped from every API response — the admin panel
  never sees them.
- **Sessions:** regenerated on every login (no session fixation), httpOnly +
  sameSite=lax cookies, `secure` cookies in production, 2-hour absolute
  lifetime with **30-minute inactivity logout**, logout destroys the session.
  The session cookie is named `akshin.sid` (not the default `connect.sid`).
- **Admin 2FA (TOTP):** the admin can enable two-factor authentication in
  Admin → Settings. Login then needs a 6-digit code from an authenticator
  app (Google Authenticator / Authy) as well as the password; the TOTP
  secret is stored server-side only and is never returned by any API.
- **Secrets:** `SESSION_SECRET` must come from env — the server **refuses to
  start in production without it**. There is **no default admin password**;
  the admin is created only from a strong `ADMIN_PASSWORD` env var.
- **Input validation:** every API validates/sanitises its inputs (names,
  phones, emails, addresses, prices, quantities, URLs, statuses, settings —
  whitelisted fields only). Prices and order totals are always computed
  server-side from the database, never trusted from the client.
- **Orders:** an invoice can only be viewed by the customer who placed it,
  their logged-in account, or an admin — guessing an order ID is not enough.
- **Files:** `data/db.json`, `.env` and dotfiles are never served. Uploads
  accept JPG/PNG/WebP/GIF only (no SVG — it can carry scripts), random
  filenames, 5 MB max.
- **Output escaping:** the storefront/admin escape user-entered text before
  rendering it, and the server returns generic errors (no stack traces).

**Owner must-do checklist:**

1. Set a long random `SESSION_SECRET` and a strong `ADMIN_PASSWORD` in the
   hosting env vars (see `.env.example`) — never commit `.env`.
2. If the admin password is still an old/weak one, change it now in
   Admin → Settings → Change Admin Password.
3. Keep Node.js and dependencies updated (`npm update` / `npm audit`).
4. Use HTTPS only in production (Vercel/Hostinger provide it) and do not
   expose the server directly without it.
5. Back up `data/db.json` regularly.

**Still not included:** two-factor authentication (no TOTP yet — add it
before promising 2FA), a real database (the JSON file store is fine for a
small shop but has no concurrent-write guarantees), and a WAF/bot service
(e.g. Cloudflare) — all three are worth adding as the shop grows.

## Notes

- Product/banner images in the seed are local SVG placeholders — replace
  them from the admin panel with real Akshin product photos.
- The design uses a maroon / rose-pink palette with gold accents, a loading
  screen ("Akshin Fashion" + spinner) on storefront and admin, no blue tap
  highlight, and premium hover/tap feedback throughout.
