import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import WebSocket from "ws";
import { clampPosition, createRoLoxServer, isMoveMessage } from "./index.js";

function nextMessage(socket: WebSocket, timeoutMs = 5000): Promise<unknown[]> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    once(socket, "message"),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out waiting for WebSocket message")), timeoutMs);
    })
  ]).finally(() => clearTimeout(timer!));
}

test("movement validation rejects malformed and non-finite input", () => {
  assert.equal(isMoveMessage({ type: "move", x: 1, z: -2 }), true);
  assert.equal(isMoveMessage({ type: "move", x: Number.NaN, z: 0 }), false);
  assert.equal(isMoveMessage({ type: "move", x: 0, z: Number.POSITIVE_INFINITY }), false);
  assert.equal(isMoveMessage({ type: "chat", x: 0, z: 0 }), false);
  assert.equal(isMoveMessage(null), false);
});

test("positions are clamped to the world bounds", () => {
  assert.equal(clampPosition(-99), -23);
  assert.equal(clampPosition(99), 23);
  assert.equal(clampPosition(4.5), 4.5);
});

let server: ReturnType<typeof createRoLoxServer>;
let baseUrl = "";
let tempDir = "";
before(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "rolox-test-"));
  await mkdir(join(tempDir, "assets"));
  await writeFile(join(tempDir, "index.html"), "<!doctype html><title>RoLox test</title>");
  await writeFile(join(tempDir, "assets", "game.js"), "console.log('ok')");
  server = createRoLoxServer(tempDir);
  server.httpServer.listen(0, "127.0.0.1");
  await once(server.httpServer, "listening");
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  baseUrl = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  for (const client of server.wss.clients) client.terminate();
  await new Promise<void>(resolve => server.wss.close(() => resolve()));
  server.httpServer.closeAllConnections();
  await new Promise<void>(resolve => server.httpServer.close(() => resolve()));
  await rm(tempDir, { recursive: true, force: true });
});

test("HTTP serves the game, SPA fallback and health endpoint", { timeout: 10000 }, async () => {
  const home = await fetch(baseUrl);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /RoLox test/);
  const asset = await fetch(baseUrl + "/assets/game.js");
  assert.equal(asset.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.match(await asset.text(), /console.log/);
  const route = await fetch(baseUrl + "/world/demo");
  assert.equal(route.status, 200);
  assert.match(await route.text(), /RoLox test/);
  const health = await fetch(baseUrl + "/healthz");
  assert.deepEqual(await health.json(), { ok: true, players: 0 });
});

test("WebSocket assigns players, broadcasts movement and removes disconnected players", { timeout: 15000 }, async () => {
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== "string");
  const url = `ws://127.0.0.1:${address.port}`;
  const a = new WebSocket(url);
  const firstState = nextMessage(a);
  await once(a, "open");
  const initialA = JSON.parse(String((await firstState)[0]));
  assert.equal(initialA.type, "state");
  assert.equal(initialA.players.length, 1);

  const stateA = nextMessage(a);
  const b = new WebSocket(url);
  const stateB = nextMessage(b);
  await once(b, "open");
  const [[msgA], [msgB]] = await Promise.all([stateA, stateB]);
  const snapshotA = JSON.parse(String(msgA));
  const snapshotB = JSON.parse(String(msgB));
  assert.equal(snapshotB.players.length, 2);
  assert.equal(snapshotA.players.length, 2);
  const selfB = snapshotB.selfId;

  const movedA = nextMessage(a);
  const movedB = nextMessage(b);
  b.send(JSON.stringify({ type: "move", x: 100, z: -100 }));
  const [[moveMsgA], [moveMsgB]] = await Promise.all([movedA, movedB]);
  const movedSnapshot = JSON.parse(String(moveMsgA));
  const peer = movedSnapshot.players.find((p: { id: string }) => p.id === selfB);
  assert.deepEqual({ x: peer.x, z: peer.z }, { x: 23, z: -23 });
  assert.equal(JSON.parse(String(moveMsgB)).players.length, 2);

  const removed = nextMessage(a);
  const bClosed = once(b, "close");
  b.close();
  const [[removedMsg]] = await Promise.all([removed, bClosed]);
  assert.equal(JSON.parse(String(removedMsg)).players.length, 1);
  const aClosed = once(a, "close");
  a.close();
  await aClosed;
});
