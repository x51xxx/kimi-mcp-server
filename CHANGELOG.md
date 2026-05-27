# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **`bg-kimi` tool** — run Kimi as a detached background task. Subactions: `start`, `status`, `tail`, `stop`, `remove`, `list`. State persists to `~/.kimi-mcp/bg/<taskId>.{json,log}` so tasks survive MCP-server restarts. Detects dead PIDs and reconciles state on poll. Tail bounded to 5 MB read window.
- **`plan-kimi` tool** — wraps `kimi --plan` and returns a structured JSON plan (`summary`, `steps`, `filesToTouch`, `risks`, `openQuestions`, etc.) or markdown. Distinct from `ask-kimi`: different system prompt, structured output, read-only by contract.
- **`digest-kimi` tool** — ingest many files (or whole directories) and answer a focused question using Kimi's 262 K context. Walks directories with extension/exclude filters, truncates oversized files, caps total payload (default 8 MB). Long prompts auto-routed to stdin.
- **`delegate-kimi` tool** — delegate implementation to Kimi in an isolated `git worktree` (`--yolo`). Subactions: `start`, `status`, `collect`. `collect` returns full diff + diffstat + untracked list; optional `cleanup` removes worktree and branch. Index of delegations at `~/.kimi-mcp/delegations/index.json`.
- **`ask-kimi` schema** — exposed previously-internal `KimiCommandBuilder` options: `skillsDirs`, `agent` (`default` | `okabe`), `agentFile`, `maxStepsPerTurn`, `maxRalphIterations`, `plan`.
- **`bgTaskManager`** utility (`src/utils/bgTaskManager.ts`) — shared by `bg-kimi` and `delegate-kimi`. Detached spawn via `child_process.spawn({ detached: true, stdio: [pipe, fd, fd] })` with PID liveness checks.
- **`ask-kimi --dry-run`** — returns resolved Kimi argv as JSON without spawning the child. Added incidentally during plan-kimi testing (see Fixed below).

### Fixed

- **`plan-kimi` was not read-only** — combining `--plan` with `--quiet` (which implies `--print` and auto-approves tool calls) let Kimi go ahead and write code instead of just planning. Strengthened the prompt with explicit STRICT RULES forbidding `Edit`/`Write`/`NotebookEdit` and state-changing shell commands. Plan-only contract now enforced at the prompt level.
- **`digest-kimi` directory walking with `recursive: false`** — comparing `absPath !== resolve(workingDir)` made the function skip the explicit root directories (since the passed paths are rarely equal to the resolved working dir). Switched to depth-based check: root paths (depth 0) are always iterated; only deeper levels obey `recursive`.

### Internal

- New shared infra: `~/.kimi-mcp/` becomes the home for cross-tool persistent state (`bg/`, `delegations/`).
- Tool registry grew from 9 to 13 entries (`bg-kimi`, `plan-kimi`, `digest-kimi`, `delegate-kimi` added).
- Added `server.json` for [MCP Registry](https://registry.modelcontextprotocol.io) submission (schema 2025-12-11). Validated with `mcp-publisher validate`.

## [0.2.0] - 2026-05-26

Pre-existing baseline before the multi-tool expansion. Tools shipped: `ask-kimi`, `batch-kimi`, `review-changes`, `brainstorm`, `list-sessions`, `health`, `ping`, `Help`, `version`.
