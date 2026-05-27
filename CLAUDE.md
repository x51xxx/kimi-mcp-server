# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MCP server (stdio-based) that bridges Claude/Cursor/any MCP client to **Moonshot AI's Kimi Code CLI**. TypeScript with ESM modules, compiles to Node.js. Spawns `kimi` as child processes in print mode and parses output (plain text or `--output-format=stream-json`).

Architecture is intentionally a near-clone of `@trishchuk/codex-mcp-tool` — the codex-mcp-tool patterns (CommandBuilder + Executor + SessionStorage + WorkingDirResolver + ErrorTypes + Logger) are mirrored here for parity, with adaptations for Kimi's flag surface.

## Commands

- `npm run build` — Compile TypeScript to `dist/`
- `npm run lint` — Type-check only (`tsc --noEmit`)
- `npm test` — Stub
- `npm run dev` — Build + run once
- `npm start` — Run compiled server

## Architecture

```
src/
├── index.ts                  # MCP server entry — stdio transport, tool dispatch, keepalive (25s)
├── constants.ts              # CLI flags, models, exit codes, ToolArguments interface
├── tools/
│   ├── index.ts              # Registers all tools
│   ├── registry.ts           # UnifiedTool type + zod-based dispatch
│   ├── ask-kimi.tool.ts      # Main tool — file analysis, sessions, mcpConfigFile, addDirs
│   ├── brainstorm.tool.ts    # Idea generation with methodology frameworks
│   ├── batch-kimi.tool.ts    # Parallel/sequential task execution
│   ├── review-kimi.tool.ts   # git diff → review prompt → kimi (no native review subcommand)
│   ├── list-sessions.tool.ts # Session CRUD
│   ├── health.tool.ts        # CLI + auth diagnostics
│   └── simple-tools.ts       # ping, Help, version
└── utils/
    ├── kimiCommandBuilder.ts # Centralizes all CLI arg construction
    ├── kimiExecutor.ts       # Spawns kimi CLI, returns stdout/stderr/exit
    ├── commandExecutor.ts    # Low-level cross-spawn wrapper with retry/timeout/stdin
    ├── sessionStorage.ts     # In-memory sessions, workspace isolation (MD5)
    ├── workingDirResolver.ts # Resolves working dir from env/params/@path
    ├── outputParser.ts       # Plain text + stream-json (JSONL) parser
    ├── errorTypes.ts         # 9 error categories with user-facing messages
    ├── completions.ts        # Argument autocomplete
    └── logger.ts             # Static logger with levels
```

### Key Flow

1. MCP client calls a tool → `index.ts` dispatches to `executeTool`
2. Tool validates args with zod → builds options object
3. `KimiCommandBuilder.build()` constructs argv (print mode mandatory; merges runtime config overrides into `--config '<json>'`; resume via `-r <id>` or `--continue`)
4. `executeKimi()` / `executeKimiCLI()` spawns `kimi --print -p ...` via `cross-spawn` with `cwd: workingDir`
5. Output parsed (text or stream-json) → formatted (clean/full) → returned as MCP response

### KimiCommandBuilder (critical path)

All CLI argument logic lives in `kimiCommandBuilder.ts`. Notable behaviors:

- **Print mode is mandatory** — Kimi requires `--print` for non-interactive use. We default to it for every call. `--quiet` is offered as a one-shot for the common "final message only" case.
- **No `--cd` flag** — Kimi has no working-dir flag. We resolve via `workingDirResolver` and pass to `spawn` as `cwd`.
- **Runtime model/thinking overrides** — Kimi defines models in `~/.kimi/config.toml`. To override at call time we serialize `{default_model, default_thinking, ...}` into `--config '<json>'`. If the caller passes a string `config` we treat it as raw passthrough unless model/thinking are also set, in which case we attempt to JSON-merge.
- **Long prompts** — over 100KB go to stdin (kimi reads from stdin when `-p` is omitted).
- **Resume** — `kimiSessionId` → `kimi -r <id>`; `continueLatest` → `kimi --continue`. The two are mutually exclusive.
- **MCP passthrough** — `mcpConfigFile` → `--mcp-config-file`. Lets Kimi act as both server and client.

## Adding a New Tool

1. Create `src/tools/your-tool.tool.ts`
2. Export a `UnifiedTool`: `{ name, description, zodSchema, execute(args, onProgress?) }`
3. Register in `src/tools/index.ts`: `toolRegistry.push(yourTool)`

## Code Conventions

- ESM modules — use `.js` extensions in imports
- 2-space indent, single quotes, kebab-case filenames
- All tool inputs validated with zod schemas
- `cross-spawn` instead of native `child_process.spawn()` for Windows compatibility

## Working Directory Resolution

Priority: explicit `workingDir` param → `KIMI_MCP_CWD` env → `PWD` → `INIT_CWD` → `@path` inference → `process.cwd()`

Auto-detects project root by walking up to find `package.json`, `.git`, `Cargo.toml`, etc.

## Environment Variables

- `KIMI_MCP_CWD` — Override working directory for all tool calls
- `KIMI_SESSION_TTL_MS` — Session TTL in ms (default: 86400000 = 24h)
- `KIMI_MAX_SESSIONS` — Max concurrent sessions (default: 50)
- `MOONSHOT_API_KEY` — Forwarded to Kimi CLI for unattended auth

## Exit codes (Kimi-specific)

- `0` — success
- `1` — fatal (auth, config, quota) → not retryable
- `75` — transient (429 / 5xx / timeout) → retryable; mapped to `ErrorCategory.TRANSIENT`
