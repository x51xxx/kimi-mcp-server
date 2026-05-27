import { z } from "zod";
import { UnifiedTool } from "./registry.js";
import { executeKimi } from "../utils/kimiExecutor.js";
import {
  formatKimiResponseForMCP,
  ResponseMode,
} from "../utils/outputParser.js";
import { MODELS, ERROR_MESSAGES } from "../constants.js";
import { createKimiError, formatErrorForUser } from "../utils/errorTypes.js";
import {
  getOrCreateSession,
  saveSession,
  getKimiSessionId,
  setKimiSessionId,
  parseKimiSessionIdFromOutput,
  deleteSession,
  withSessionLock,
} from "../utils/sessionStorage.js";
import { resolveWorkingDirectory } from "../utils/workingDirResolver.js";

const askKimiArgsSchema = z.object({
  prompt: z
    .string()
    .min(1)
    .describe(
      "Task or question. Use @ to include files (e.g., '@largefile.ts explain').",
    ),
  model: z
    .string()
    .optional()
    .describe(
      `Optional model override. Known: ${Object.values(MODELS).join(", ")}. If omitted, uses your Kimi CLI default (~/.kimi/config.toml).`,
    ),
  thinking: z
    .boolean()
    .optional()
    .describe("Toggle thinking mode (overrides default_thinking from config)."),
  yolo: z
    .boolean()
    .optional()
    .describe(
      "⚠️ --yolo: auto-approve everything (dangerous, full file access).",
    ),
  afk: z
    .boolean()
    .optional()
    .describe(
      "--afk: auto-approve in away-from-keyboard mode (print mode implies this).",
    ),
  cd: z.string().optional().describe("Working directory"),
  workingDir: z
    .string()
    .optional()
    .describe("Working directory for execution (alias of cd)"),
  outputFormat: z
    .enum(["text", "stream-json"])
    .optional()
    .describe(
      'Kimi --output-format. "text" (default for clean responses) or "stream-json" (JSONL with assistant + tool messages).',
    ),
  finalOnly: z
    .boolean()
    .default(true)
    .describe(
      "Add --final-message-only — skip intermediate tool-call output. Default: true.",
    ),
  quiet: z
    .boolean()
    .optional()
    .describe(
      "Use --quiet (= --print --output-format text --final-message-only).",
    ),
  config: z
    .union([z.string(), z.record(z.any())])
    .optional()
    .describe(
      "Configuration overrides — string (JSON/TOML) or object passed via --config.",
    ),
  configFile: z
    .string()
    .optional()
    .describe("Path to a config file (TOML or JSON)."),
  mcpConfigFile: z
    .string()
    .optional()
    .describe(
      "Path to an MCP config file with `mcpServers` (passed via --mcp-config-file).",
    ),
  addDirs: z
    .array(z.string())
    .optional()
    .describe("Additional writable directories (--add-dir, repeatable)."),
  skillsDirs: z
    .array(z.string())
    .optional()
    .describe(
      "Custom skills directories (--skills-dir, repeatable). Overrides default discovery.",
    ),
  agent: z
    .enum(["default", "okabe"])
    .optional()
    .describe('Builtin agent spec to use (--agent). "default" or "okabe".'),
  agentFile: z
    .string()
    .optional()
    .describe("Custom agent spec file (--agent-file)."),
  maxStepsPerTurn: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Cap steps in one turn (--max-steps-per-turn)."),
  maxRalphIterations: z
    .number()
    .int()
    .min(-1)
    .optional()
    .describe(
      "Extra autonomous iterations after the first turn (--max-ralph-iterations, -1 = unlimited).",
    ),
  plan: z
    .boolean()
    .optional()
    .describe(
      "Start in plan mode (--plan). For richer planning, prefer the plan-kimi tool.",
    ),
  // Session management
  sessionId: z
    .string()
    .optional()
    .describe(
      "Internal session ID for conversation continuity (workspace-isolated).",
    ),
  resetSession: z
    .boolean()
    .optional()
    .describe(
      "Clear session context before execution. Starts fresh conversation.",
    ),
  continueLatest: z
    .boolean()
    .optional()
    .describe("Use --continue to resume the most recent Kimi session in cwd."),
  // Output shaping
  timeout: z
    .number()
    .optional()
    .describe("Maximum execution time in milliseconds (optional)"),
  includeMetadata: z
    .boolean()
    .default(false)
    .describe(
      "Include tool-call metadata in response (only meaningful with stream-json).",
    ),
  responseMode: z
    .enum(["clean", "full"])
    .default("clean")
    .describe(
      'Response verbosity: "clean" returns only the final answer (default), "full" includes tool calls and stderr execution log.',
    ),
  dryRun: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "Return the resolved CLI argv as JSON without spawning Kimi.",
    ),
});

