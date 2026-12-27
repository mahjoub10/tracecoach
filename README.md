<div align="center">

<img src="plugin/.claude-plugin/icon.png" width="80" alt="">

# TraceCoach

**See what Claude Code really does, where your limits go, and how to use it better.**

[Install](#install) · [What you can do](#what-you-can-do) · [Commands](#commands) · [Privacy](#privacy) · [Version française](README.fr.md)

</div>

![A conversation as a graph: the agent, its model, its tools and its sub-agent, with the price of each and the output of a failed command](docs/live.png)

Claude Code works fast, and mostly out of sight. TraceCoach reads the traces it already keeps on your computer and shows them as a web page:

- **What happened?** Every command, file and sub-agent, live, with its input and output.
- **What did it use up?** The price of each step, and what filled your 5-hour and weekly limits.
- **How to do better?** Concrete advice drawn from your own conversations. You accept it or not, and you can undo it.

Free and open source, in English and French. Your traces are analyzed on your computer: [no TraceCoach account, no telemetry](#privacy).

> **Beta.** It is tested and used every day, but it is young: something may break or change. [Tell us](https://github.com/mahjoub10/tracecoach/issues) what goes wrong.
>
> Independent project, not affiliated with Anthropic.

## Install

You need [Claude Code](https://code.claude.com/docs) and [Node.js](https://nodejs.org) 22 or later, on macOS, Linux or Windows.

**1.** In Claude Code, type these three lines, one at a time:

```
/plugin marketplace add mahjoub10/tracecoach
/plugin install coach@tracecoach
/reload-plugins
```

**2.** Open the page:

```
/coach:open
```

**3.** The interface starts in French. To switch to English, once:

```
/coach:settings lang en
```

That is all: your past conversations are already there.

<details>
<summary><b>Without the plugin</b>, from any terminal</summary>

```
npx github:mahjoub10/tracecoach
```

You get the web page, without the `/coach:` commands.

</details>

<details>
<summary><b>In VS Code or Cursor</b></summary>

The extension shows the page in a tab and your limits in the status bar. It does not need Node. Download `tracecoach.vsix` from the [releases](https://github.com/mahjoub10/tracecoach/releases), then:

```
code --install-extension tracecoach.vsix
```

With Cursor, replace `code` with `cursor`. The `/coach:` commands come with the plugin only.

</details>

## What you can do

### Understand why a command failed

Click a step to see what the tool received and gave back. Search the graph, keep only the failures or the costly steps, or replay the whole conversation with a slider.

![The input and output of a failed test, in a window](docs/call.png)

### Know what is left, and what to do now

The home page shows your two limits, whether you will last until they reset, and the most useful thing to change.

![Home: 42% of the 5-hour limit left, and one piece of advice](docs/home.png)

### Find out where your limits go

A long conversation is read again at every step, and that is often what costs the most. See the share of each cause, conversation and model.

![Usage of the week, split by cause](docs/usage.png)

### Fix your configuration without risk

Each piece of advice says what was found, what it would save and exactly what will be written. _Accept_ installs it, _Undo_ removes it.

![Improve: a list of advice, each with an Accept button](docs/improve.png)

<details>
<summary><b>Everything on the page</b></summary>

| Page        | What you find there                                                                                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Home**    | What is left of your limits, at what pace, and the one thing to do now                                                 |
| **Live**    | The graph, what fills the context, the price of each message, the files touched, and advice on this conversation       |
| **History** | Searches what was said or run, gives the command to resume, and warns you before Claude Code deletes old conversations |
| **Usage**   | Your spending by cause, conversation and model, and what was running when a limit went up                              |
| **Improve** | A verdict on cost, context, speed, reliability, safety and memory, then a plan, and a before / after table             |
| **Toolbox** | Every tool, MCP server, skill, sub-agent, plugin, hook and memory file on this computer, with how often it is used     |
| **Learn**   | How Claude Code works, and your level against 12 good practices checked on your own conversations                      |

You can also talk to Claude from the _Live_ page: send a request, then allow or refuse each action. The _Auto_ switch lets it act without asking: Claude Code then blocks what it finds risky, with no guarantee. A conversation of the terminal is continued as a copy: the original does not change.

Press Cmd+K or Ctrl+K to go anywhere. Light and dark themes. Works on a narrow screen.

</details>

## Commands

Start with these three:

| Command         | What it does                                                          |
| --------------- | --------------------------------------------------------------------- |
| `/coach:open`   | Opens the web page, on your conversation                              |
| `/coach:review` | Your level, your limits and one piece of advice                       |
| `/coach:replay` | Tells your last message step by step: why, how much, how to do better |

Then, when you need them:

| Command              | What it does                                                              |
| -------------------- | ------------------------------------------------------------------------- |
| `/coach:limits`      | Where your 5-hour and weekly limits went                                  |
| `/coach:find redis`  | Finds a past conversation and gives the command to resume it              |
| `/coach:fix`         | Suggests fixes for your configuration, accepted one by one and reversible |
| `/coach:remember`    | Saves a lasting instruction to memory, for this project or for all        |
| `/coach:challenge`   | A habit to keep over three conversations, checked in your traces          |
| `/coach:learn cache` | Explains a notion with an example from your conversation                  |
| `/coach:settings`    | Language, daily budget, full texts                                        |

**Do they use my quota?** Yes, each command counts like a normal message. The web page itself is free, except _Analysis by Claude_, _Try_ and the requests you send from it.

The plugin also warns you when a conversation gets heavy (100k, 200k and 400k tokens) or when your daily budget is nearly spent. These reminders cost no token.

## Privacy

- **The analysis is local.** No TraceCoach account, no telemetry. The page is only served to you, on `127.0.0.1`.
- **Your conversations are read, never changed.** Your configuration only changes when you accept a fix.
- **Some features go through Claude Code, which talks to Anthropic.** The `/coach:` commands give it figures and short excerpts of your messages and commands. _Analysis by Claude_ also gives it the titles of your conversations and lets it read the project folder. _Try_ and the requests you send from the page start Claude too. TraceCoach also asks it for your limits, without calling a model.
- **Recognisable passwords and keys are hidden** in the texts shown. This is a help, not a guarantee. If you turn on full texts in the settings, nothing is hidden: secrets can appear as they are.

What is read and written, in detail: [SECURITY.md](SECURITY.md).

## Good to know

**Are the prices a bill?** Not with a subscription. They are the tokens read in the traces × the public API prices (`src/engine/pricing.ts`, read on 2026-12-25): the best available measure of what each thing uses up. A tool is free in itself: it is charged the model's answer that asked for it, shared between the tools of that answer.

**What are the limits of this tool?**

- The traces of Claude Code are an internal, undocumented format: an update can break the reading.
- The subscription and its limits come from an experimental feature of Claude Code.
- Anthropic does not publish how the limits are computed. The share of each cause is an estimate based on the price.
- Only the norm for the cost per day comes from Anthropic. The other thresholds and the level are markers chosen for this project.
- Only conversations of this computer are seen, not claude.ai nor your other machines.

**How do I update it?** Claude Code does not update third-party plugins by itself. Type `/plugin`, open _Marketplaces_, choose `tracecoach` and turn on auto-update.

**How do I remove it?** First undo the fixes you no longer want, on the _Improve_ page or with `/coach:fix`. Then type `/plugin uninstall coach@tracecoach` and delete the folder `~/.tracecoach`.

## Contributing

Ideas, bugs and corrections are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Never attach a real trace to an issue: it holds your conversations.

[MIT](LICENSE) license.
