// Logging
export const LOG_PREFIX = "[KIMI-MCP]";

// Error messages
export const ERROR_MESSAGES = {
  TOOL_NOT_FOUND: "not found in registry",
  NO_PROMPT_PROVIDED:
    "Please provide a prompt for analysis. Use @ syntax to include files (e.g., '@largefile.js explain what this does') or ask general questions",
  QUOTA_EXCEEDED: "Rate limit exceeded",
  AUTHENTICATION_FAILED:
    'Authentication failed - run "kimi" once and use /login to authenticate, or set MOONSHOT_API_KEY',
  KIMI_NOT_FOUND:
    'Kimi CLI not found - install via "curl -LsSf https://code.kimi.com/install.sh | bash" or "uv tool install --python 3.13 kimi-cli"',
  TRANSIENT_ERROR: "Transient error (exit code 75) — safe to retry",
} as const;

// Status messages
export const STATUS_MESSAGES = {
  AFK_EXECUTING: "🔒 Executing Kimi CLI in print/AFK mode...",
  KIMI_RESPONSE: "Kimi response:",
  AUTHENTICATION_SUCCESS: "✅ Authentication successful",
  PROCESSING_START:
    "🔍 Starting analysis (may take 5-15 minutes for large codebases)",
  PROCESSING_CONTINUE: "⏳ Still processing...",
  PROCESSING_COMPLETE: "✅ Analysis completed successfully",
} as const;

// Known Kimi model identifiers (must match a model name defined in ~/.kimi/config.toml)
// These are passed via runtime override (`--config '{"default_model":"<name>"}'`).
// If your config uses different names, omit the `model` parameter to use the default.
export const MODELS = {
  KIMI_FOR_CODING: "kimi-for-coding", // Default coding model (Kimi Code platform)
  KIMI_K2_6: "kimi-k2-6", // Kimi K2.6 (April 2026, 1T MoE, 32B active)
  KIMI_K2_6_TURBO: "kimi-k2-6-turbo", // K2.6 turbo variant
  KIMI_K2_THINKING_TURBO: "kimi-k2-thinking-turbo", // K2 thinking turbo
  KIMI_K2_5: "kimi-k2-5", // Kimi K2.5
  KIMI_LATEST: "kimi-latest", // Hosted "latest" alias
} as const;

// Reasoning / thinking control
// Kimi uses `default_thinking` (boolean) and per-model `capabilities = ["thinking"]`.
// We expose a `thinking` boolean param and translate to `--config` override at runtime.
export const THINKING_MODES = {
  ENABLED: "enabled",
  DISABLED: "disabled",
} as const;

// Approval modes — Kimi exposes `--yolo` (auto-approve all) and `--afk` (auto-approve in AFK mode).
// Print mode (`--print`) implicitly enables AFK and auto-approves all tool calls.
export const APPROVAL_MODES = {
  INTERACTIVE: "interactive", // Default: ask for approval (incompatible with --print)
  AFK: "afk", // Auto-approve when away-from-keyboard
  YOLO: "yolo", // Auto-approve everything (dangerous)
} as const;

// Output formats for --print mode
export const OUTPUT_FORMATS = {
  TEXT: "text", // Plain text final response
  STREAM_JSON: "stream-json", // JSONL with assistant + tool messages
} as const;

// Input formats (for --input-format)
export const INPUT_FORMATS = {
  TEXT: "text",
  STREAM_JSON: "stream-json",
} as const;

// Local provider keys for Kimi config (mirrors the codex-mcp-tool style)
export const LOCAL_PROVIDERS = {
  OLLAMA: "ollama",
  LMSTUDIO: "lmstudio",
  OPENAI_COMPAT: "openai-compat",
} as const;

// MCP Protocol Constants
export const PROTOCOL = {
  ROLES: {
    USER: "user",
    ASSISTANT: "assistant",
    TOOL: "tool",
  },
  CONTENT_TYPES: {
    TEXT: "text",
  },
  STATUS: {
    SUCCESS: "success",
    ERROR: "error",
    FAILED: "failed",
    REPORT: "report",
  },
  NOTIFICATIONS: {
    PROGRESS: "notifications/progress",
  },
  KEEPALIVE_INTERVAL: 25000, // 25 seconds
} as const;

// Kimi CLI exit codes (from print-mode docs)
export const EXIT_CODES = {
  SUCCESS: 0,
  FATAL: 1, // Configuration / auth / quota — not retryable
  TRANSIENT: 75, // 429 / 5xx / timeout — retryable
} as const;

