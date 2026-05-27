/**
 * Structured error types for Kimi MCP server.
 * Eight categories with friendly titles, descriptions, and recommended fixes.
 */

export enum ErrorCategory {
  CLI_NOT_FOUND = "CLI_NOT_FOUND",
  AUTHENTICATION = "AUTHENTICATION",
  MODEL = "MODEL",
  RATE_LIMIT = "RATE_LIMIT",
  TIMEOUT = "TIMEOUT",
  PERMISSION = "PERMISSION",
  NETWORK = "NETWORK",
  SESSION = "SESSION",
  TRANSIENT = "TRANSIENT",
  UNKNOWN = "UNKNOWN",
}

export const ERROR_MESSAGES: Record<
  ErrorCategory,
  { title: string; description: string }
> = {
  [ErrorCategory.CLI_NOT_FOUND]: {
    title: "Kimi CLI Not Found",
    description: "Kimi Code CLI is not installed or not in PATH.",
  },
  [ErrorCategory.AUTHENTICATION]: {
    title: "Authentication Failed",
    description: "API key is invalid or login is required.",
  },
  [ErrorCategory.MODEL]: {
    title: "Model Error",
    description: "The requested model is unavailable or not configured.",
  },
  [ErrorCategory.RATE_LIMIT]: {
    title: "Rate Limit Exceeded",
    description: "Too many requests. Please wait and try again.",
  },
  [ErrorCategory.TIMEOUT]: {
    title: "Request Timeout",
    description: "Operation took longer than expected.",
  },
  [ErrorCategory.PERMISSION]: {
    title: "Permission Error",
    description: "Operation blocked by approval / file permissions.",
  },
  [ErrorCategory.NETWORK]: {
    title: "Network Error",
    description: "Failed to connect to Kimi API.",
  },
  [ErrorCategory.SESSION]: {
    title: "Session Error",
    description: "Session is invalid, expired, or not found.",
  },
  [ErrorCategory.TRANSIENT]: {
    title: "Transient Error (retryable)",
    description: "Kimi CLI exited with code 75 — temporary upstream issue.",
  },
  [ErrorCategory.UNKNOWN]: {
    title: "Unknown Error",
    description: "An unexpected error occurred.",
  },
};

export const ERROR_SOLUTIONS: Record<ErrorCategory, string[]> = {
  [ErrorCategory.CLI_NOT_FOUND]: [
    "Install Kimi CLI: `curl -LsSf https://code.kimi.com/install.sh | bash`",
    "Or via uv: `uv tool install --python 3.13 kimi-cli`",
    "Verify installation: `kimi --version`",
    "Check PATH includes the install location",
  ],
  [ErrorCategory.AUTHENTICATION]: [
    "Run `kimi` once and `/login` to authenticate via the Kimi Code platform",
    "Or set `MOONSHOT_API_KEY` environment variable",
    "Verify provider configuration in `~/.kimi/config.toml`",
  ],
  [ErrorCategory.MODEL]: [
    "Omit the model parameter to use the default model from `~/.kimi/config.toml`",
    "Make sure the model name is defined under `[models.<name>]` in your config",
    "Try a known model: kimi-for-coding, kimi-k2-6, kimi-k2-thinking-turbo",
  ],
  [ErrorCategory.RATE_LIMIT]: [
    "Wait a few minutes before retrying",
    "Check usage quotas in the Kimi Code dashboard",
    "Consider using a smaller / faster model",
  ],
  [ErrorCategory.TIMEOUT]: [
    "Increase timeout: `timeout: 600000` (10 minutes)",
    "Simplify request or break into smaller parts",
    "Check network connectivity",
  ],
  [ErrorCategory.PERMISSION]: [
    "Use `yolo: true` to auto-approve everything (dangerous)",
    "Use `afk: true` for away-from-keyboard auto-approval",
    "Print mode (`--print`) auto-approves by default",
  ],
  [ErrorCategory.NETWORK]: [
    "Check internet connection",
    "Verify firewall / proxy settings",
    "Try again later — Kimi API may be experiencing issues",
  ],
  [ErrorCategory.SESSION]: [
    "Session may have expired (default TTL: 24 hours)",
    "Use `list-sessions` to check active sessions",
    "Use `resetSession: true` to start fresh",
  ],
  [ErrorCategory.TRANSIENT]: [
    "Retry — exit code 75 indicates a retryable upstream error (429 / 5xx)",
    "Add backoff: 10s for first retry, 30s for second",
  ],
  [ErrorCategory.UNKNOWN]: [
    "Check Kimi CLI: `kimi --version`",
    "Run `kimi` and `/login` to verify authentication",
    "Try a simpler query to isolate the issue",
    "Use `health` tool to diagnose",
  ],
};

