// Sets up the screenshot scene, like 734neovim's scene.lua: palette.ts open,
// the ts error reported, the cursor on a call to `contrast`, and its hover.
// Writes $SHOT_DONE when ready. Does nothing outside capture.mjs.
const vscode = require("vscode");
const fs = require("fs");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

exports.activate = async () => {
  const done = process.env.SHOT_DONE;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!done || !folder) return;

  const uri = vscode.Uri.joinPath(folder.uri, "src/palette.ts");
  const doc = await vscode.workspace.openTextDocument(uri);
  const editor = await vscode.window.showTextDocument(doc);
  await vscode.commands.executeCommand("revealInExplorer", uri);
  await vscode.window.showTextDocument(doc); // focus back on the editor

  for (let i = 0; i < 150 && vscode.languages.getDiagnostics(uri).length === 0; i++) await sleep(200);

  const line = doc.getText().split("\n").findIndex((l) => l.includes("contrast(hex, palette"));
  const pos = new vscode.Position(line, doc.lineAt(line).text.indexOf("contrast") + 1);
  editor.selection = new vscode.Selection(pos, pos);
  editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  await sleep(1500); // let git decorations and word highlights settle
  await vscode.commands.executeCommand("editor.action.showHover");
  await sleep(1500);
  fs.writeFileSync(done, "");
};
