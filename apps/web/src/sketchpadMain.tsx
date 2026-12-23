import "./i18n/initializeI18n";
import { T } from "gt-react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "./index.css";
import SketchpadPanel from "./components/sketchpad/SketchpadPanel";
import { readSketch, type Sketch } from "./components/sketchpad/sketch";
import { localOrigin, tabLink } from "./components/sketchpad/tabLink";
import { SharedTooltipProvider } from "./components/ui/shared-tooltip";
import { I18nProvider } from "./i18n/I18nProvider";
import { startI18n, whenLocaleReady } from "./i18n/runtime";
import { refreshTheme, setTheme } from "./hooks/useTheme";

function start(container: HTMLElement) {
  const root = createRoot(container);
  const session = "composer:sketchpad:tab";
  const id = location.hash.slice(1) || sessionStorage.getItem(session) || "";
  history.replaceState(null, "", location.pathname);
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return;
  sessionStorage.setItem(session, id);
  let initial: Sketch | undefined;
  let active = false;
  let ended = false;
  let timer = window.setTimeout(disconnect, 15000);
  let pending: Sketch | undefined;
  let last: Sketch | undefined;
  function flush() {
    if (!pending || ended) return;
    window.clearTimeout(timer);
    link.send(JSON.stringify(pending));
    last = pending;
    pending = undefined;
  }
  function change(sketch: Sketch) {
    if (ended || last === sketch) return;
    if (!pending) timer = window.setTimeout(flush, 60);
    pending = sketch;
    // Coalesce only camera movements. A completed stroke or wire edit can
    // immediately be followed by a switch back to the drawer.
    if (sketch.past !== last?.past) flush();
  }
  function disconnect() {
    if (ended) return;
    ended = true;
    active = false;
    window.clearTimeout(timer);
    link.close();
    render();
  }
  function close() {
    if (!ended) {
      flush();
      link.send("return");
      disconnect();
    }
    sessionStorage.removeItem(session);
    window.close();
  }
  const link = tabLink(
    id,
    "tab",
    (data) => {
      if (ended) return;
      if (data === "closed") {
        disconnect();
        close();
        return;
      }
      if (data === "active" || data === "away") active = data === "active";
      if (!initial && (data.startsWith("dark:") || data.startsWith("light:"))) {
        window.clearTimeout(timer);
        initial = readSketch(data.slice(data.indexOf(":") + 1));
        if (location.origin === localOrigin) setTheme(data.startsWith("dark:") ? "dark" : "light");
      }
      render();
    },
    () => link.send("ready"),
    disconnect,
  );
  window.addEventListener(
    "pagehide",
    () => {
      if (ended) return;
      flush();
      link.send("left");
      link.close();
    },
    { once: true },
  );
  function render() {
    root.render(
      <I18nProvider>
        <SharedTooltipProvider>
          {ended ? (
            <p role="status" className="px-4 py-2 text-center text-xs text-muted-foreground">
              <T>Sketchpad is disconnected. Copy your drawing before closing this tab.</T>
            </p>
          ) : null}
          {initial ? (
            <SketchpadPanel
              threadKey={id}
              tab={{ initial, change }}
              onHide={close}
              onAttach={
                active
                  ? async () => {
                      flush();
                      link.send("attach");
                    }
                  : undefined
              }
              onOpenTerminal={undefined}
              request={null}
              onOpened={() => {}}
              height={0}
              composerHeight={0}
              onHeightChange={() => {}}
            />
          ) : !ended ? (
            <p role="status" className="m-auto text-sm text-muted-foreground">
              <T>Connecting…</T>
            </p>
          ) : null}
        </SharedTooltipProvider>
      </I18nProvider>,
    );
  }
  render();
}

const container = document.getElementById("t3-sketchpad");
if (container) {
  refreshTheme();
  startI18n();
  void whenLocaleReady().then(() => start(container));
}
