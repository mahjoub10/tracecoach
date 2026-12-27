/** Live events of the server. Unlike EventSource, sends the key in a header: it never appears in an address. */
import { keyHeader } from "./access";

const RETRY_MS = 3000;
type OnEvent = (name: string, data: unknown) => void;

/** Reads events one after the other, whatever the way they were cut on the network. */
export async function readEvents(body: ReadableStream<Uint8Array>, onEvent: OnEvent): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    let from = Math.max(0, text.length - 1); // a long event comes in many pieces: do not search it again each time
    text += decoder.decode(value, { stream: true });
    let start = 0;
    for (let end = text.indexOf("\n\n", from); end >= 0; end = text.indexOf("\n\n", from)) {
      const [, name, data] = /^event: (.*)\ndata: (.*)$/.exec(text.slice(start, end)) ?? [];
      if (name) onEvent(name, JSON.parse(data!));
      start = from = end + 2;
    }
    text = text.slice(start);
  }
}

/** Starts again after a cut, until the returned function is called. A refusal of the server is final. */
export function follow(url: string, onEvent: OnEvent, onLost: () => void): () => void {
  const stopped = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const connect = async () => {
    const answer = await fetch(url, { headers: keyHeader(), signal: stopped.signal }).catch(() => null);
    if (answer?.ok && answer.body) await readEvents(answer.body, onEvent).catch(() => undefined);
    if (stopped.signal.aborted) return;
    onLost();
    if (!answer || answer.ok || answer.status >= 500) timer = setTimeout(connect, RETRY_MS);
  };
  void connect();
  return () => {
    stopped.abort();
    clearTimeout(timer);
  };
}
