# Contributing

You need Node 24 or later to work on the project (22 is enough to run it).

    npm ci
    npm start        # server and API on http://127.0.0.1:8777, from the sources
    npm run dev      # in a second terminal: web page reloaded at each change
    npm run format   # one style for everybody (Biome)
    npm run check    # style, types, build and tests, before proposing a change
    npm run test:browser   # the Live view in a real Google Chrome, on made-up conversations; after a change of the page
    npm run screenshots    # makes the pictures of the READMEs again, on made-up conversations (`tests/browser/demo.ts`)

The first time, add the `?ticket=…` printed by `npm start` to the address of `npm run dev`: the server only answers to pages that have its key.

Try the plugin without installing it with `claude --plugin-dir plugin`, and check it with `claude plugin validate .`.

`plugin/dist/` is kept in git, so that the plugin works without any installation: run `npm run bundle` before each commit that touches `src/` or `web/`.

`npm run extension` builds `vscode/tracecoach.vsix`, the VS Code and Cursor extension, which holds a copy of `plugin/dist`.

## Layout

    src/shared/        types (one file per theme) and languages, used by both sides
    src/engine/        reads the transcripts and the configuration; no dependency
      transcripts.ts     internal format of Claude Code -> events
      sessions.ts        finds the conversations: file, title, folder
      describe.ts        short texts, with secrets hidden
      stats.ts           events -> figures of a session
      pricing.ts         prices
      usage.ts, causes.ts, limits.ts   where the limits go, and why
      metrics.ts         norms and verdict
      rules/             advice, one module per theme
      report.ts, plan.ts puts measures and advice together, and says how to check them
      guide.ts, practices.ts   level of the user, and the good practices it counts
      improvements.ts    accept, check, undo; the only module that changes the configuration
      patch.ts, transaction.ts   its tools: merge settings, and put everything back after a failure
      compare.ts         a question asked again, before and after an improvement
      remember.ts        memory suggested by Claude, waiting for the user
      inventory/         names and descriptions of what is installed, never values
    src/server/        local web server, and `claude -p` started for the page
      services.ts        what the routes share, and the checks on what the page asks
      routes/            web API, one file per theme
    src/cli.ts         options and server
    src/commands/      texts given to Claude by the plugin, one file per theme
    src/statusline.ts  optional status line
    web/src/App.tsx, navigation.ts   which view and which conversation are shown
    web/src/logic/     no React, tested; graph.ts places the cards described in nodes.ts
    web/src/views/     one file per page; the pieces of a large page are in the folder of the same name
    web/src/components/   pieces used by several pages
    web/src/styles/    one file per theme, in the order of index.css
    vscode/            editor extension: starts the server and shows the page
    plugin/            what users install: commands, hook and built program

## Keeping the code easy to read

- A function does one thing, and its name says which. Beyond about 60 lines, look for a piece that deserves a name. Long lists of texts are the exception.
- A component shows one thing. State and effects that go together become a hook.
- A number that is a choice gets a name, next to the others at the top of the file.
- Comments say why, not what.
- Do not split further when the pieces would only pass values to each other.

## Where to change what

- **Claude Code changed its transcripts**: `transcripts.ts`.
- **A price changed**: `pricing.ts`, with the date in both READMEs.
- **New advice**: call `rule(id, check)` in the module of its theme in `rules/`, and add a test.
- **A norm**: `metrics.ts`.
- **A new command of the plugin**: a function in `src/commands/`, listed in its `index.ts`, and a skill in `plugin/skills/`.
- **A text**: write both languages side by side, `t("texte français", "English text")`.

The plugin has its own folder on purpose: next to a `package.json`, Claude Code would install every development dependency.

Never attach a real transcript to an issue or a test: it holds your conversations. Write a made-up example.

## Publishing a version

Change `version` in `package.json`, `vscode/package.json` and `plugin/.claude-plugin/plugin.json` (otherwise users do not get the update), run `npm install` and `npm run bundle`, complete `CHANGELOG.md`, then push a `vX.Y.Z` tag, or `vX.Y.Z-beta.N` for a beta. GitHub Actions runs the tests and creates the release.
