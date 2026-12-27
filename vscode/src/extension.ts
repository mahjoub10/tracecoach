/** TraceCoach in VS Code and Cursor: starts our own server with the Node of the editor, and shows its page in a tab. */
import { execFile } from "node:child_process";
import { join } from "node:path";
import * as vscode from "vscode";
import { frame, pageUrl, type Status, webLink } from "./page";

const REFRESH_MS = 10 * 60_000;
let panel: vscode.WebviewPanel | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const coach = (...args: string[]) => runCoach(join(context.extensionPath, "dist", "program", "coach.mjs"), args);
  context.subscriptions.push(
    vscode.commands.registerCommand("tracecoach.open", () => open(context, coach)),
    vscode.commands.registerCommand("tracecoach.openInBrowser", () => openInBrowser(coach)),
    limitsInStatusBar(coach),
  );
}

type Coach = (...args: string[]) => Promise<string>;

function runCoach(program: string, args: string[]): Promise<string> {
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
  return new Promise((done, fail) => {
    execFile(process.execPath, [program, ...args], { env, timeout: 45_000, windowsHide: true }, (error, out) =>
      error ? fail(new Error(out.trim() || error.message)) : done(out),
    );
  });
}

/** Address of the page, from the server already running or a new one. In a remote window, the editor forwards the port. */
async function address(coach: Coach): Promise<vscode.Uri> {
  const url = pageUrl(await coach("open", "--no-browser"));
  if (!url) throw new Error("no address");
  return vscode.env.asExternalUri(vscode.Uri.parse(url));
}

const failed = (error: unknown) => vscode.window.showErrorMessage(`TraceCoach: ${error instanceof Error ? error.message : error}`);

async function openInBrowser(coach: Coach): Promise<void> {
  try {
    await vscode.env.openExternal(await address(coach));
  } catch (error) {
    failed(error);
  }
}

async function open(context: vscode.ExtensionContext, coach: Coach): Promise<void> {
  try {
    const url = (
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "TraceCoach" }, () => address(coach))
    ).toString();
    if (!panel) {
      panel = vscode.window.createWebviewPanel("tracecoach", "TraceCoach", vscode.ViewColumn.Active, {
        enableScripts: true,
        retainContextWhenHidden: true,
      });
      panel.iconPath = vscode.Uri.joinPath(context.extensionUri, "icon.png");
      panel.onDidDispose(() => {
        panel = undefined;
      });
      panel.webview.onDidReceiveMessage((message) => {
        const link = webLink(message);
        if (link) vscode.env.openExternal(vscode.Uri.parse(link, true));
      });
    }
    // Asked again: also repairs the tab when the server had stopped.
    panel.webview.html = frame(url);
    panel.reveal();
  } catch (error) {
    failed(error);
  }
}

/** Limits of the subscription, read from Claude Code while the window is used. No message is sent: this costs nothing. */
function limitsInStatusBar(coach: Coach): vscode.Disposable {
  const item = vscode.window.createStatusBarItem("tracecoach.limits", vscode.StatusBarAlignment.Right, 50);
  item.name = "TraceCoach";
  item.command = "tracecoach.open";
  let last = 0;

  async function refresh(): Promise<void> {
    if (!vscode.workspace.getConfiguration("tracecoach").get("statusBar", true)) return item.hide();
    item.show();
    if (last && (!vscode.window.state.focused || Date.now() - last < REFRESH_MS)) return;
    last = Date.now();
    try {
      const status = JSON.parse(await coach("status")) as Status;
      item.text = `$(pulse) ${status.text || "TraceCoach"}`;
      item.tooltip = ["TraceCoach", ...status.details].join("\n");
      item.backgroundColor = status.high ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    } catch {
      item.text = "$(pulse) TraceCoach"; // Claude Code missing or not signed in: the button still opens the page
    }
  }

  item.text = "$(pulse) TraceCoach";
  void refresh();
  const timer = setInterval(refresh, 60_000);
  return vscode.Disposable.from(
    item,
    { dispose: () => clearInterval(timer) },
    vscode.window.onDidChangeWindowState(refresh),
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration("tracecoach") && refresh()),
  );
}
