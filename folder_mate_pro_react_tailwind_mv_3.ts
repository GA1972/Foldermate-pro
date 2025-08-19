// =============================
// FolderMate Pro — React + Tailwind Upgrade (MV3)
// Production-ready scaffold with Vite + TypeScript, Tailwind (prefixed),
// Shadow DOM-mounted sidebar to avoid CSS collisions inside ChatGPT.
// =============================

/* =============================
   package.json
   ============================= */
{
  "name": "foldermate-pro",
  "version": "0.2.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --mode development",
    "build": "vite build",
    "zip": "npm run build && cd dist && zip -r ../foldermate-pro.zip . && cd .."
  },
  "devDependencies": {
    "@types/chrome": "^0.0.272",
    "@types/react": "^18.2.0",
    "@types/react-dom": "^18.2.0",
    "autoprefixer": "^10.4.19",
    "postcss": "^8.4.41",
    "tailwindcss": "^3.4.10",
    "typescript": "^5.5.4",
    "vite": "^5.4.2"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  }
}

/* =============================
   tsconfig.json
   ============================= */
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "jsx": "react-jsx",
    "skipLibCheck": true,
    "types": ["chrome"]
  },
  "include": ["src"]
}

/* =============================
   vite.config.ts
   ============================= */
import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        content: resolve(__dirname, "src/content/content.tsx"),
        background: resolve(__dirname, "src/background.ts"),
        popup: resolve(__dirname, "src/popup/index.html"),
        options: resolve(__dirname, "src/options/index.html"),
      },
      output: {
        entryFileNames: (chunk) => {
          if (chunk.name === "content") return "content.js";
          if (chunk.name === "background") return "background.js";
          return "assets/[name]-[hash].js";
        },
        assetFileNames: (assetInfo) => {
          if (assetInfo.name && assetInfo.name.endsWith(".css")) return "[name]";
          return "assets/[name]-[hash][extname]";
        }
      }
    }
  }
});

/* =============================
   tailwind.config.js
   ============================= */
module.exports = {
  content: [
    "./src/**/*.{html,ts,tsx}"
  ],
  theme: { extend: {} },
  plugins: [],
  prefix: "fm-"
};

/* =============================
   postcss.config.js
   ============================= */
module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {}
  }
};

/* =============================
   public/manifest.json
   ============================= */
{
  "manifest_version": 3,
  "name": "FolderMate Pro — Chat Organizer",
  "description": "Organize ChatGPT chats with folders, subfolders, multi-assign. Local-first, privacy-safe.",
  "version": "0.2.0",
  "icons": {
    "16": "icons/icon16.png",
    "32": "icons/icon32.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "permissions": ["storage", "contextMenus", "activeTab", "scripting"],
  "host_permissions": ["https://chat.openai.com/*", "https://chatgpt.com/*"],
  "background": { "service_worker": "background.js" },
  "action": { "default_popup": "popup.html", "default_title": "FolderMate Pro" },
  "options_page": "options.html",
  "content_scripts": [
    {
      "matches": ["https://chat.openai.com/*", "https://chatgpt.com/*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ]
}

/* =============================
   src/shared/types.ts
   ============================= */
export type ChatRef = {
  id: string;
  title: string;
  url: string;
  folderIds: string[];
};

export type Folder = {
  id: string;
  name: string;
  color: string;
  parentId: string | null;
};

export type AppState = {
  folders: Record<string, Folder>;
  chats: Record<string, ChatRef>;
};

export const DEFAULT_STATE: AppState = {
  folders: {
    root: { id: "root", name: "All", color: "#9ca3af", parentId: null }
  },
  chats: {}
};

/* =============================
   src/shared/storage.ts
   ============================= */
import type { AppState } from "./types";
import { DEFAULT_STATE } from "./types";

export async function getState(): Promise<AppState> {
  const { state } = await chrome.storage.local.get("state");
  if (!state) {
    await chrome.storage.local.set({ state: DEFAULT_STATE });
    return DEFAULT_STATE;
  }
  return state as AppState;
}

export async function setState(state: AppState): Promise<void> {
  await chrome.storage.local.set({ state });
}

export function listenState(cb: () => void) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.state) cb();
  });
}

/* =============================
   src/content/style.css
   ============================= */
@tailwind base;
@tailwind components;
@tailwind utilities;

/* Scope resets inside shadow root are isolated. Tailwind is prefixed with fm- */

/* =============================
   src/content/App.tsx
   ============================= */
import React, { useEffect, useMemo, useState } from "react";
import { getState, setState, listenState } from "../shared/storage";
import type { AppState, Folder } from "../shared/types";

function useAppState() {
  const [state, set] = useState<AppState | null>(null);
  useEffect(() => {
    getState().then(set);
    const cb = () => getState().then(set);
    chrome.storage.onChanged.addListener(cb);
    return () => chrome.storage.onChanged.removeListener(cb);
  }, []);
  return [state, set] as const;
}

function currentChat() {
  const id = location.pathname.split("/").filter(Boolean).pop();
  if (!id) return null;
  return { id, title: document.title || "Untitled", url: location.href };
}

