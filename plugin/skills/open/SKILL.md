---

name: open
description: Open the web page, with the live graph of this conversation
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" open *) Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" close *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" open --session ${CLAUDE_SESSION_ID}`

Answer in two sentences at most, in the language given on the last line above: give the address shown above, and say that the page follows this conversation live and can also send requests to Claude. If the server did not start, read the log named above and explain the problem simply.

The server stops by itself 30 minutes after the page is closed. If the user asks to stop it now: `node "${CLAUDE_PLUGIN_ROOT}/dist/coach.mjs" close --session ${CLAUDE_SESSION_ID}`.
