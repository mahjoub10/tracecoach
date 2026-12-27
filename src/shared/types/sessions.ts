/** Conversations of this computer, folders and settings of the tool. */

export type Lang = "fr" | "en";

export interface Settings {
  lang: Lang;
  /** Daily budget at API prices, in USD; 0 = none. */
  budget: number;
  /** Also show prompts, answers and results in the page. */
  content: boolean;
}

export interface SessionInfo {
  key: string;
  project: string;
  title: string;
  cwd: string;
  /** Unix time, in seconds. */
  modified: number;
}

export interface SessionList {
  home: string;
  settings: Settings;
  sessions: SessionInfo[];
}

/** A folder of this computer where Claude can start. */
export interface FolderView {
  path: string;
  /** null where the user may not go higher. */
  parent: string | null;
  /** It holds a CLAUDE.md. */
  memory: boolean;
  folders: { name: string; path: string; project: boolean }[];
  /** Folders of the past conversations that still exist, the latest first. */
  recent: string[];
}

export interface SearchHit {
  key: string;
  title: string;
  cwd: string;
  modified: number;
  matches: { who: "you" | "claude" | "tool"; ts: string; text: string }[];
  /** Command that opens this conversation again in a terminal. */
  resume: string;
}

/** Everything a tool call received and gave back, read on demand. */
export interface CallText {
  name: string;
  input: { name: string; text: string }[];
  /** What Claude received; null while the call runs. */
  output: string | null;
  error: boolean;
  /** Pictures of the result, not shown. */
  images: number;
}
