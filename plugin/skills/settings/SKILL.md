---

name: settings
description: Change the language, the daily budget or the privacy of the coach
disable-model-invocation: true
argument-hint: "lang fr|en, budget USD, content on|off"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" settings *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" settings --session ${CLAUDE_SESSION_ID}`

User's request: "$ARGUMENTS".

- `lang fr` or `lang en`: language of the page and of the answers.
- `budget 10`: warning at 80% then 100% of this daily spending, in dollars at API prices; `budget 0` turns it off.
- `content on` or `content off`: show the full texts of the conversations in the web page. They may hold secrets.

If the request matches one of them, run `node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" settings NAME VALUE --session ${CLAUDE_SESSION_ID}` and confirm in one sentence. Otherwise show the current settings and how to change them. Answer in the language given on the last line of the latest result.