export const askKimiTool: UnifiedTool = {
  name: "ask-kimi",
  description:
    "Execute Kimi Code CLI with file analysis (@syntax), session resume, MCP passthrough, and safety controls.",
  zodSchema: askKimiArgsSchema,
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    openWorldHint: true,
  },
  prompt: {
    description:
      "Execute Kimi Code CLI in print mode with optional session continuity",
  },
  category: "utility",
  execute: async (args, onProgress) => {
    const {
      prompt,
      model,
      thinking,
      yolo,
      afk,
      cd,
      workingDir,
      outputFormat,
      finalOnly,
      quiet,
      config,
      configFile,
      mcpConfigFile,
      addDirs,
      skillsDirs,
      agent,
      agentFile,
      maxStepsPerTurn,
      maxRalphIterations,
      plan,
      sessionId,
      resetSession,
      continueLatest,
      timeout,
      includeMetadata,
      responseMode,
      dryRun,
    } = args;

    if (!prompt?.trim()) {
      throw new Error(ERROR_MESSAGES.NO_PROMPT_PROVIDED);
    }

    // Serialize calls that share a sessionId so each one observes the
    // session ID written by the previous call (preserves Kimi resume across
    // concurrent MCP requests).
    return withSessionLock(sessionId as string | undefined, async () => {
      let kimiSessionId: string | undefined;
      let activeSessionId: string | undefined;

      if (sessionId) {
        if (resetSession) {
          deleteSession(sessionId as string);
        } else {
          kimiSessionId = getKimiSessionId(sessionId as string);
        }
        activeSessionId = sessionId as string;
      }

      const resolvedWorkingDir = resolveWorkingDirectory({
        workingDir: (workingDir || cd) as string,
        prompt: prompt as string,
      });

      if (activeSessionId && resolvedWorkingDir) {
        const session = getOrCreateSession(resolvedWorkingDir, activeSessionId);
        activeSessionId = session.sessionId;
        if (!kimiSessionId) kimiSessionId = session.kimiSessionId;
      }

      try {
        const result = await executeKimi(
          prompt as string,
          {
            model: model as string,
            thinking: thinking as boolean | undefined,
            yolo: Boolean(yolo),
            afk: Boolean(afk),
            cd: cd as string,
            workingDir: workingDir as string,
            outputFormat: outputFormat as "text" | "stream-json" | undefined,
            finalOnly: finalOnly as boolean,
            quiet: quiet as boolean | undefined,
            config,
            configFile: configFile as string | undefined,
            mcpConfigFile: mcpConfigFile as string | undefined,
            addDirs: addDirs as string[] | undefined,
            skillsDirs: skillsDirs as string[] | undefined,
            agent: agent as "default" | "okabe" | undefined,
            agentFile: agentFile as string | undefined,
            maxStepsPerTurn: maxStepsPerTurn as number | undefined,
            maxRalphIterations: maxRalphIterations as number | undefined,
            plan: plan as boolean | undefined,
            kimiSessionId,
            continueLatest: Boolean(continueLatest),
            timeout: timeout as number | undefined,
            dryRun: Boolean(dryRun),
          },
          onProgress,
        );

        if (activeSessionId) {
          const combined = `${result.output}\n${result.stderr}`;
          const newKimiId = parseKimiSessionIdFromOutput(combined);
          if (newKimiId) setKimiSessionId(activeSessionId, newKimiId);

          saveSession({
            sessionId: activeSessionId,
            lastPrompt: prompt as string,
            lastResponse: result.output.substring(0, 1000),
            model: model as string,
            workingDir: resolvedWorkingDir,
          });
        }

        return formatKimiResponseForMCP(
          result.output,
          includeMetadata as boolean,
          result.stderr,
          (responseMode as ResponseMode) || "clean",
        );
      } catch (error) {
        const kimiErr = createKimiError(
          error instanceof Error ? error : String(error),
          {
            sessionId: activeSessionId,
            model: model as string,
            workingDir: resolvedWorkingDir,
          },
        );
        return `❌ ${formatErrorForUser(kimiErr)}`;
      }
    });
  },
};
