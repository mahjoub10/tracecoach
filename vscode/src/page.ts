/** Texts exchanged with the program and the page. No editor function here, so that it can be tested alone. */
import { randomUUID } from "node:crypto";

/** Answer of `coach.mjs status`. */
export interface Status {
  text: string;
  details: string[];
  high: boolean;
}

export const pageUrl = (text: string): string | null => /http:\/\/127\.0\.0\.1:\d+\/\S*/.exec(text)?.[0] ?? null;

/** Address of a link clicked in the page; only web addresses are opened. */
export function webLink(message: unknown): string | null {
  const { type, url } = (message ?? {}) as { type?: unknown; url?: unknown };
  return type === "open" && typeof url === "string" && /^https?:\/\//.test(url) ? url : null;
}

/** Page of the tab: holds ours, and passes on the links it asks to open. */
export function frame(url: string): string {
  const { origin } = new URL(url);
  const nonce = randomUUID();
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">html, body { height: 100%; margin: 0; padding: 0; overflow: hidden } iframe { width: 100%; height: 100%; border: 0; display: block }</style>
</head>
<body>
<iframe title="TraceCoach" src="${url.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}" allow="clipboard-write"></iframe>
<script nonce="${nonce}">
const editor = acquireVsCodeApi();
addEventListener("message", (event) => {
  if (event.origin === ${JSON.stringify(origin)}) editor.postMessage(event.data);
});
</script>
</body>
</html>`;
}
