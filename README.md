# ♠ Sprint Poker

**Real-time planning poker for agile teams — no accounts, no database, no config.**

![Live demo](https://img.shields.io/badge/demo-coming_soon-8b5cf6) ![Node](https://img.shields.io/badge/node-%E2%89%A518-339933?logo=node.js&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)

<!-- GIF placeholder: replace with a screen recording of a session on mobile -->
<p align="center">
  <img src="docs/demo-mobile.gif" alt="Sprint Poker on mobile" width="320" />
</p>

## Quick start

```bash
git clone https://github.com/your-username/sprint-poker.git
cd sprint-poker && npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), create a session, and share the room link with your team. That's it — nothing else to install or configure.

## Share locally (without a server)

Want to run a session with your team without deploying? Use [ngrok](https://ngrok.com) 
to expose your local server:

```bash
# Install ngrok (once)
brew install ngrok        # macOS
# or: https://ngrok.com/download

# With the app running on :3000
ngrok http 3000
```

Share the generated `https://xxxx.ngrok.io` URL with your team. 
No deployment needed — perfect for a quick session from your laptop.

## Features

- ⚡ **Real-time voting** over WebSockets — everyone sees status updates instantly
- 🃏 **Fibonacci deck** (1, 2, 3, 5, 8, 13, 21, ?, ☕) with a pure-CSS card flip
- 🙈 **Hidden votes** until the Scrum Master reveals — values never leave the server early
- 🎉 **Consensus & divergence detection** with average, plus low/high vote highlighting
- 📱 **Mobile-first** — designed for a 390px screen, scales up to desktop
- 🌙 **Dark mode** via `prefers-color-scheme`
- 📳 **Haptic feedback** on vote (where supported)
- 📊 **CSV export** of every estimated story
- 🧠 **Zero persistence by design** — sessions live in memory and vanish when done

## How it works

A single Node.js process runs a custom server (`server.ts`) that serves the Next.js app and a `ws` WebSocket endpoint on `/ws`. Sessions are plain objects in a `Map` (`lib/session-store.ts`); all game logic is in `lib/ws-handler.ts` and fully typed end-to-end via shared message types in `lib/types.ts`.

## Self-host on your VPS (Docker)

Docker is optional — the app runs anywhere Node.js ≥ 18 does. But if you prefer a container:

```bash
docker build -t sprint-poker .
docker run -p 3000:3000 sprint-poker
```

No compose file, no external services, no volumes. One container, done.

## Customization

Change `--color-primary` in `app/globals.css` to rebrand the entire app to a different color in one line.

## Contributing

Contributions are welcome!

1. Fork the repo and create a feature branch
2. `npm install && npm run dev`
3. Run `npm run typecheck` and `npm run build` before opening a PR
4. Keep the zero-dependency spirit: no databases, no state libraries, no config

Found a bug? [Open an issue](../../issues) with reproduction steps.
