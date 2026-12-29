import { createRoot } from "react-dom/client";
import "@fontsource-variable/bricolage-grotesque";
import "../index.css";
import { JournalApp } from "./app";
import { createApi } from "./lib/api";
import { openDevice } from "./lib/device";
import { Session } from "./lib/session";

const API_BASE: string = import.meta.env.VITE_JOURNAL_API ?? "https://api.bhawargujral.com";

async function start() {
  // The setup code sits after the #, so it never reaches the web host. Take it
  // out of the address bar and history before anything else.
  const setupCode = location.hash.match(/^#setup=([\w-]+)$/)?.[1] ?? null;
  history.replaceState(null, "", location.pathname);

  const session = new Session(createApi(API_BASE), await openDevice());
  createRoot(document.getElementById("root")!).render(<JournalApp session={session} />);
  await session.start(setupCode);
}

// Another site could show this page in a frame and trick you into typing there.
if (window.top === window.self) void start();
