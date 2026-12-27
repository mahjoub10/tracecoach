---

name: learn
description: Explain a Claude Code notion with an example from your conversation
disable-model-invocation: true
argument-hint: "context, cache, sub-agent, skill, hook…"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" settings *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" settings --session ${CLAUDE_SESSION_ID}`

Notion to explain: "$ARGUMENTS". If empty, suggest five: context, cache, sub-agent, skill, hook.

Write in plain words for a beginner, in the language given on the last line above, in under 25 lines:

1. the idea in one sentence, with a comparison from everyday life;
2. what really happens in Claude Code;
3. an example taken from this conversation; do not make one up if there is none;
4. what it changes for the cost, the speed or the safety;
5. a two-minute exercise to try right now.

If you are not sure of a detail (option, limit, price), check it in the official documentation: https://code.claude.com/docs. If you cannot, say so.
