# TraceCoach

What it is: `README.md`. How the code is laid out, and where to change what: `CONTRIBUTING.md`.

## Commands

- `npm start` and `npm run dev`: server, then web page reloaded at each change
- `npm run check`: style, types, build and tests
- `npm run test:browser`: the page in a real Google Chrome
- `npm run screenshots`: the pictures of the READMEs
- `npm run extension`: the VS Code and Cursor extension

## Rules

- Run the tests before saying that something is done.
- Never read nor show `.env` files and secrets.
- Ask before deleting, installing or publishing.
- Every text shown exists in French and in English: `t("texte français", "English text")`.
- `plugin/dist` is kept in git: run `npm run bundle` after a change in `src/` or `web/`.
- Tests and pictures use made-up conversations, never real ones.
