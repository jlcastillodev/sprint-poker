# ♠️ Sprint Poker

**Real-time planning poker for agile teams — no accounts, no database, no config.**

[![Live demo](https://img.shields.io/badge/demo-GitHub_Pages-2684FF)](https://jlcastillodev.github.io/sprint-poker/) [![CI](https://github.com/jlcastillodev/sprint-poker/actions/workflows/ci.yml/badge.svg)](https://github.com/jlcastillodev/sprint-poker/actions/workflows/ci.yml) ![Node](https://img.shields.io/badge/node-%E2%89%A522-339933?logo=node.js&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white) [![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

<!-- TODO: add a screen recording at docs/demo-mobile.gif and uncomment
<p align="center">
  <img src="docs/demo-mobile.gif" alt="Sprint Poker on mobile" width="320" />
</p>
-->

## Use it now

**👉 [jlcastillodev.github.io/sprint-poker](https://jlcastillodev.github.io/sprint-poker/)**

1. Enter your name, pick Fibonacci or T-Shirt sizes, and click **Create session**. You're the Scrum Master.
2. Click **Invite** to copy the room link and send it to your team.
3. Everyone votes, you reveal, and you export the results as CSV when you're done.

Nothing to install and no sign-up. The hosted version is **peer-to-peer**: the session lives in the Scrum Master's browser tab, so keep that tab open until you're done. If you reload it, the session and its history come back and everyone reconnects automatically.

## Features

- ⚡ **Real-time voting**: everyone sees status updates instantly
- 🃏 **Fibonacci deck** (1, 2, 3, 5, 8, 13, 21, ?, ☕) with a pure-CSS card flip
- 👕 **T-Shirt sizing** (XS, S, M, L, XL, XXL, ?, ☕) as an alternative to Fibonacci
- 🙈 **Hidden votes** until the Scrum Master reveals; values never reach other players early
- 🎉 **Consensus & divergence detection** with average, plus low/high vote highlighting
- 📱 **Mobile-first**: designed for a 390px screen, scales up to desktop
- 🌙 **Dark mode** that follows your OS, with a manual toggle
- 📳 **Haptic feedback** on vote (where supported)
- 📊 **CSV export** of every estimated story
- 🧠 **Zero persistence by design**: sessions live in memory and vanish when done

## Two ways to run it

| | Peer-to-peer (static) | Server |
|---|---|---|
| Hosting | Any static host: GitHub Pages, Netlify, S3… | Any Node.js ≥ 22 host, or Docker |
| Who holds the session | The Scrum Master's browser tab | The Node.js process |
| Transport | WebRTC data channels ([PeerJS](https://peerjs.com)) | WebSocket |
| Build | `npm run build:static` → `out/` | `npm run build && npm start` |
| Best for | Zero-cost public use | Strict corporate networks, many teams |

Both modes run the **same game engine** (`lib/room.ts`), so the rules and behavior are the same.

### Privacy in peer-to-peer mode

Votes and names travel directly between browsers over encrypted WebRTC (DTLS). Only connection setup ("signaling") goes through the free public PeerJS broker at `0.peerjs.com`, and no game data passes through it. To avoid any third party, run your own [PeerJS server](https://github.com/peers/peerjs-server) and build with:

```bash
NEXT_PUBLIC_PEERJS_HOST=peer.example.com NEXT_PUBLIC_PEERJS_PORT=443 NEXT_PUBLIC_PEERJS_PATH=/ npm run build:static
```

**Known limitation:** some strict corporate firewalls or VPNs block direct WebRTC connections. When that happens, participants see "Could not reach the host". Use server mode for those teams.

## Deploy your own on GitHub Pages

1. Fork this repo.
2. Go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push to `main`, or run the **Deploy to GitHub Pages** workflow by hand.

The workflow (`.github/workflows/deploy-pages.yml`) runs the tests, builds the static site with the right base path (`/<repo>`, or none for custom domains and `<user>.github.io` repos), and publishes it.

## Self-host the server version

```bash
git clone https://github.com/jlcastillodev/sprint-poker.git
cd sprint-poker && npm install
npm run build && npm start      # http://localhost:3000
```

Or with Docker (no compose file, no external services, no volumes):

```bash
docker build -t sprint-poker .
docker run -p 3000:3000 sprint-poker
```

Put it behind a reverse proxy that supports WebSocket upgrades on `/ws` (nginx, Caddy, Traefik…).

### Share a local session with ngrok

To run a quick session from your laptop without deploying, use [ngrok](https://ngrok.com):

```bash
npm run dev               # server mode on :3000
ngrok http 3000           # share the https://xxxx.ngrok.app URL
```

## Development

```bash
npm install
npm run dev          # server mode with hot reload: http://localhost:3000
npm run dev:p2p      # peer-to-peer mode with hot reload (no custom server)
npm test             # unit + integration tests (Vitest)
npm run typecheck
npm run build:static # static export to out/
```

### How it works

- `lib/room.ts`: `PokerRoom`, the whole game (joins, votes, reveal, rounds, permissions). It knows nothing about networking: it gets a `Connection` with `send`/`close` and validated messages.
- `lib/protocol.ts`: validates every untrusted client message before it reaches the room.
- **Server mode:** `server.ts` serves Next.js, `POST /api/session` (`lib/http-api.ts`) and a WebSocket endpoint on `/ws` (`lib/ws-server.ts`). Rooms are kept in a `Map` (`lib/session-store.ts`) and swept when idle.
- **Peer-to-peer mode:** the Scrum Master's tab runs a `PokerRoom` and accepts guests over PeerJS data channels (`lib/client/peer-transport.ts`). The room state is mirrored to `sessionStorage`, so a reload doesn't lose the session.
- `hooks/useRoom.ts` picks the transport at build time (`NEXT_PUBLIC_TRANSPORT`) and applies server messages with a pure reducer (`lib/client/reduce.ts`).

### Customization

Change `--color-primary` in `app/globals.css` to rebrand the whole app with one line.

## Contributing

Contributions are welcome!

1. Fork the repo and create a feature branch
2. `npm install && npm run dev`
3. Run `npm run typecheck`, `npm test` and `npm run build:static` before opening a PR (CI runs them too)
4. Keep the zero-dependency spirit: no databases, no state libraries, no config

Found a bug? [Open an issue](../../issues) with reproduction steps.

## License

[MIT](LICENSE)