// CLI Constants — verified against `kimi --help` (Kimi Code CLI v1.41.0)
export const CLI = {
  COMMANDS: {
    KIMI: "kimi",
    KIMI_PRINT: "kimi --print",
    ECHO: "echo",
  },
  FLAGS: {
    // Print-mode (non-interactive, required for MCP)
    PRINT: "--print",
    QUIET: "--quiet", // alias for --print --output-format text --final-message-only
    PROMPT: "-p",
    FINAL_MESSAGE_ONLY: "--final-message-only",
    OUTPUT_FORMAT: "--output-format",
    INPUT_FORMAT: "--input-format",

    // Model + thinking (native flags — preferred over config injection)
    MODEL: "-m",
    THINKING: "--thinking",
    NO_THINKING: "--no-thinking",

    // Approvals
    YOLO: "--yolo", // dangerous: auto-approve everything (also: -y, --yes)
    AFK: "--afk", // auto-approve in away-from-keyboard mode
    PLAN: "--plan", // start in plan mode

    // Sessions
    CONTINUE: "--continue", // resume most recent session in cwd
    SESSION: "--session", // -S/-r/--resume/--session all alias
    RESUME: "--resume",
    SESSION_SHORT: "-S",
    RESUME_SHORT: "-r",

    // Configuration
    CONFIG: "--config", // inline JSON/TOML string
    CONFIG_FILE: "--config-file",
    MCP_CONFIG: "--mcp-config", // inline MCP config JSON (repeatable)
    MCP_CONFIG_FILE: "--mcp-config-file", // MCP config file (repeatable)

    // Workspace
    WORK_DIR: "--work-dir", // -w (also passed via spawn cwd)
    WORK_DIR_SHORT: "-w",
    ADD_DIR: "--add-dir", // additional writable directory (repeatable)

    // Agent / skills
    AGENT: "--agent", // builtin agent spec (default|okabe)
    AGENT_FILE: "--agent-file", // custom agent spec file
    SKILLS_DIR: "--skills-dir", // custom skills directories (repeatable)

    // Loop control overrides
    MAX_STEPS_PER_TURN: "--max-steps-per-turn",
    MAX_RETRIES_PER_STEP: "--max-retries-per-step",
    MAX_RALPH_ITERATIONS: "--max-ralph-iterations",

    // Diagnostics
    HELP: "--help",
    VERSION: "--version",
    VERBOSE: "--verbose",
    DEBUG: "--debug",
  },
  DEFAULTS: {
    OUTPUT_FORMAT: "text",
    BOOLEAN_TRUE: "true",
    BOOLEAN_FALSE: "false",
  },
  ENV_VARS: {
    KIMI_MCP_CWD: "KIMI_MCP_CWD", // Primary: Set in MCP client configuration
    PWD: "PWD",
    INIT_CWD: "INIT_CWD",
  },
} as const;

// Tool argument interface — superset of every tool's schema for type-safe dispatch.
export interface ToolArguments {
  prompt?: string;
  model?: string;
  thinking?: boolean | string; // Override default_thinking
  yolo?: boolean | string; // --yolo
  afk?: boolean | string; // --afk
  cd?: string; // Working directory (alias of workingDir)
  workingDir?: string; // Working directory for spawn cwd
  finalOnly?: boolean; // --final-message-only
  outputFormat?: "text" | "stream-json";

  // Session management
  sessionId?: string; // Internal session id (workspace-isolated)
  kimiSessionId?: string; // Native Kimi session id passed to -r
  resetSession?: boolean; // Clear session before run
  continueLatest?: boolean; // --continue (most recent session in cwd)

  // Configuration passthrough
  config?: string | Record<string, any>; // --config
  configFile?: string; // --config-file
  mcpConfigFile?: string; // --mcp-config-file
  addDirs?: string[]; // --add-dir (repeatable)

  // Image / media (kimi-cli accepts image paths via @path)
  image?: string | string[];

  // Misc
  timeout?: number;
  includeThinking?: boolean;
  includeMetadata?: boolean;
  responseMode?: "clean" | "full";
  message?: string; // for ping
  verbose?: boolean; // for health

  // Brainstorming
  methodology?: string;
  domain?: string;
  constraints?: string;
  existingContext?: string;
  ideaCount?: number;
  includeAnalysis?: boolean;

  // Batch tasks
  tasks?: any;
  parallel?: boolean;
  concurrency?: number;
  stopOnError?: boolean;

  // Review
  uncommitted?: boolean;
  base?: string;
  commit?: string;
  title?: string;

  // List-sessions
  action?: "list" | "delete" | "clear";

  [key: string]:
    | string
    | boolean
    | number
    | string[]
    | Record<string, any>
    | undefined
    | any;
}
