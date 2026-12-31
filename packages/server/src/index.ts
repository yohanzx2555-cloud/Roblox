import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";

type Player = { id: string; x: number; z: number; socket: WebSocket; lastMove: number };
type ClientMessage = { type: "move"; x: number; z: number };

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2"
};

export function clampPosition(value: number): number {
  return Math.max(-23, Math.min(23, value));
}

export function isMoveMessage(value: unknown): value is ClientMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return message.type === "move" && typeof message.x === "number" &&
    Number.isFinite(message.x) && typeof message.z === "number" && Number.isFinite(message.z);
}

async function serveFile(root: string, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  let pathname: string;
  try { pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname); }
  catch { res.writeHead(400).end("Bad request"); return; }
  const candidate = resolve(root, "." + pathname);
  if (candidate !== root && !candidate.startsWith(root + sep)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  let file = candidate;
  try {
    const info = await stat(file);
    if (info.isDirectory()) file = resolve(file, "index.html");
    await stat(file);
  } catch {
    file = resolve(root, "index.html");
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME[extname(file)] ?? "application/octet-stream",
      "Content-Length": body.length,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin"
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" }).end("RoLox client build not found");
  }
}

export function createRoLoxServer(staticDir = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../client/dist")) {
  const root = resolve(staticDir);
  const players = new Map<string, Player>();
  const httpServer = createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    if (pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: true, players: players.size }));
      return;
    }
    void serveFile(root, req, res);
  });
  const wss = new WebSocketServer({ server: httpServer, maxPayload: 1024 });

  function broadcast() {
    const snapshot = [...players.values()].map(({ id, x, z }) => ({ id, x, z }));
    for (const player of players.values()) {
      if (player.socket.readyState === WebSocket.OPEN) {
        player.socket.send(JSON.stringify({ type: "state", selfId: player.id, players: snapshot }));
      }
    }
  }

  wss.on("connection", socket => {
    const id = randomUUID();
    const player: Player = { id, x: 0, z: 0, socket, lastMove: 0 };
    players.set(id, player);
    broadcast();
    socket.on("message", raw => {
      if (Buffer.byteLength(raw.toString()) > 1024) return;
      let parsed: unknown;
      try { parsed = JSON.parse(raw.toString()); } catch { return; }
      if (!isMoveMessage(parsed)) return;
      const now = Date.now();
      if (now - player.lastMove < 40) return;
      player.lastMove = now;
      player.x = clampPosition(parsed.x);
      player.z = clampPosition(parsed.z);
      broadcast();
    });
    socket.on("close", () => { players.delete(id); broadcast(); });
  });

  return { httpServer, wss };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 2567);
  const { httpServer } = createRoLoxServer();
  httpServer.listen(port, "0.0.0.0", () => console.log(`RoLox listening on :${port}`));
}
