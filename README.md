# RoLox

RoLox is an early-stage 3D multiplayer browser playground built with React, Three.js and a Node.js WebSocket server.

## Run locally

Requirements: Node.js 20+ and npm 10+.

```bash
npm install
npm run dev:server
```

In a second terminal run `npm run dev` and open the URL printed by Vite. The local client connects to `ws://localhost:2567`.

## Verification

Run the same checks used by continuous integration:

```bash
npm run typecheck
npm test
npm run build
```

The automated server tests cover message validation, world-bound clamping, HTTP delivery and SPA fallback, health checks, multiplayer connection, position broadcast and disconnect cleanup. GitHub Actions runs these checks for pushes and pull requests.

## Deploy to the web

The repository includes a Render Blueprint (`render.yaml`) for a single Node service. The service serves the built game and its WebSocket multiplayer endpoint from the same HTTPS origin, so mobile browsers use secure WebSockets automatically.

To deploy, open the repository in Render and create a Blueprint deployment from `https://github.com/yohanzx2555-cloud/Roblox`. Render will run the verification steps before building and starting the service. The free service may sleep when idle and can take time to wake up.

## Current gameplay scope

- 3D playground, third-person camera and touch/keyboard movement.
- Real-time player presence and position snapshots over WebSockets.
- Server-side validation, world bounds, message-size limit and basic rate limiting.

This is a playable prototype foundation, not a complete Roblox-scale platform. Accounts, persistence, chat, world editor/saving, moderation, matchmaking, inventory, creator tools, authoritative physics, interpolation, abuse protection and extensive browser/device testing remain future work.
