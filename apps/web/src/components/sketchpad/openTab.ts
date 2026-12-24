import { randomUUID } from "~/lib/utils";
import { palettes, scene } from "./scene";
import { contents, exportSketch, readSketch, saveSketch, type Sketch } from "./sketch";
import { localOrigin, tabLink } from "./tabLink";
import { browserPads, activePads } from "./tabRegistry";

export function openTab(
  key: string,
  read: () => Sketch,
  theme: "dark" | "light",
  show: (open: boolean) => void,
  fail: () => void,
  error: string,
) {
  if (browserPads.has(key)) return;
  const id = randomUUID();
  const desktop = window.desktopBridge;
  const url = new URL("/sketchpad.html", desktop ? localOrigin : location.origin);
  url.hash = id;
  let current: Sketch | undefined;
  let drawerCamera: Sketch["camera"] | undefined;
  let ended = false;
  let attaching = false;
  let timer = window.setTimeout(() => end(false), 15000);
  const availability = () => link.send(activePads.has(key) && !attaching ? "active" : "away");
  function end(reveal: boolean) {
    if (ended) return;
    ended = true;
    window.clearTimeout(timer);
    window.removeEventListener("pagehide", reclaim);
    browserPads.delete(key);
    link.send("closed");
    link.close();
    if (!current) {
      fail();
      return;
    }
    if (reveal) show(true);
  }
  function reclaim() {
    end(false);
  }
  function receive(data: string) {
    if (ended) return;
    if (data === "ready") {
      window.clearTimeout(timer);
      if (!current) {
        current = read();
        drawerCamera = current.camera;
        show(false);
      }
      link.send(theme + ":" + JSON.stringify(current));
      availability();
    } else if (current && data === "return") {
      end(true);
      void desktop?.revealWindow();
    } else if (current && data === "left") {
      // Allow the same tab to reconnect after a browser reload.
      window.clearTimeout(timer);
      timer = window.setTimeout(() => end(true), 1400);
    } else if (current && data === "attach") {
      const attach = activePads.get(key);
      if (!attach || attaching) return;
      const { marks, diagram } = contents(current.past);
      attaching = true;
      availability();
      void attach(() => exportSketch(scene(diagram, marks), palettes[theme], error)).finally(() => {
        attaching = false;
        if (!ended) availability();
      });
    } else if (current && data.startsWith("{")) {
      const next = readSketch(data);
      if (!next) return;
      current = next;
      // Each viewport has its own size and zoom. Keep the drawing and undo
      // stack in sync without carrying a full-tab zoom into a short drawer.
      saveSketch("composer:sketchpad:v1:" + key, {
        ...current,
        camera: drawerCamera ?? current.camera,
      });
    }
  }
  const link = tabLink(
    id,
    "owner",
    receive,
    () => {
      if (desktop && !ended)
        void desktop.openExternal(url.href).then(
          (opened) => {
            if (!opened) end(false);
          },
          () => end(false),
        );
    },
    () => end(true),
  );
  browserPads.set(key, { reclaim, availability });
  window.addEventListener("pagehide", reclaim);
  if (!desktop) {
    const tab = window.open("", "_blank");
    if (!tab) {
      end(false);
      return;
    }
    tab.opener = null;
    tab.location.replace(url.href);
  }
  return () => {
    if (!current && !ended) end(false);
  };
}
