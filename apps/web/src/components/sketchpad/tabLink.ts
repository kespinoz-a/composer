// Browser tabs share an origin in the web client. A desktop window and the
// user's default browser instead meet over an ephemeral, Mac-local socket.
export const localOrigin = "http://127.0.0.1:43127";

export function tabLink(
  id: string,
  role: "owner" | "tab",
  receive: (data: string) => void,
  ready: () => void,
  lost: () => void,
) {
  if (!window.desktopBridge && location.origin !== localOrigin) {
    const channel = new BroadcastChannel("composer:sketchpad:" + id);
    channel.onmessage = ({ data }) => {
      if (typeof data === "string") receive(data);
    };
    queueMicrotask(ready);
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- BroadcastChannel is already same-origin and has no targetOrigin parameter.
    return { send: (data: string) => channel.postMessage(data), close: () => channel.close() };
  }
  const socket = new WebSocket(localOrigin.replace("http:", "ws:") + "/" + role + "/" + id);
  socket.addEventListener("message", ({ data }) => {
    if (typeof data === "string") receive(data);
  });
  socket.onopen = ready;
  socket.onclose = lost;
  return {
    send: (data: string) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data);
    },
    close: () => {
      socket.onclose = null;
      socket.close();
    },
  };
}
