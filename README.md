# Veloce: 3D shoe store with a working shop

A sneaker brand site in two parts that share one codebase:

- **The 3D store** (`/`): a scroll-driven WebGL experience. The page opens on the whole outlet:
  families and single shoppers walk in, browse the shelves, sit down to try a pair on while a
  member of staff kneels to help, pay at the till and leave with a bag. One second after the
  page opens the camera cranes in on the hero shoe, which spins, shows its sole and hops, then
  pulls back to the whole outlet; the same move repeats about every half minute. On
  scroll a shoe drops from the sky and turns through five zoom stations and a finish picker,
  and the page continues with the collection, the outlet, buyer reviews and the footer.
- **The shop** (everything else): catalogue with search, product pages with a live 3D viewer,
  reviews and a size guide, saved shoes, bag with promo codes, checkout with card payments or
  cash on delivery, order tracking, store, privacy and terms pages, and an **admin panel** at
  `/admin`.

Stack: React 19, Vite, three.js (`@react-three/fiber`, `drei`), Express, SQLite through
libSQL: a file on your own machine, a hosted Turso database on Vercel.

## Run locally

Needs Node 22.9 or newer (developed on Node 24).

```bash
npm install
copy .env.example .env     # macOS / Linux: cp .env.example .env
npm run dev                # site on http://localhost:5173, API on :8787
```

Admin panel: http://localhost:5173/admin. In development the sign-in comes from `.env`
(`ADMIN_EMAIL` / `ADMIN_PASSWORD`).

Production is a single process that serves both the built site and the API:

```bash
npm run build
npm start                  # http://localhost:8787
```

## Going live on Vercel

The website pages are served by Vercel, and `api/index.js` runs the store's server as a Vercel
Function (`vercel.json` sends every `/api` request to it). Vercel does not keep files between
requests, so the store uses two Vercel add-ons for its data:

1. **Database.** In the Vercel project open **Storage**, choose **Create Database**, pick
   **Turso**, accept the free plan, and connect it to the project (Production and Preview).
   That adds `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. The tables and the six shoes are
   created on the first visit.
2. **Photos.** In **Storage** create a **Blob** store with **public** access and connect it to
   the project. That adds `BLOB_READ_WRITE_TOKEN`, used for photos uploaded in the admin.
3. **Settings.** Under **Settings > Environment Variables** add at least `ADMIN_PASSWORD`
   (and `ADMIN_EMAIL`, `CURRENCY` and the payment keys below as needed).
4. **Deploy again.** Changed settings only apply to new deployments: push to GitHub, or use
   **Redeploy** on the latest deployment.

Until a database is connected, the shop shows a message saying so instead of products.
Vercel's free Hobby plan is for personal, non-commercial use; a shop selling to the public
needs the Pro plan.

## Settings (the `.env` file, or the host's environment variables)

| Variable                | What it does                                                              |
| ----------------------- | ------------------------------------------------------------------------- |
| `ADMIN_EMAIL`           | Admin sign-in email. Default `admin@veloce.test`.                          |
| `ADMIN_PASSWORD`        | Admin password. Required: without it the admin panel stays locked.          |
| `SESSION_SECRET`        | Optional long random string that signs the admin cookie. Without it, one is derived from the password. |
| `SITE_URL`              | Optional public address, for example `https://yourstore.com`. Payment pages send shoppers back here; when it is not set, the address the shopper is using is taken. A `localhost` value is ignored on Vercel. |
| `TURSO_DATABASE_URL`    | Hosted database address. Set by Vercel when you connect Turso. Leave it out to use a local file. |
| `TURSO_AUTH_TOKEN`      | Key for the hosted database. Set by Vercel with the address.               |
| `BLOB_READ_WRITE_TOKEN` | Photo storage key. Set by Vercel when you connect a Blob store.             |
| `ALLOW_DEMO_PAYMENTS`   | `true` keeps the card test mode on a hosted site, for trying the checkout before payment keys exist. Leave it out once the shop is live. |
| `STRIPE_SECRET_KEY`     | Turns on real card payments (Stripe Checkout).                              |
| `STRIPE_WEBHOOK_SECRET` | Recommended. Webhook endpoint: `SITE_URL/api/webhooks/stripe`.              |
| `ENABLE_COD`            | `false` switches cash on delivery off.                                     |
| `CURRENCY`              | ISO code, for example `usd` or `pkr`.                                      |
| `NODE_ENV`              | Set to `production` on a server you run yourself.                         |
| `DATA_DIR`              | Folder for the database file and uploaded photos when not on Vercel. Default `data`. |
| `PORT`                  | Port the server listens on. Default `8787`. Not used on Vercel.            |

**Payments.** With no keys, card checkout runs in a clearly labelled *test mode* that never
moves money. It is on when the store runs on your own machine and off on a hosted site unless
`ALLOW_DEMO_PAYMENTS=true`. Add `STRIPE_SECRET_KEY` and it switches to real Stripe Checkout. Orders are confirmed two ways: when the shopper returns from the
payment page (the server asks Stripe directly), and by webhook if you configure it.

