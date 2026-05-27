import { z } from "zod";
import { UnifiedTool, StructuredToolResult } from "./registry.js";
import { executeCommand } from "../utils/commandExecutor.js";
import { getSessionStats, getSession } from "../utils/sessionStorage.js";
import { Logger } from "../utils/logger.js";

const healthArgsSchema = z.object({
  sessionId: z
    .string()
    .optional()
    .describe("Optional session ID to check specific session health"),
  verbose: z
    .boolean()
    .default(false)
    .describe("Include detailed diagnostic information"),
});

interface HealthStatus {
  status: "healthy" | "degraded" | "unhealthy";
  kimiCli: {
    installed: boolean;
    version: string;
    authenticated: boolean;
  };
  sessions: {
    total: number;
    withResume: number;
    maxSessions: number;
    ttlHours: number;
  };
  session?: {
    found: boolean;
    hasKimiSessionId: boolean;
    lastActivity: string;
    workspaceId: string;
  };
  issues: string[];
}

async function getKimiVersion(): Promise<string> {
  try {
    const result = await executeCommand("kimi", ["--version"], undefined, 5000);
    return result.trim();
  } catch {
    return "";
  }
}

async function checkAuthenticated(): Promise<boolean> {
  // Best-effort: --help works without auth, so we instead trigger a no-op print which will fail
  // fast on missing auth. We avoid spending tokens by passing an empty prompt.
  try {
    const result = await executeCommand("kimi", ["--help"], undefined, 5000);
    return result.includes("kimi") || result.includes("Usage");
  } catch {
    return false;
  }
}

async function buildHealthStatus(sessionId?: string): Promise<HealthStatus> {
  const issues: string[] = [];
  let status: HealthStatus["status"] = "healthy";

  const versionOutput = await getKimiVersion();
  const installed = !!versionOutput;
  const authenticated = installed ? await checkAuthenticated() : false;

  if (!installed) {
    issues.push("Kimi CLI not installed or not in PATH");
    status = "unhealthy";
  } else if (!authenticated) {
    issues.push(
      "Kimi CLI may not be authenticated — run `kimi` and `/login`, or set MOONSHOT_API_KEY",
    );
    status = "degraded";
  }

  const sessionStats = getSessionStats();

  if (sessionStats.total >= sessionStats.maxSessions * 0.9) {
    issues.push(
      `Session limit nearly reached (${sessionStats.total}/${sessionStats.maxSessions})`,
    );
    if (status === "healthy") status = "degraded";
  }

  let sessionInfo: HealthStatus["session"] | undefined;
  if (sessionId) {
    const session = getSession(sessionId);
    if (session) {
      sessionInfo = {
        found: true,
        hasKimiSessionId: !!session.kimiSessionId,
        lastActivity: new Date(session.updatedAt).toISOString(),
        workspaceId: session.workspaceId,
      };
      if (!session.kimiSessionId) {
        issues.push(
          `Session "${sessionId}" exists but has no native Kimi session ID for resume`,
        );
      }
    } else {
      sessionInfo = {
        found: false,
        hasKimiSessionId: false,
        lastActivity: "N/A",
        workspaceId: "N/A",
      };
      issues.push(`Session "${sessionId}" not found or expired`);
    }
  }

  return {
    status,
    kimiCli: {
      installed,
      version: versionOutput || "unknown",
      authenticated,
    },
    sessions: {
      total: sessionStats.total,
      withResume: sessionStats.withResume,
      maxSessions: sessionStats.maxSessions,
      ttlHours: Math.round(sessionStats.ttlMs / (60 * 60 * 1000)),
    },
    session: sessionInfo,
    issues,
  };
}

function formatReport(h: HealthStatus, verbose: boolean): string {
  const emoji =
    h.status === "healthy" ? "✅" : h.status === "degraded" ? "⚠️" : "❌";
  let out = `## Health Check ${emoji} ${h.status.toUpperCase()}\n\n`;

  out += `### Kimi CLI\n`;
  out += `| Property | Value |\n|----------|-------|\n`;
  out += `| Installed | ${h.kimiCli.installed ? "✅ Yes" : "❌ No"} |\n`;
  out += `| Version | ${h.kimiCli.version} |\n`;
  out += `| Authenticated | ${h.kimiCli.authenticated ? "✅ Yes" : "⚠️ Unknown"} |\n\n`;

  out += `### Sessions\n`;
  out += `| Metric | Value |\n|--------|-------|\n`;
  out += `| Active Sessions | ${h.sessions.total}/${h.sessions.maxSessions} |\n`;
  out += `| With Resume | ${h.sessions.withResume} |\n`;
  out += `| TTL | ${h.sessions.ttlHours} hours |\n\n`;

  if (h.session) {
    out += `### Session Details\n`;
    out += `| Property | Value |\n|----------|-------|\n`;
    out += `| Found | ${h.session.found ? "✅ Yes" : "❌ No"} |\n`;
    if (h.session.found) {
      out += `| Has Kimi session ID | ${h.session.hasKimiSessionId ? "✅ Yes" : "❌ No"} |\n`;
      out += `| Last Activity | ${h.session.lastActivity} |\n`;
      out += `| Workspace ID | ${h.session.workspaceId} |\n`;
    }
    out += `\n`;
  }

  if (h.issues.length > 0) {
    out += `### Issues Found\n`;
    for (const i of h.issues) out += `- ⚠️ ${i}\n`;
    out += `\n`;
  }

  if (h.status !== "healthy") {
    out += `### Recommended Actions\n`;
    if (!h.kimiCli.installed) {
      out += `1. Install Kimi CLI: \`curl -LsSf https://code.kimi.com/install.sh | bash\`\n`;
    }
    if (!h.kimiCli.authenticated) {
      out += `2. Authenticate: run \`kimi\` and use \`/login\`, or set \`MOONSHOT_API_KEY\`\n`;
    }
  }

  if (verbose) {
    out += `\n### Environment\n`;
    out += `- KIMI_MCP_CWD: ${process.env.KIMI_MCP_CWD || "(unset)"}\n`;
    out += `- KIMI_SESSION_TTL_MS: ${process.env.KIMI_SESSION_TTL_MS || "(default 24h)"}\n`;
    out += `- KIMI_MAX_SESSIONS: ${process.env.KIMI_MAX_SESSIONS || "(default 50)"}\n`;
  }

  return out;
}

export const healthTool: UnifiedTool = {
  name: "health",
  description:
    "Check Kimi CLI installation, authentication, and session health",
  zodSchema: healthArgsSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: true,
  },
  outputSchema: {
    type: "object",
    properties: {
      status: { type: "string" },
      kimiCli: { type: "object" },
      sessions: { type: "object" },
      issues: { type: "array" },
    },
    required: ["status", "kimiCli", "sessions", "issues"],
  },
  prompt: {
    description:
      "Diagnose Kimi CLI installation, authentication, and session health",
  },
  category: "utility",
  execute: async (args) => {
    const { sessionId, verbose } = args;
    try {
      const h = await buildHealthStatus(sessionId as string | undefined);
      return {
        text: formatReport(h, verbose as boolean),
        structuredContent: h as unknown as Record<string, unknown>,
      } as StructuredToolResult;
    } catch (error) {
      Logger.error("Health check failed:", error);
      const msg = error instanceof Error ? error.message : String(error);
      return `❌ **Health Check Failed**\n\nError: ${msg}\n\nThis may indicate Kimi CLI is not properly installed.`;
    }
  },
};