function FolderNode({ f, state }: { f: Folder; state: AppState }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(f.name);

  async function assignHere() {
    const chat = currentChat();
    if (!chat) return;
    const copy = structuredClone(state);
    const existing = copy.chats[chat.id] || { id: chat.id, title: chat.title, url: chat.url, folderIds: [] };
    if (!existing.folderIds.includes(f.id)) existing.folderIds.push(f.id);
    copy.chats[chat.id] = existing;
    await setState(copy);
  }

  async function saveName() {
    if (!name.trim()) return;
    const copy = structuredClone(state);
    copy.folders[f.id].name = name.trim();
    await setState(copy);
    setEditing(false);
  }

  const children = useMemo(() => Object.values(state.folders).filter(x => x.parentId === f.id), [state, f.id]);

  return (
    <div className="fm-space-y-1">
      <div className="fm-flex fm-items-center fm-gap-2 fm-rounded-xl fm-px-2 fm-py-1 hover:fm-bg-white/10">
        <div className="fm-w-2 fm-h-2 fm-rounded-sm" style={{ background: f.color || "#9ca3af" }} />
        {editing ? (
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            onKeyDown={(e) => e.key === "Enter" && saveName()}
            className="fm-bg-transparent fm-outline-none fm-text-sm fm-flex-1"
            autoFocus
          />
        ) : (
          <button onDoubleClick={assignHere} onClick={() => setEditing(true)} className="fm-text-left fm-text-sm fm-flex-1">
            {f.name}
          </button>
        )}
        <button
          onClick={assignHere}
          className="fm-text-xs fm-bg-white/10 fm-rounded-lg fm-px-2 fm-py-1 hover:fm-bg-white/20"
          title="Add current chat here"
        >Add</button>
      </div>
      {children.length > 0 && (
        <div className="fm-ml-4 fm-space-y-1">
          {children.map((c) => (
            <FolderNode key={c.id} f={c} state={state} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [state] = useAppState();
  const [newName, setNewName] = useState("");

  if (!state) return null;
  const roots = Object.values(state.folders).filter((x) => x.parentId === null);

  async function addFolder() {
    const name = newName.trim();
    if (!name) return;
    const id = "f_" + Math.random().toString(36).slice(2, 8);
    const copy = structuredClone(state);
    copy.folders[id] = { id, name, color: randomColor(), parentId: "root" };
    await setState(copy);
    setNewName("");
  }

  return (
    <div className="fm-w-60 fm-h-[calc(100vh-88px)] fm-backdrop-blur fm-bg-zinc-900/95 fm-text-white fm-rounded-xl fm-border fm-border-white/10 fm-shadow-2xl fm-fixed fm-left-3 fm-top-20 fm-flex fm-flex-col">
      <div className="fm-flex fm-items-center fm-justify-between fm-px-3 fm-py-2">
        <div className="fm-font-semibold">Folders</div>
        <button onClick={addFolder} className="fm-w-7 fm-h-7 fm-rounded-lg fm-bg-white/10 hover:fm-bg-white/20">+</button>
      </div>
      <div className="fm-px-2 fm-space-y-2 fm-overflow-auto">
        {roots.map((r) => (
          <FolderNode key={r.id} f={r} state={state} />
        ))}
      </div>
      <div className="fm-mt-auto fm-p-2 fm-flex fm-gap-2">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New folder"
          className="fm-flex-1 fm-text-sm fm-bg-zinc-800 fm-border fm-border-white/10 fm-rounded-lg fm-px-2 fm-py-1 fm-outline-none" />
        <button onClick={addFolder} className="fm-text-sm fm-bg-white/10 fm-rounded-lg fm-px-3 fm-py-1 hover:fm-bg-white/20">Add</button>
      </div>
    </div>
  );
}

function randomColor() {
  const hues = [0, 30, 60, 120, 180, 210, 240, 270, 300, 330];
  const h = hues[Math.floor(Math.random() * hues.length)];
  return `hsl(${h} 60% 50%)`;
}

/* =============================
   src/content/content.tsx
   ============================= */
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import css from "./style.css?inline";

// Inject a Shadow DOM to isolate styles
const host = document.createElement("div");
host.id = "foldermate-pro-host";
Object.assign(host.style, { position: "fixed", zIndex: "2147483647" });

document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("foldermate-pro-host")) return;
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css as unknown as string;
  shadow.appendChild(style);
  const mount = document.createElement("div");
  shadow.appendChild(mount);
  createRoot(mount).render(<App />);
});

/* =============================
   src/background.ts
   ============================= */
import { getState, setState } from "./shared/storage";

chrome.runtime.onInstalled.addListener(async () => {
  await getState();
});

chrome.contextMenus.removeAll(() => {
  chrome.contextMenus.create({
    id: "addToFolder",
    title: "FolderMate Pro: Add chat to 'All'",
    contexts: ["page"],
    documentUrlPatterns: ["https://chat.openai.com/*", "https://chatgpt.com/*"],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "addToFolder" || !tab?.url) return;
  const id = new URL(tab.url).pathname.split("/").filter(Boolean).pop();
  if (!id) return;
  const state = await getState();
  state.chats[id] = state.chats[id] || { id, title: tab.title || "Untitled Chat", url: tab.url, folderIds: [] };
  if (!state.chats[id].folderIds.includes("root")) state.chats[id].folderIds.push("root");
  await setState(state);
});

/* =============================
   src/popup/index.html
   ============================= */
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>FolderMate Pro</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>

/* =============================
   src/popup/main.tsx
   ============================= */
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getState } from "../shared/storage";

function Popup() {
  const [folders, setFolders] = useState<{ id: string; name: string; color: string }[]>([]);
  useEffect(() => { getState().then(s => setFolders(Object.values(s.folders))); }, []);
  return (
    <div style={{ width: 320, background: "#0b0b0c", color: "#fff", fontFamily: "ui-sans-serif, system-ui" }}>
      <div style={{ padding: 12, fontWeight: 700, borderBottom: "1px solid #222" }}>FolderMate Pro</div>
      {folders.map(f => (
        <div key={f.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 12px", borderBottom: "1px solid #111" }}>
          <span style={{ width: 10, height: 10, background: f.color, borderRadius: 3 }} />
          <div style={{ flex: 1 }}>{f.name}</div>
        </div>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Popup />);

/* =============================
   src/options/index.html
   ============================= */
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>FolderMate Pro — Options</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>

/* =============================
   src/options/main.tsx
   ============================= */
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { getState, setState } from "../shared/storage";
import type { AppState, Folder } from "../shared/types";

function Row({ f, state, onChange }: { f: Folder; state: AppState; onChange: (s: AppState) => void }) {
  const [name, setName] = useState(f.name);
  const [color, setColor] = useState(f.color);
  const [parentId, setParentId] = useState<string | "">(f.parentId || "");

  async function save() {
    const copy = structuredClone(state);
    copy.folders[f.id].name = name.trim() || "Untitled";
    copy.folders[f.id].color = color;
    copy.folders[f.id].parentId = parentId || null;
    await setState(copy);
    onChange(copy);
  }

  async function remove() {
    const copy = structuredClone(state);
    delete copy.folders[f.id];
    await setState(copy);
    onChange(copy);
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto auto auto", gap: 8, margin: "8px 0" }}>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
      <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
        <option value="">(none)</option>
        {Object.values(state.folders).filter(x => x.id !== f.id).map(x => (
          <option key={x.id} value={x.id}>{x.name}</option>
        ))}
      </select>
      <button onClick={save}>Save</button>
      <button onClick={remove}>Delete</button>
    </div>
  );
}

function Options() {
  const [state, set] = useState<AppState | null>(null);
  const [newName, setNewName] = useState("");

  useEffect(() => { getState().then(set); }, []);

  if (!state) return null;

  async function addFolder() {
    const name = newName.trim();
    if (!name) return;
    const id = "f_" + Math.random().toString(36).slice(2, 8);
    const copy = structuredClone(state);
    copy.folders[id] = { id, name, color: "#6b7280", parentId: "root" };
    await setState(copy);
    set(copy);
    setNewName("");
  }

  function onChange(s: AppState) { set(s); }

  return (
    <div style={{ padding: 16, color: "#e5e7eb", background: "#0b0b0c", minHeight: "100vh", fontFamily: "ui-sans-serif, system-ui" }}>
      <h1 style={{ fontWeight: 800 }}>FolderMate Pro — Options</h1>
      <section style={{ marginTop: 16, background: "#0f1115", border: "1px solid #1f2937", borderRadius: 12, padding: 12 }}>
        <h3>Folders</h3>
        <div>
          {Object.values(state.folders).map((f) => (
            <Row key={f.id} f={f} state={state} onChange={onChange} />
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <input placeholder="New folder name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button onClick={addFolder}>Add</button>
        </div>
      </section>
      <section style={{ marginTop: 16, background: "#0f1115", border: "1px solid #1f2937", borderRadius: 12, padding: 12 }}>
        <h3>Export / Import</h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button onClick={async () => {
            const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url; a.download = "foldermate-export.json"; a.click();
            URL.revokeObjectURL(url);
          }}>Export JSON</button>
          <input type="file" accept="application/json" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const text = await file.text();
            const data = JSON.parse(text);
            await setState(data);
            set(data);
          }} />
        </div>
      </section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Options />);

/* =============================
   public/icons/
   ============================= */
// Add placeholder PNGs named icon16.png, icon32.png, icon48.png, icon128.png

/* =============================
   README — build and load (comment only)
   ============================= */
// 1) Place manifest.json and icons in /public. Ensure icons exist.
// 2) npm i
// 3) npm run build
// 4) In Chrome: chrome://extensions → Developer Mode → Load unpacked → select /dist
// 5) Open chat.openai.com. Sidebar appears. Double-click or press Add to assign current chat. Context menu adds to root.
