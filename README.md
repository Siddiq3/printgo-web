# printgo-web

The website for **PrintGo**: the landing page, the customer upload page and the shop owner panel.
It's a static site with no build step: plain HTML, CSS and ES modules. three.js, pdf.js, the QR library and the Cashfree SDK load from their CDNs.

| URL | File | What it is |
|---|---|---|
| `/` | `index.html` | Landing page with an animated three.js hero (pages fly from a phone into a printer), pricing and FAQ |
| `/s/<shop-slug>` | `shop.html` | Customer page: add files, choose pages, copies, colour, sides and paper, see the price, pay by UPI or at the counter, then track the order |
| `/admin` | `admin.html` | Shop panel: live orders with sound alerts, approve/reject/retry, overview, printers and PCs, shop settings and prices, plan and billing (Cashfree), printable QR standee |

## Configure

Edit `config.js` with the Worker address that `printgo-backend` prints after `npm run deploy`:

```js
window.PRINTGO_CONFIG = {
  apiUrl: 'https://printgo-api.<you>.workers.dev',
  wsUrl: 'wss://printgo-api.<you>.workers.dev/ws',
  agentDownloadUrl: 'https://github.com/Siddiq3/printgo-agent/releases/latest',
};
```

Set the backend's `WebAppUrl` parameter to the site's address, for example `https://printgo.in`. The backend uses it for shop links and the Cashfree return URL `/admin/billing`.

## Run locally (no backend needed)

```bash
node dev/mock-server.mjs
# http://localhost:4000            landing
# http://localhost:4000/s/demo-xerox  customer page
# http://localhost:4000/admin      owner panel, sign in with demo@printgo.in / password1
```

The mock server fakes the API in memory, accepts uploads and pretends to print approved orders after a few seconds.

## Deploy

**Cloudflare Pages (recommended, free):** Workers & Pages → Create → Pages → connect this repo. Leave the build command empty and set the output directory to `/`. `_redirects` already rewrites `/s/*` and `/admin/*`. Add your domain (e.g. `printgo.in`) under Custom domains.

**Vercel** also works: `vercel.json` has the same rewrites. Note that Vercel's free plan is for non-commercial use.

## Structure

```
index.html  shop.html  admin.html  config.js  vercel.json
assets/css/base.css      design tokens: paper, ink and CMY process colours; buttons, fields, pills
assets/css/landing.css   landing page
assets/css/app.css       customer page, owner panel, printable standee
assets/js/hero3d.js      three.js scene
assets/js/motion.js      intro splash, printer rail, pinned scroll journey (phone → QR → upload → UPI soundbox → approve → printer), setup path
assets/css/motion.css    styles for the above, all driven by scroll progress
assets/js/landing.js     pricing toggle, interactive order board
assets/js/shop.js        customer flow (pdf.js page counting, S3 upload with progress, UPI deep link + QR)
assets/js/admin.js       owner panel (WebSocket live updates with polling fallback)
assets/js/api.js         API client, uploads, live socket
assets/js/pricing.js     price preview (same maths as the backend)
dev/mock-server.mjs      local preview server
```

Design notes: the palette comes from printing itself (cool paper, ink, and cyan, magenta and yellow). Headlines use Bricolage Grotesque and body text uses Instrument Sans. Motion is on objects, not just text: a CMYK intro splash (once per session, skippable), the 3D hero, a drifting printer rail, a pinned scroll scene that plays one order from QR scan to printed pages, and a sheet that travels along the setup steps. With `prefers-reduced-motion` the scene shows its finished state and nothing pins.
