# Security

To report a vulnerability, use _Report a vulnerability_ in the Security tab of the repository, not a public issue.

## What this tool does

- The server only listens on `127.0.0.1`. It refuses other host names, and actions coming from another site.
- It only answers to who holds its key, kept in `~/.tracecoach/key` and readable by you alone: the other users of the computer cannot use it. The address opened in your browser holds a ticket good for one use, never the key. The browser then keeps the key. Delete the file and restart to change it.
- Programs started by your own account can read this file, as they can already read your conversations. Do not expose the server on a network.
- From the page, Claude can act on your files, within the mode you choose. _Ask me_, the default mode, shows you each action to allow. In _Read only_, the tools that write files or run commands and the MCP servers are not loaded at all; your own hooks still run. Started by `/coach:open`, the server stops 30 minutes after the page is closed.
- It reads the transcripts of Claude Code and never changes them. It sends nothing itself. Claude Code, which it starts for your requests, the limits of the account and the list of plugins, talks to Anthropic.
- Recognisable secrets are masked in commands and excerpts, **without any guarantee**. When full texts are turned on in the settings, they are shown as they are.
- The plugin gives Claude figures and short excerpts of your messages and commands when you run one of its commands. Its automatic reminders only read files, and send nothing.
- The configuration of Claude Code only changes when you click _Accept_, or agree in `/coach:fix`. An existing file is only completed, or replaced after showing you its new content; the former text is kept in the journal to undo it.

## What it writes

In `~/.tracecoach`: key of the server, settings, journal of the accepted improvements, percentages of your limits over time, current challenge, memory suggestions waiting for your answer, identifiers of the questions asked again, status line script and server log. The reminders keep their state in the plugin's data folder.
