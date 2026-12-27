---

name: replay
description: Replay your last message step by step and explain it
disable-model-invocation: true
argument-hint: "message number, 1 = the last one"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" replay *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" replay --session ${CLAUDE_SESSION_ID}`

Write in plain words for a beginner, in the language given on the last line above. Use only the figures above. Prices are at API rates, not a subscription bill.

User's request: "$ARGUMENTS". For an older message, run `node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" replay N --session ${CLAUDE_SESSION_ID}` (2 = the one before the last). Otherwise use the steps above.

Tell what happened:

1. the request, in one sentence;
2. the steps, grouped by purpose (search, change, check), with the role of each tool and its price. Give the likely reason for each choice, and say "probably" when you are inferring it;
3. the most expensive step, and why;
4. one Claude Code notion that this example shows well (loop, context, cache, sub-agent, permission…);
5. how to word the request to make it shorter next time, only if there is a real gain.