export class KimiError extends Error {
  public readonly category: ErrorCategory;
  public readonly originalError?: Error;
  public readonly context?: Record<string, unknown>;

  constructor(
    category: ErrorCategory,
    message?: string,
    originalError?: Error,
    context?: Record<string, unknown>,
  ) {
    const info = ERROR_MESSAGES[category];
    super(message || info.description);
    this.name = "KimiError";
    this.category = category;
    this.originalError = originalError;
    this.context = context;
  }

  get title(): string {
    return ERROR_MESSAGES[this.category].title;
  }

  get solutions(): string[] {
    return ERROR_SOLUTIONS[this.category];
  }

  toUserFriendlyString(): string {
    const lines: string[] = [];
    lines.push(`**${this.title}**: ${this.message}`);
    lines.push("");
    lines.push("**Solutions:**");
    for (const s of this.solutions) lines.push(`- ${s}`);
    return lines.join("\n");
  }
}

export function classifyError(
  errorMessage: string,
  exitCode?: number | null,
): ErrorCategory {
  if (exitCode === 75) return ErrorCategory.TRANSIENT;

  const message = errorMessage.toLowerCase();

  if (
    message.includes("model not found") ||
    message.includes("model_not_found") ||
    message.includes("does not have access to model") ||
    message.includes("access to model") ||
    message.includes("invalid model") ||
    message.includes("unsupported model") ||
    message.includes("model is not available") ||
    message.includes("model not available") ||
    /\bmodel\b.{0,50}\b(?:fail|error|reject|unavailable|unknown)\b/.test(
      message,
    ) ||
    /\b(?:fail|error|reject|unavailable|unknown)\b.{0,50}\bmodel\b/.test(
      message,
    )
  ) {
    return ErrorCategory.MODEL;
  }

  if (
    message.includes("command not found") ||
    message.includes("kimi: not found") ||
    message.includes("kimi not found") ||
    message.includes("enoent")
  ) {
    return ErrorCategory.CLI_NOT_FOUND;
  }

  if (
    message.includes("authentication") ||
    message.includes("unauthorized") ||
    message.includes("api key") ||
    message.includes("401") ||
    message.includes("please login") ||
    message.includes("not authenticated")
  ) {
    return ErrorCategory.AUTHENTICATION;
  }

  if (
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("too many requests") ||
    message.includes("429")
  ) {
    return ErrorCategory.RATE_LIMIT;
  }

  if (
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("etimedout")
  ) {
    return ErrorCategory.TIMEOUT;
  }

  if (
    message.includes("permission denied") ||
    message.includes("access denied") ||
    message.includes("operation not permitted") ||
    message.includes("not approved")
  ) {
    return ErrorCategory.PERMISSION;
  }

  if (
    message.includes("network") ||
    message.includes("connect") ||
    message.includes("econnrefused") ||
    message.includes("enotfound")
  ) {
    return ErrorCategory.NETWORK;
  }

  if (
    message.includes("session") ||
    message.includes("expired") ||
    message.includes("conversation id")
  ) {
    return ErrorCategory.SESSION;
  }

  return ErrorCategory.UNKNOWN;
}

export function createKimiError(
  error: Error | string,
  context?: Record<string, unknown>,
  exitCode?: number | null,
): KimiError {
  const message = error instanceof Error ? error.message : error;
  const category = classifyError(message, exitCode);
  const originalError = error instanceof Error ? error : undefined;
  return new KimiError(category, message, originalError, context);
}

export function formatErrorForUser(error: Error | string | KimiError): string {
  if (error instanceof KimiError) return error.toUserFriendlyString();
  return createKimiError(error).toUserFriendlyString();
}

export function isRetryableError(error: KimiError | ErrorCategory): boolean {
  const category = error instanceof KimiError ? error.category : error;
  return [
    ErrorCategory.RATE_LIMIT,
    ErrorCategory.TIMEOUT,
    ErrorCategory.NETWORK,
    ErrorCategory.TRANSIENT,
  ].includes(category);
}
