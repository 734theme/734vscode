#!/usr/bin/env node
// Captures real vscode, themed with this checkout, on the sample project.
// Runs a separate vscode instance (own user-data and extensions dirs) so a
// running vscode and its settings are never touched; screenshots it over the
// DevTools protocol once scene/extension.js reports the scene is ready.
// capture.mjs <dark|light> <out.png>
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [variant, out] = process.argv.slice(2);
if (!["dark", "light"].includes(variant) || !out) {
  console.error("usage: capture.mjs <dark|light> <out.png>");
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const CODE = process.env.VSCODE ?? "/Applications/Visual Studio Code.app/Contents/MacOS/Code";
const PORT = 9310 + (variant === "dark" ? 1 : 2);
const W = +(process.env.SHOT_W ?? 1200), H = +(process.env.SHOT_H ?? 780);

// the project dir is named 734 so the window and explorer read 734
const tmp = mkdtempSync(join(tmpdir(), "734code-"));
const work = join(tmp, "734"), data = join(tmp, "data"), done = join(tmp, ".done");
cpSync(join(here, "sample"), work, { recursive: true });
// commit the base palette, then put the edited one back, so the gutter shows changes
renameSync(join(work, "src/palette.ts"), join(tmp, "palette.ts.work"));
renameSync(join(work, "palette.base.ts"), join(work, "src/palette.ts"));
const git = (...a) => execFileSync("git", ["-c", "user.name=734", "-c", "user.email=734@localhost", ...a], { cwd: work });
git("init", "-q");
git("add", "-A");
git("commit", "-qm", "base");
renameSync(join(tmp, "palette.ts.work"), join(work, "src/palette.ts"));

// install the theme and the scene helper as ordinary extensions, so the window
// isn't labeled "[Extension Development Host]"
const ext = join(tmp, "ext");
mkdirSync(ext);
for (const f of ["package.json", "themes", "images", "LICENSE", "README.md"]) {
  if (existsSync(join(root, f))) cpSync(join(root, f), join(ext, "paulo-camacho.theme-734", f), { recursive: true });
}
cpSync(join(here, "scene"), join(ext, "local.734-scene"), { recursive: true });

mkdirSync(join(data, "User"), { recursive: true });
writeFileSync(join(data, "User/settings.json"), JSON.stringify({
  "workbench.colorTheme": variant === "dark" ? "734" : "734light",
  "editor.fontFamily": "'Iosevka Nerd Font Mono', monospace",
  "editor.fontSize": 16,
  "editor.lineHeight": 22,
  "editor.fontLigatures": false,
  "editor.minimap.enabled": false,
  "editor.bracketPairColorization.enabled": true,
  "editor.guides.bracketPairs": "active",
  "editor.inlayHints.enabled": "off",
  "editor.cursorBlinking": "solid",
  "editor.stickyScroll.enabled": false,
  "workbench.startupEditor": "none",
  "workbench.tips.enabled": false,
  "workbench.layoutControl.enabled": false,
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "window.commandCenter": true,
  "window.restoreWindows": "none",
  "chat.disableAIFeatures": true,
  "chat.commandCenter.enabled": false,
  "telemetry.telemetryLevel": "off",
  "update.mode": "none",
  "extensions.ignoreRecommendations": true,
  "security.workspace.trust.enabled": false,
  "git.openRepositoryInParentFolders": "never",
  "explorer.decorations.badges": true,
  "git.blame.statusBarItem.enabled": false,
  "workbench.iconTheme": "vs-minimal", // no capital "TS" badges
}));

const env = { ...process.env, SHOT_DONE: done };
const app = spawn(CODE, [
  `--user-data-dir=${data}`, `--extensions-dir=${ext}`, `--remote-debugging-port=${PORT}`,
  "--disable-workspace-trust", "--skip-welcome", "--skip-release-notes", "--new-window", work,
], { stdio: "ignore", env });
const exited = new Promise((r) => app.once("exit", r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let target;
  for (let i = 0; i < 150 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      target = list.find((t) => t.type === "page" && t.url.includes("workbench"));
    } catch {}
  }
  if (!target) throw new Error("vscode never exposed its window (is another copy holding the port?)");

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r) => {
    pending.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  // vscode has no setting for its ui font or letter case: restyle the window for
  // the shot only, before the scene lays out its hover. codicons keep their own icon font.
  await send("Runtime.evaluate", { expression: `{
    const s = document.createElement("style");
    s.textContent = \`
      .monaco-workbench, .monaco-workbench *:not(.codicon):not([class*="codicon-"]) {
        font-family: "Iosevka Nerd Font Mono", monospace !important;
      }
      .monaco-workbench, .monaco-workbench * { text-transform: lowercase !important; }\`;
    document.head.append(s);
  }` });
  for (let i = 0; i < 300 && !existsSync(done); i++) await sleep(200);
  if (!existsSync(done)) throw new Error("scene never became ready (no diagnostics from the ts server?)");
  await sleep(500);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(out, Buffer.from(shot.result.data, "base64"));
  ws.close();
} finally {
  app.kill();
  await exited;
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
