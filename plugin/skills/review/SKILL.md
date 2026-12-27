---

name: review
description: Your level, your limits and one piece of advice
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" review *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" review --session ${CLAUDE_SESSION_ID}`

Write in plain words for a beginner, in the language given on the last line above. Use only the figures above. Prices are at API rates, not a subscription bill.

Answer in under 12 lines:

1. the level, and what is missing to go further;
2. the subscription limits, with the time they reset;
3. **only one** piece of advice, the first one: why it matters for this person, and the exact thing to do now;
4. the current challenge, or suggest `/coach:challenge` if there is none.

If a fix can be installed, mention `/coach:fix`. Do not run any other tool.
