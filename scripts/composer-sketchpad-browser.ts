// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-timers -- Standalone launchd socket helper without an Effect runtime.
// Socket-activated on macOS. Only the standalone drawing page and its hashed
// dependencies are served. One desktop socket owns each ephemeral tab.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodePath from "node:path";
import { WebSocket, WebSocketServer } from "ws";

const root = process.argv[2]!;
const host = "127.0.0.1:43127";
const mime = new Map([
  [".js", "text/javascript"],
  [".css", "text/css"],
  [".json", "application/json"],
  [".woff2", "font/woff2"],
  [".woff", "font/woff"],
  [".svg", "image/svg+xml"],
  [".html", "text/html; charset=utf-8"],
]);
const server = NodeHttp.createServer((req, res) => {
  const file = req.url ?? "";
  const type = mime.get(NodePath.extname(file));
  if (
    req.method !== "GET" ||
    req.headers.host !== host ||
    !type ||
    !(file === "/sketchpad.html" || /^\/assets\/[\w.-]+\.(?:js|css|json|woff2?|svg)$/.test(file))
  ) {
    res.writeHead(404).end();
    return;
  }
  const stream = NodeFS.createReadStream(NodePath.join(root, file));
  stream.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(404).end()));
  stream.on("open", () => {
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control":
        file === "/sketchpad.html" ? "no-store" : "private, max-age=31536000, immutable",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; connect-src 'self' ws://" +
        host +
        "; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    stream.pipe(res);
  });
});
const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });
type Pair = { owner: WebSocket; tab?: WebSocket };
const pairs = new Map<string, Pair>();
server.on("upgrade", (req, socket, head) => {
  const [, role, id] = /^\/(owner|tab)\/([a-f0-9-]{36})$/.exec(req.url ?? "") ?? [];
  const existing = id ? pairs.get(id) : undefined;
  const origin = req.headers.origin;
  // Electron's main window can omit its synthetic Origin on loopback.
  const allowed =
    role === "owner"
      ? !existing && (!origin || origin === "t3code://app" || origin === "t3code-dev://app")
      : existing && !existing.tab && origin === "http://" + host;
  if (!id || !allowed || req.headers.host !== host) {
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(req, socket, head, (client) => {
    client.on("error", () => client.terminate());
    const pair = existing ?? { owner: client };
    if (existing) existing.tab = client;
    else pairs.set(id, pair);
    client.on("message", (data, binary) => {
      const peer = client === pair.owner ? pair.tab : pair.owner;
      if (!binary && peer?.readyState === WebSocket.OPEN) peer.send(data, { binary: false });
    });
    client.on("close", () => {
      if (client === pair.owner) {
        pairs.delete(id);
        pair.tab?.close();
      } else {
        delete pair.tab;
        if (pair.owner.readyState === WebSocket.OPEN) pair.owner.send("left");
      }
    });
  });
});
// launchd retains the listening socket. Idle helpers need no resident process.
const idle = setInterval(() => {
  if (!pairs.size) {
    clearInterval(idle);
    server.close();
  }
}, 60000);
if (process.argv[3] === "--local") server.listen(43127, "127.0.0.1");
else server.listen({ fd: 3 });
