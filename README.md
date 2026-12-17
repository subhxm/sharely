# Sharely

Sharely is a no-account, browser-to-browser sharing workspace. It combines one-to-one chat and file transfer with small multiplayer game rooms, using Cloudflare only for room discovery and WebRTC signalling.

## Free-Tier Stack

Sharely is currently configured to deploy without paid Cloudflare add-ons:

- Cloudflare Worker for API routes and static asset serving.
- Worker static assets for the React app.
- Durable Object `SIGNAL_ROOM` for WebSocket signalling.
- KV namespace `ROOM_INDEX` for ephemeral room-code lookup.
- Browser WebRTC direct P2P for file bytes.
- Browser WebRTC direct P2P for room chat messages.
- Browser WebRTC full-mesh connections for game-room chat, game actions, and recipient-targeted file transfers (up to eight players).
- Ten turn-based games with deterministic rules and a room-creator-hosted game state.
- Motion for restrained, reduced-motion-aware transitions; Lucide icons and the existing Tailwind/CSS system for UI.
- Local smart drafts for transfer handoff notes.
- Browser IndexedDB for local-only transfer history.

Not used in this free deployment:

- R2
- Analytics Engine
- Cloudflare Realtime TURN
- Turnstile
- Workers AI
- D1

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173`, create a room in one tab, and join the displayed `/r/{roomCode}` link from another tab or browser.

## Room Workspace Baseline

Once a peer joins a sharing room, the conversation is the primary workspace. Either participant can exchange text, emoji stickers, and lightweight emoji reactions, and attach files directly from the composer. Files can be selected while the room is waiting for its peer and are sent when the secure channel opens; transfer progress appears alongside the conversation.

The `/games` lobby supports public and private rooms for Ludo, Snakes & Ladders, Chess, Tic-Tac-Toe, Connect Four, Checkers, Dots and Boxes, Word Chain, Secret-word Guessing, and Category Word Round. Game rooms support up to eight participants where the selected game allows it, room-wide text/sticker chat, and file transfers to selected peers. Game moves are validated by the room creator and synchronized peer-to-peer.

The interface supports light and dark themes, follows the operating-system preference on first visit, and remembers an explicit choice in local storage. Chat and game state are session-only. The Worker handles signalling and ephemeral room metadata, not message or file content.

This is a friendly-room P2P baseline, not a competitive or anti-cheat platform: game state is hosted by a participant and can be manipulated by that participant. Full mesh uses up to 28 WebRTC links for eight players. STUN is configured, but TURN is not, so restrictive mobile or corporate networks may fail to connect. Voice/video calls, persistent group chat, GIF search, accounts, and offline delivery are not included yet.

## Scripts

- `npm run dev` starts the Vite UI preview. It does not emulate Worker API routes; use a Worker runtime for room creation, game-room discovery, and signalling.
- `npm run build` type-checks and builds the app.
- `npm test` runs unit tests.
- `npm run test:e2e` runs the Playwright smoke tests.
- `npm run deploy` builds and deploys with Wrangler.

## Cloudflare Bindings

The free MVP expects only these bindings in `wrangler.jsonc`:

- `SIGNAL_ROOM`: Durable Object for WebSocket signalling.
- `ROOM_INDEX`: KV namespace for ephemeral room-code lookup.
- `ASSETS`: Worker static assets binding for the React app.

Create the KV namespace once:

```bash
npx wrangler kv namespace create ROOM_INDEX
```

Copy the returned `id` into the `ROOM_INDEX` binding in `wrangler.jsonc`.

Durable Object migrations are already declared in `wrangler.jsonc`.

## GitHub Actions Deployment

The repository includes [`.github/workflows/cloudflare-worker.yml`](.github/workflows/cloudflare-worker.yml), which:

- Runs on pushes to `main` or `master`, pull requests, and manual workflow dispatch.
- Installs with `npm ci`, builds, and runs unit tests.
- Runs a Wrangler dry-run preview and writes a clean summary to the GitHub Actions run page.
- Deploys to Cloudflare on non-PR runs.
- Uploads preview and deployment logs as workflow artifacts.

### Required GitHub Secrets

Add these in GitHub under `Settings -> Secrets and variables -> Actions -> New repository secret`:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

The API token needs permission to deploy Workers and access the KV namespace used by the Worker.

### Deployment Steps

1. Create the KV namespace if it does not already exist:

   ```bash
   npx wrangler kv namespace create ROOM_INDEX
   ```

2. Copy the returned KV namespace id into `wrangler.jsonc`:

   ```json
   "binding": "ROOM_INDEX",
   "id": "your-kv-namespace-id"
   ```

3. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as GitHub repository secrets.

4. Push to `main` or `master`, or run `Cloudflare Worker Deploy` manually from GitHub Actions.

5. Open the workflow run summary. The preview job shows build size and dry-run logs; the deploy job shows the deployment URL and final Wrangler log tail.

## Free-Tier Limitations

- No server relay fallback: peers must connect directly over WebRTC/STUN.
- Strict corporate NATs or locked-down networks may fail without TURN.
- No server-side analytics; use local browser logs and Cloudflare's built-in Worker logs.
- No bot challenge on room creation.
- Smart drafts are local metadata-based helpers, not cloud AI generation.

That tradeoff keeps the MVP deployable without enabling paid Cloudflare services.

## Privacy Notes

- Direct file bytes move over WebRTC DataChannel, not through the Worker.
- Chat messages move over the same encrypted WebRTC DataChannel, not through the Worker.
- The Worker only handles room creation, room lookup, and WebSocket signalling.
- Transfer history stays in browser IndexedDB.
- File names and file content are never stored by Sharely servers.
