/** Adds values to JSON settings and takes them back, without touching the rest. Pure functions, no file. */
import { isDeepStrictEqual } from "node:util";
import { isObject, type Json } from "./files.ts";

/** The former value cannot come back without losing what the user added to `key` since. */
export class Conflict extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`${key} has changed since`);
    this.key = key;
  }
}

const has = (list: unknown[], value: unknown) => list.some((x) => JSON.stringify(x) === JSON.stringify(value));

/** Adds `patch`: lists are completed, plain values replaced. */
export function merge(current: Json, patch: Json): Json {
  const result = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    const old = current[key];
    if (isObject(value)) result[key] = merge(isObject(old) ? old : {}, value);
    else if (Array.isArray(value))
      result[key] = [...(Array.isArray(old) ? old : []), ...value.filter((x) => !has(Array.isArray(old) ? old : [], x))];
    else result[key] = value;
  }
  return result;
}

/** Current values that `patch` is about to touch, and only those. */
export function pick(current: Json, patch: Json): Json {
  return Object.fromEntries(
    Object.entries(patch)
      .filter(([k]) => k in current)
      .map(([k, v]) => [k, isObject(v) && isObject(current[k]) ? pick(current[k], v) : current[k]]),
  );
}

const isEmpty = (value: unknown) => (Array.isArray(value) ? !value.length : isObject(value) && !Object.keys(value).length);

const isGroup = (value: unknown) => isObject(value) || Array.isArray(value);
const sameType = (a: unknown, b: unknown) => isObject(a) === isObject(b) && Array.isArray(a) === Array.isArray(b);

/** Removes what `patch` had added, without touching the changes made since. */
export function unmerge(current: Json, patch: Json, before: Json): Json {
  const result = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in current)) continue;
    const [now, old] = [current[key], before[key]];
    // A list or an object had replaced a value of another type: only an untouched one can be exchanged for it.
    if (key in before && isGroup(value) && !sameType(value, old)) {
      if (isDeepStrictEqual(now, merge({}, { [key]: value })[key])) result[key] = old;
      else if (!isDeepStrictEqual(unmerge({ now }, { now: value }, { now: Array.isArray(value) ? [] : {} }), { now }))
        throw new Conflict(key);
      continue;
    }
    if (isObject(value) && isObject(now)) result[key] = unmerge(now, value, isObject(old) ? old : {});
    else if (Array.isArray(value) && Array.isArray(now))
      result[key] = now.filter((x) => !has(value, x) || has(Array.isArray(old) ? old : [], x));
    else if (JSON.stringify(now) === JSON.stringify(value)) {
      if (key in before) result[key] = old;
      else delete result[key];
    }
    if (!(key in before) && isEmpty(result[key])) delete result[key];
  }
  return result;
}

/** Whether everything `patch` holds is already there. */
export function contains(current: unknown, patch: unknown): boolean {
  if (isObject(patch)) return isObject(current) && Object.entries(patch).every(([k, v]) => k in current && contains(current[k], v));
  if (Array.isArray(patch)) return Array.isArray(current) && patch.every((x) => has(current, x));
  return current === patch;
}
