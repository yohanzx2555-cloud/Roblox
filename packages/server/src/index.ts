import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";

type Player = { id: string; x: number; z: number; socket: WebSocket; lastMove: number };
type ClientMessage = { type: "move"; x: number; z: number };

const port = Number(process.env.PORT ?? 2567);
const wss = new WebSocketServer({ port });
const players = new Map<string, Player>();

function broadcast() {
  for (const player of players.values()) {
    const state = {
      type: "state",
      selfId: player.id,
      players: [...players.values()].map(({ id, x, z }) => ({ id, x, z }))
    };
    if (player.socket.readyState === WebSocket.OPEN) player.socket.send(JSON.stringify(state));
  }
}

wss.on("connection", socket => {
  const id = randomUUID();
  const player: Player = { id, x: 0, z: 0, socket, lastMove: 0 };
  players.set(id, player);
  broadcast();

  socket.on("message", raw => {
    if (raw.length > 1024) return;
    let message: ClientMessage;
    try { message = JSON.parse(raw.toString()) as ClientMessage; } catch { return; }
    if (message.type !== "move" || !Number.isFinite(message.x) || !Number.isFinite(message.z)) return;
    const now = Date.now();
    if (now - player.lastMove < 40) return;
    player.lastMove = now;
    // The server clamps and owns the accepted position; clients cannot set arbitrary state.
    player.x = Math.max(-23, Math.min(23, message.x));
    player.z = Math.max(-23, Math.min(23, message.z));
    broadcast();
  });

  socket.on("close", () => {
    players.delete(id);
    broadcast();
  });
});

wss.on("listening", () => console.log(`RoLox realtime server listening on :${port}`));
