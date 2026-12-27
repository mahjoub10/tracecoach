---

name: limits
description: Where your 5-hour and weekly limits went
disable-model-invocation: true
argument-hint: "session | day | week | month"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" limits *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" limits --session ${CLAUDE_SESSION_ID}`

Write in plain words for a beginner, in the language given on the last line above. Use only the figures above. Prices are at API rates, not a subscription bill.

User's request: "$ARGUMENTS". The figures above cover the week. For another period, run `node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" limits PERIOD --session ${CLAUDE_SESSION_ID}` with PERIOD being session (5 hours), day, week or month.

Answer in under 15 lines:

1. what is left of each limit, and when it resets;
2. the two main causes, with their share, each explained in one sentence;
3. the conversation that used the most, and why if the figures say it;
4. **one** change of habit that would save the most.

The share of the price is an estimate of what fills the limit: Anthropic does not publish the exact calculation. Say so in a few words.