**Another gateway** (JazzCash, PayFast, Safepay, PayPal...): `server/payments.js` is built for
this. Add an object with the same three methods as `stripe` (`start`, `verify`, `webhook`),
register it in `providers`, and set `PAYMENT_PROVIDER` to its name. Nothing else changes.

**Other hosts.** Instead of Vercel, any Node server with a persistent disk works (Render,
Railway, Fly.io, a VPS): run `npm run build` then `npm start`, and point `DATA_DIR` at the disk.
Back up that folder; it is the whole store. Either way, the database upgrades itself when a
newer version of the code starts.

**Before taking real orders:** fill in the store address and hours in Admin > Settings, and
read the Privacy and Terms pages (`src/pages/Info.jsx`). They are plain starting text, not
legal advice, and should be checked against the law where you trade.

## What the admin panel does

- **Dashboard:** revenue, orders, what needs shipping, a 14 day chart, best sellers, low stock.
- **Orders:** search and filter, change status, mark cash orders paid, add tracking numbers,
  export everything as a CSV file. Cancelling or refunding puts stock back.
- **Products:** create, edit, hide, delete; prices and sale prices; photo upload; sizes and
  stock per size; pick which 3D finish the product page shows.
- **Reviews:** shoppers write them on product pages; nothing is shown until you approve it.
  A review is marked "verified buyer" when its email matches an order for that shoe.
- **Promo codes:** percent or fixed amount off, with an optional minimum bag value, number of
  uses and last day. The discount is worked out on the server and checked again at checkout.
- **Customers, Inbox (contact form + newsletter), Settings** (shipping rate, free shipping
  threshold, banner text, store address, hours, phone and map link).

Prices and stock are always checked on the server at checkout, never trusted from the browser.

## Project map

```
api/
  index.js        the store's server as a Vercel Function
vercel.json       sends /api requests to that function and every page address to the site
server/
  app.js          API: storefront, checkout, order confirmation, admin, uploads
  index.js        runs app.js as one ordinary server, also serving the built site
  db.js           database connection (Turso or a local file), schema, first-run product seed
  payments.js     payment providers (Stripe, test mode) and where to add another
src/
  content.js      editable copy, brand, finishes (names, swatches, model variants)
  App.jsx         routes; the 3D home and the shop pages
  pages/          Shop (+ Saved), Product, Cart, Checkout, Order (+ Track, TestPay),
                  Info (About, Help, Contact, Stores, Privacy, Terms), Admin
  shop/           api client, bag and saved shoes (localStorage), layout, 3D product viewer,
                  extras.jsx (ratings, reviews, size guide, promo code box)
  components/     the 3D store: Experience, CameraRig, StoreSet, Customers, Showcase, Post,
                  HomeMore (the home page sections after the 3D journey)
  people/         the people in the store: load.js (models and motion), plan.js (how a
                  routine is played), visits.js (who comes in and what they do)
  shoe/model.js   loads the real shoe model and builds every finish
  shoe/shape.js   reference points used to aim the camera at each shoe feature
  sequence.js     scroll choreography and hero loop timings
  styles.css      3D home; shop.css: shop and admin
public/
  models/         shoe.glb, people/ (13 people, their textures and one shared motion file)
  textures/       wood floor, plaster, oak and leather for the store
  products/       catalogue photos rendered from the 3D model
  fonts/          Anton for the in-scene sign
```

## 3D assets and their licences

- **Shoe:** "Materials Variants Shoe", (c) Shopify, CC BY 4.0, from the Khronos glTF sample
  assets. Three finishes are real material variants in the file; Ember, Lagoon and Sand are
  tints. Attribution is required if you ship it. To use your own shoe, replace
  `public/models/shoe.glb` and adjust `finishes` in `src/content.js`.
- **People:** thirteen avatars from the Microsoft Rocketbox Avatar Library (MIT licence,
  github.com/microsoft/Microsoft-Rocketbox): four women, four men, two girls, a boy and two
  members of staff, all fully dressed. They move with the library's own motion capture
  (walking, browsing, sitting down, kneeling, talking). The source files were converted to
  compact web models; each person is under half a megabyte with textures.
- **Store materials:** wood floor, plaster, oak and leather textures from Poly Haven (CC0).
- **Fonts:** Anton and Space Grotesk, SIL Open Font License.

Catalogue photos were rendered from the model at `/studio?finish=street&view=side`
(views: `side`, `angle`, `top`, `back`). New products can simply upload photos in the admin.

## Handy URL parameters (3D home)

`?o=0.48` opens at that point of the 3D journey, `?t=13` starts the scene clock there (the whole
outlet, after the opening close-up), `?q=high|medium|low` forces a quality tier.

The store runs on a 90 second clock: who walks in when, where they stop and when they reach
the till is written out in `src/people/visits.js`. The camera's close-up timing is `CINE` in
`src/sequence.js`.

## Preview

Screens from the running site are in `preview/`.
