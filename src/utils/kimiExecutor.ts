import { executeCommandDetailed, RetryOptions } from "./commandExecutor.js";
import { Logger } from "./logger.js";
import { CLI, EXIT_CODES, ERROR_MESSAGES } from "../constants.js";
import { KimiCommandBuilder } from "./kimiCommandBuilder.js";
import { metrics } from "./metrics.js";

export interface KimiExecutionResult {
  output: string; // stdout — main response
  stderr: string; // stderr — may contain status / session-id hints
  exitCode: number | null;
}

export interface KimiExecOptions {
  readonly model?: string;
  readonly thinking?: boolean;
  readonly yolo?: boolean;
  readonly afk?: boolean;
  readonly plan?: boolean;
  readonly cd?: string;
  readonly workingDir?: string;
  readonly timeoutMs?: number;
  readonly timeout?: number;
  readonly maxOutputBytes?: number;
  readonly retry?: RetryOptions;
  readonly useStdinForLongPrompts?: boolean;
  readonly config?: string | Record<string, any>;
  readonly configFile?: string;
  readonly mcpConfig?: string | string[];
  readonly mcpConfigFile?: string | string[];
  readonly addDirs?: string[];
  readonly skillsDirs?: string[];
  readonly agent?: "default" | "okabe";
  readonly agentFile?: string;
  readonly maxStepsPerTurn?: number;
  readonly maxRetriesPerStep?: number;
  readonly maxRalphIterations?: number;
  readonly outputFormat?: "text" | "stream-json";
  readonly inputFormat?: "text" | "stream-json";
  readonly finalOnly?: boolean;
  readonly quiet?: boolean;
  readonly kimiSessionId?: string;
  readonly continueLatest?: boolean;
  readonly verbose?: boolean;
  readonly debug?: boolean;
  readonly dryRun?: boolean;
}

/**
 * Convenience wrapper: returns just stdout, throws on failure.
 */
export async function executeKimiCLI(
  prompt: string,
  options?: KimiExecOptions,
  onProgress?: (newOutput: string) => void,
): Promise<string> {
  metrics.incrementKimiInvocations();
  const builder = new KimiCommandBuilder();
  const { args, tempFiles, workingDir, stdin } = await builder.build(prompt, {
    ...options,
    concisePrompt: true,
    useStdinForLongPrompts: options?.useStdinForLongPrompts !== false,
  });

  try {
    const result = await executeCommandDetailed(CLI.COMMANDS.KIMI, args, {
      onProgress,
      timeoutMs: options?.timeoutMs,
      maxOutputBytes: options?.maxOutputBytes,
      retry: options?.retry,
      cwd: workingDir,
      stdin,
    });

    if (!result.ok) {
      if (result.partialStdout && result.partialStdout.length > 1000) {
        Logger.warn(
          "Command failed but partial output available, attempting to use it",
        );
        return result.partialStdout;
      }

      const msg = result.stderr || "Unknown error";
      throw new Error(
        result.timedOut
          ? `Kimi CLI timed out after ${options?.timeoutMs || 600000}ms`
          : `Kimi CLI failed (exit ${result.code}): ${msg}`,
      );
    }
    return result.stdout;
  } catch (error) {
    Logger.error("Kimi CLI execution failed:", error);
    throw error;
  } finally {
    for (const tf of tempFiles) {
      KimiCommandBuilder.cleanupTempFile(tf);
    }
  }
}

/**
 * Full executor: returns stdout, stderr, and exit code. Throws on hard failures with
 * categorized messages so callers can map to KimiError categories.
 */
export async function executeKimi(
  prompt: string,
  options?: KimiExecOptions & { [key: string]: any },
  onProgress?: (newOutput: string) => void,
): Promise<KimiExecutionResult> {
  metrics.incrementKimiInvocations();
  const builder = new KimiCommandBuilder();
  const { args, tempFiles, workingDir, stdin } = await builder.build(prompt, {
    ...options,
    concisePrompt: false,
    useStdinForLongPrompts: false,
  });

  if (options?.dryRun) {
    return {
      output: JSON.stringify([CLI.COMMANDS.KIMI, ...args]),
      stderr: "",
      exitCode: 0,
    };
  }

  try {
    const timeoutMs = options?.timeout || options?.timeoutMs || 600000;
    const result = await executeCommandDetailed(CLI.COMMANDS.KIMI, args, {
      onProgress,
      timeoutMs,
      maxOutputBytes: options?.maxOutputBytes,
      retry: options?.retry,
      cwd: workingDir,
      stdin,
    });

    if (!result.ok) {
      const errorMessage = result.stderr || "Unknown error";

      if (
        errorMessage.includes("command not found") ||
        errorMessage.includes("not found")
      ) {
        throw new Error(ERROR_MESSAGES.KIMI_NOT_FOUND);
      }
      if (
        errorMessage.includes("authentication") ||
        errorMessage.includes("unauthorized")
      ) {
        throw new Error(ERROR_MESSAGES.AUTHENTICATION_FAILED);
      }
      if (
        errorMessage.includes("quota") ||
        errorMessage.includes("rate limit")
      ) {
        throw new Error("Rate limit exceeded. Please wait and try again");
      }
      if (
        errorMessage.includes("permission") ||
        errorMessage.includes("denied")
      ) {
        throw new Error(
          `Permission denied. Try yolo:true or afk:true: ${errorMessage}`,
        );
      }
      if (result.code === EXIT_CODES.TRANSIENT) {
        throw new Error(`${ERROR_MESSAGES.TRANSIENT_ERROR}: ${errorMessage}`);
      }

      throw new Error(`Kimi CLI failed (exit ${result.code}): ${errorMessage}`);
    }

    return {
      output: result.stdout,
      stderr: result.stderr,
      exitCode: result.code,
    };
  } catch (error) {
    Logger.error("Kimi execution failed:", error);
    throw error;
  } finally {
    for (const tf of tempFiles) {
      KimiCommandBuilder.cleanupTempFile(tf);
    }
  }
}
