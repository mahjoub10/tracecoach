---

name: challenge
description: Choose a challenge and follow your progress
disable-model-invocation: true
argument-hint: "context | model | project | plan | reliable"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" challenge *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" challenge --session ${CLAUDE_SESSION_ID}`

Write in plain words for a beginner, in the language given on the last line above. Use only the figures above. Prices are at API rates, not a subscription bill.

User's request: "$ARGUMENTS".

- If it names a challenge, run `node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" challenge NAME --session ${CLAUDE_SESSION_ID}` and say how to win it.
- Otherwise show the progress. If there is no challenge, or if it is won, suggest the two most useful ones and ask which to choose. Choosing a challenge replaces the current one.

Only conversations started after the choice, with at least two messages, count.
