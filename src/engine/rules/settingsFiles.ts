/** Settings that are broken or dangerous: lost hooks, permissions too broad, keys in plain text. */
import { exists, type Json, join, list, readObject, readText } from "../files.ts";
import { claudeFolders, placeRule, settingsOf } from "./base.ts";

/** Unmistakable keys only: a word such as "token" also appears in harmless instructions. */
const KEY =
  /sk-ant-[\w-]{20,}|sk-[A-Za-z0-9]{32,}|gh[pousr]_[A-Za-z0-9]{30,}|glpat-[\w-]{18,}|AKIA[A-Z0-9]{16}|xox[bpa]-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
/** Permissions that let everything through. */
const BROAD = /^(Bash|Bash\(:?\*\)|Bash\((?:sudo|sh|bash|zsh|python3?|node|eval|rm|curl)(?:[ :]\*)\))$/;

/** Script of a hook that no longer exists: the hook fails each time, often silently. */
function lostScripts(settings: Json, cwd: string, home: string): string[] {
  const commands = Object.values(settings.hooks ?? {})
    .flatMap((groups) => (Array.isArray(groups) ? groups : []))
    .flatMap((group) => (Array.isArray(group?.hooks) ? group.hooks : []))
    .map((hook) => String(hook?.command ?? ""));
  return commands.flatMap((command) =>
    [...command.matchAll(/(?:^|[\s"'])((?:~|\$HOME|"?\$CLAUDE_PROJECT_DIR"?|)\/[^\s"';|&$]+\.(?:sh|py|js|mjs|cjs|ts))/g)]
      .map((m) =>
        m[1]!
          .replaceAll('"', "")
          .replace(/^(~|\$HOME)/, home)
          .replace("$CLAUDE_PROJECT_DIR", cwd),
      )
      .filter((script) => !exists(script)),
  );
}

placeRule("broken_hooks", (now) => {
  const { config, paths } = now;
  const { t } = now.l;
  const files = claudeFolders(now).flatMap(settingsOf);
  const lost = [...new Set(files.flatMap((f) => lostScripts(readObject(f), config.cwd, paths.home)))];
  if (!lost.length) return null;
  return {
    level: "tip",
    kind: "setting",
    category: "hook",
    action: t("Réparer ou retirer ces hooks", "Repair or remove these hooks"),
    title: t("Des hooks appellent un script qui n'existe plus", "Some hooks call a script that no longer exists"),
    target: lost.join("\n"),
    evidence: lost.map((p) => paths.short(p)).join(", "),
    advice: t(
      "Le contrôle que tu crois actif ne se fait pas. Remets le script, ou retire le hook de tes réglages.",
      "The check you believe active does not happen. Put the script back, or remove the hook from your settings.",
    ),
    solution: { label: t("À taper dans Claude Code", "To type in Claude Code"), code: "/hooks", path: null, mode: null },
  };
});

placeRule("broad_permissions", (now) => {
  const { paths } = now;
  const { t } = now.l;
  const files = claudeFolders(now).flatMap(settingsOf);
  const found = files.flatMap((path) => {
    const allow = readObject(path).permissions?.allow;
    const broad = Array.isArray(allow) ? allow.filter((r) => typeof r === "string" && BROAD.test(r)) : [];
    return broad.length ? [`${paths.short(path)} : ${broad.join(", ")}`] : [];
  });
  if (!found.length) return null;
  return {
    level: "high",
    kind: "setting",
    category: "safety",
    action: t("Remplacer ces autorisations trop larges", "Replace these permissions that are too broad"),
    title: t("Claude peut lancer n'importe quelle commande sans demander", "Claude can run any command without asking"),
    target: found.join("\n"),
    evidence: found.join(" ; "),
    advice: t(
      "Autorise des commandes précises, comme Bash(npm test). Pour moins de questions, le mode auto est plus sûr : Claude Code y juge chaque action.",
      "Allow precise commands, such as Bash(npm test). For fewer questions, the auto mode is safer: Claude Code judges each action there.",
    ),
    solution: { label: t("À taper dans Claude Code", "To type in Claude Code"), code: "/permissions", path: null, mode: null },
  };
});

placeRule("written_secrets", (now) => {
  const { config, paths } = now;
  const { t } = now.l;
  const files = [
    ...Object.keys(config.claudeMd),
    ...settingsOf(join(config.cwd, ".claude")),
    ...settingsOf(paths.claude),
    join(config.cwd, ".mcp.json"),
    ...claudeFolders(now).flatMap((f) => list(join(f, "skills")).map((s) => join(s.path, "SKILL.md"))),
  ];
  const found = [...new Set(files)].filter((path) => KEY.test(readText(path) ?? ""));
  if (!found.length) return null;
  return {
    level: "high",
    kind: "setting",
    category: "safety",
    action: t("Retirer la clé de ces fichiers et la changer", "Remove the key from these files and change it"),
    title: t("Une clé secrète est écrite en clair", "A secret key is written in plain text"),
    target: found.join("\n"),
    evidence: found.map((p) => paths.short(p)).join(", "),
    advice: t(
      "Claude la lit et l'envoie avec la conversation, et elle peut partir dans Git. Remplace-la par une variable d'environnement, puis crée une nouvelle clé : l'ancienne est à considérer comme connue.",
      "Claude reads it and sends it with the conversation, and it may end up in Git. Replace it with an environment variable, then create a new key: consider the old one known.",
    ),
  };
});
