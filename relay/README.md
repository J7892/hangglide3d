# XC Sky Race 3D — WebSocket Relay (Cloudflare Workers Free Tier)

Tiny Cloudflare Worker + Durable Objects WebSocket room relay for internet 2-player multiplayer across NATs, mobile networks, and firewalls.

## Deploy Steps (Free Cloudflare Account)

1. Install dependencies:
   ```bash
   cd relay
   npm install
   ```
2. Sign in to Cloudflare (opens your browser):
   ```bash
   npx wrangler login
   ```
3. Deploy the Worker:
   ```bash
   npm run deploy
   ```
4. Copy the printed `https://xc-sky-race-3d-relay.<your-subdomain>.workers.dev` URL into `RELAY_URL` at the top of `src/net.js`, then commit and push to GitHub Pages.
