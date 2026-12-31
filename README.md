# RoLox

RoLox is an early-stage multiplayer 3D playground. The repository was initially empty; this commit adds the first runnable foundation.

## Requirements

- Node.js 20+
- npm 10+

## Run locally

Install dependencies from the repository root:

```bash
npm install
```

Start the WebSocket server in one terminal:

```bash
npm run dev:server
```

Start the Vite client in another terminal:

```bash
npm run dev
```

Open the local URL printed by Vite. The client expects the realtime server at `ws://localhost:2567`. Set `VITE_SERVER_URL` to override it.

## Current scope

- Three.js scene with a third-person follow camera.
- Basic keyboard and touch movement controls.
- WebSocket connection and server-broadcast player snapshots.
- Server-owned player positions with input validation, bounds and a simple message-rate limit.

## Not implemented yet

Accounts, authentication, persistent profiles, chat, world creation/saving, matchmaking, moderation, economy, inventory, creator tools, production deployment, TLS, abuse protection and automated tests are not part of this initial slice.

The current movement protocol is a prototype, not a production-grade authoritative physics simulation. It accepts requested coordinates and clamps them on the server; proper input simulation, reconciliation, interpolation and anti-cheat validation remain future work.

See [the initial repository audit](docs/PROJECT_AUDIT.md) for the starting-state assessment and proposed roadmap.
