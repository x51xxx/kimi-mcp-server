# Agent Instructions

This repo packages an MCP server that fronts Moonshot AI's Kimi Code CLI. If you are an LLM agent making changes here:

- Keep architecture parity with `@trishchuk/codex-mcp-tool`. When in doubt, mirror that project's pattern.
- All Kimi CLI arg construction lives in `src/utils/kimiCommandBuilder.ts`. Do not scatter flag logic into individual tools.
- Print mode (`--print` or `--quiet`) is non-negotiable: this is a non-interactive bridge.
- Working directory must be passed via `spawn` `cwd` (Kimi has no `--cd`).
- Model and thinking overrides are injected via `--config '<json>'` because Kimi's models are defined in `~/.kimi/config.toml`, not by CLI flag.
- Sessions: use the workspace-isolated internal `sessionId` for caller continuity; track Kimi's native session ID for `-r <id>` resume.

## Build / lint

```sh
npm install
npm run build
npm run lint
```

## Manual smoke

```sh
node dist/index.js  # listens on stdio; send MCP requests over stdin/stdout
```
