import { appendFileSync, closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
// src/shared/locale.ts
function build(lang) {
	const french = lang === "fr";
	const tag = french ? "fr-FR" : "en-US";
	const number = (value, digits = 0) => value.toLocaleString(tag, {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
		useGrouping: false
	});
	return {
		lang,
		tag,
		number,
		t: (fr, en) => french ? fr : en,
		usd: (value) => french ? `${number(value, 2)} $` : `$${number(value, 2)}`,
		percent: (value) => `${Math.round(value * 100)}${french ? " %" : "%"}`,
		tokens: (value) => `${Math.round(value / 1e3)}${french ? " k" : "k"} tokens`
	};
}
var LOCALES = {
	fr: build("fr"),
	en: build("en")
};
var locale = (lang) => LOCALES[lang];
var isLang = (value) => value === "fr" || value === "en";
// src/engine/files.ts
/** Small file helpers: a missing or broken file is a normal situation, never a crash. */
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function readText(path) {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
}
function parseJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return;
	}
}
function readObject(path) {
	const data = parseJson(readText(path) ?? "");
	return isObject(data) ? data : {};
}
function isInside(path, folder) {
	const way = relative(folder, path);
	return way === "" || !way.startsWith("..") && !isAbsolute(way);
}
/** Where things live on this computer. */
var Paths = class {
	home;
	claude;
	/** Claude Code's own state: projects, user MCP servers. */
	state;
	projects;
	/** What this tool writes. */
	data;
	constructor(home = homedir(), config = process.env.CLAUDE_CONFIG_DIR) {
		this.home = resolve(home);
		this.claude = config ? resolve(config) : join(this.home, ".claude");
		this.state = config ? join(this.claude, ".claude.json") : join(this.home, ".claude.json");
		this.projects = join(this.claude, "projects");
		this.data = join(this.home, ".tracecoach");
	}
	/** "/Users/me/x" -> "~/x", with forward slashes on every system. */
	short(path) {
		return (path === this.home ? "~" : isInside(path, this.home) ? join("~", relative(this.home, path)) : path).replaceAll("\\", "/");
	}
	full(path) {
		return path === "~" ? this.home : path.startsWith("~/") ? join(this.home, path.slice(2)) : path;
	}
};
// src/engine/jsonl.ts
/** Reads large files made of lines, and remembers what was computed from them. */
/** Bytes of a file from `from`, or its last bytes when negative. */
function readBytes(path, from = 0, size = 1e400) {
	let handle;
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
function* linesOf(data) {
	for (let from = 0; from < data.length;) {
		const end = data.indexOf(10, from);
		const stop = end < 0 ? data.length : end;
		if (stop > from) yield data.subarray(from, stop);
		from = stop + 1;
	}
}
// src/engine/limits.ts
/**
* Remembers how the subscription limits rise over time, to say what made them rise.
* Claude Code only gives the current percentage: a measure is kept each time it changes.
*/
var file$1 = (paths) => join(paths.data, "limits.jsonl");
var same = (a, b) => a === null || b === null ? a === b : Math.abs(a - b) < 120;
function record(paths, now) {
	if (now.session === null && now.week === null) return;
	const last = parseJson([...linesOf(readBytes(file$1(paths), -400))].at(-1)?.toString() ?? "");
	if (last && last.session === now.session && last.week === now.week && same(last.sessionReset, now.sessionReset)) return;
	mkdirSync(paths.data, { recursive: true });
	appendFileSync(file$1(paths), `${JSON.stringify({
		ts: (/* @__PURE__ */ new Date()).toISOString(),
		...now
	})}\n`);
}
// src/engine/settings.ts
/** Settings of this tool, shared by the plugin and the web page. */
var file = (paths) => join(paths.data, "settings.json");
/** Keeps known and valid values only. */
function clean(data, base) {
	const { lang, budget, content } = data;
	return {
		lang: isLang(lang) ? lang : base.lang,
		budget: typeof budget === "number" && Number.isFinite(budget) && budget >= 0 ? budget : base.budget,
		content: typeof content === "boolean" ? content : base.content
	};
}
var readSettings = (paths) => clean(readObject(file(paths)), {
	lang: "fr",
	budget: 0,
	content: false
});
// src/engine/statusline.ts
/**
* Status line of Claude Code: model, size of the conversation, limits and when they reset.
* Bundled alone (dist/statusline.mjs), because Claude Code runs it very often.
*/
var COLORS = {
	green: 32,
	yellow: 33,
	red: 31,
	dim: 2
};
var paint = (color, text) => `\u001b[${COLORS[color]}m${text}\u001b[0m`;
var level = (percent) => percent >= 85 ? "red" : percent >= 60 ? "yellow" : "green";
/** "18:40" today, "lun. 18:40" another day. */
function moment(seconds, l, now) {
	if (typeof seconds !== "number") return "";
	const date = /* @__PURE__ */ new Date(seconds * 1e3);
	const today = date.toDateString() === new Date(now).toDateString();
	return ` → ${date.toLocaleString(l.tag, {
		...!today && { weekday: "short" },
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	})}`;
}
function statusLine(data, l, now = Date.now()) {
	const { t } = l;
	const parts = [data.model?.display_name ?? "Claude"];
	const read = (data.context_window ?? {}).total_input_tokens ?? 0;
	if (read) {
		const color = read > 15e4 ? "red" : read > 1e5 ? "yellow" : "green";
		const advice = color === "red" ? t(" /clear ou /compact", " /clear or /compact") : "";
		parts.push(paint(color, `${t("contexte", "context")} ${Math.round(read / 1e3)}k${advice}`));
	}
	for (const [name, row] of [["5 h", data.rate_limits?.five_hour], [t("semaine", "week"), data.rate_limits?.seven_day]]) {
		if (typeof row?.used_percentage !== "number") continue;
		parts.push(paint(level(row.used_percentage), `${name} ${l.percent(row.used_percentage / 100)}`) + paint("dim", moment(row.resets_at, l, now)));
	}
	if (typeof data.cost?.total_cost_usd === "number") parts.push(paint("dim", l.usd(data.cost.total_cost_usd)));
	return parts.join(paint("dim", " · "));
}
var whole = (value) => typeof value === "number" ? Math.round(value) : null;
function main() {
	const data = parseJson(readFileSync(0, "utf8"));
	if (!isObject(data)) return;
	const paths = new Paths();
	console.log(statusLine(data, locale(readSettings(paths).lang)));
	const { five_hour: session, seven_day: week } = data.rate_limits ?? {};
	try {
		record(paths, {
			session: whole(session?.used_percentage),
			sessionReset: whole(session?.resets_at),
			week: whole(week?.used_percentage),
			weekReset: whole(week?.resets_at)
		});
	} catch {}
}
// src/statusline.ts
main();
export {};
