/** Reads large files made of lines, and remembers what was computed from them. */
import { closeSync, fstatSync, openSync, readSync, statSync } from "node:fs";

/** Bytes of a file from `from`, or its last bytes when negative. */
export function readBytes(path: string, from = 0, size = Infinity): Buffer {
  let handle: number;
  try {
    handle = openSync(path, "r");
  } catch {
    return Buffer.alloc(0);
  }
  try {
    const end = fstatSync(handle).size;
    const begin = from < 0 ? Math.max(0, end + from) : Math.min(from, end);
    const data = Buffer.alloc(Math.min(size, end - begin));
    return data.subarray(0, readSync(handle, data, 0, data.length, begin));
  } catch {
    return Buffer.alloc(0);
  } finally {
    closeSync(handle);
  }
}

/** Lines of a buffer, without turning the whole file into one huge string. */
export function* linesOf(data: Buffer): Generator<Buffer> {
  for (let from = 0; from < data.length; ) {
    const end = data.indexOf(10, from);
    const stop = end < 0 ? data.length : end;
    if (stop > from) yield data.subarray(from, stop);
    from = stop + 1;
  }
}

export const mtime = (path: string): number => statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** Keeps a value computed from a file until that file changes. */
export function memo<V>(compute: (path: string) => V, stamp = mtime): (path: string) => V {
  const known = new Map<string, { stamp: number; value: V }>();
  return (path) => {
    const now = stamp(path);
    const old = known.get(path);
    if (old?.stamp === now) return old.value;
    const value = compute(path);
    known.set(path, { stamp: now, value });
    return value;
  };
}
