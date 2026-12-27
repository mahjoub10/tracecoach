/** Key of the server: received once in exchange for the ticket of the address, then kept in this browser. */
const NAME = "tracecoach-key";
let key = "";

function kept(): string {
  try {
    return localStorage.getItem(NAME) ?? "";
  } catch {
    return ""; // storage turned off: the key only lives as long as the page
  }
}

/** False when the server refuses this page. */
export async function enter(): Promise<boolean> {
  const url = new URL(location.href);
  const ticket = url.searchParams.get("ticket");
  url.searchParams.delete("ticket");
  if (ticket) history.replaceState(null, "", url);
  const answer = await fetch("/api/enter", { method: "POST", body: JSON.stringify({ ticket, key: kept() }) }).catch(() => null);
  if (answer?.status === 401) return false;
  key = (await answer?.json().catch(() => null))?.key ?? kept();
  try {
    localStorage.setItem(NAME, key);
  } catch {}
  return true;
}

export const keyHeader = (): Record<string, string> => ({ "X-TraceCoach-Key": key });
