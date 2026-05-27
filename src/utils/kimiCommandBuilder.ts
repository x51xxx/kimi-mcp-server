import { CLI } from "../constants.js";
import { Logger } from "./logger.js";
import { resolveWorkingDirectory } from "./workingDirResolver.js";
import { writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { randomBytes } from "crypto";

/**
 * Options accepted by KimiCommandBuilder. Verified against `kimi --help` v1.41.0.
 */
export interface KimiCommandBuilderOptions {
  readonly model?: string;
  /** Toggle thinking mode (true → --thinking, false → --no-thinking, undefined → config default). */
  readonly thinking?: boolean;
  readonly yolo?: boolean;
  readonly afk?: boolean;
  /** Start in plan mode (--plan). */
  readonly plan?: boolean;
  readonly cd?: string;
  readonly workingDir?: string;
  /** Inline config: string passed verbatim to --config; object → JSON. */
  readonly config?: string | Record<string, any>;
  readonly configFile?: string;
  /** Inline MCP config (JSON). Repeatable in upstream — we accept array or single. */
  readonly mcpConfig?: string | string[];
  /** Path to MCP config file. Repeatable. */
  readonly mcpConfigFile?: string | string[];
  readonly addDirs?: string[];
  readonly outputFormat?: "text" | "stream-json";
  readonly inputFormat?: "text" | "stream-json";
  readonly finalOnly?: boolean;
  readonly quiet?: boolean;
  /** Native Kimi session ID for `kimi -r <id>`. */
  readonly kimiSessionId?: string;
  /** --continue — resume most recent session in cwd. */
  readonly continueLatest?: boolean;
  /** Builtin agent spec: `default` or `okabe`. */
  readonly agent?: "default" | "okabe";
  /** Custom agent spec file. */
  readonly agentFile?: string;
  /** Custom skills directories. */
  readonly skillsDirs?: string[];
  /** Loop-control overrides. */
  readonly maxStepsPerTurn?: number;
  readonly maxRetriesPerStep?: number;
  readonly maxRalphIterations?: number;
  /** Verbose / debug logs from Kimi itself. */
  readonly verbose?: boolean;
  readonly debug?: boolean;

  // Internal
  readonly concisePrompt?: boolean;
  readonly useStdinForLongPrompts?: boolean;
}

export interface BuildResult {
  args: string[];
  tempFiles: string[];
  finalPrompt: string;
  useResume: boolean;
  workingDir?: string;
  /** Optional stdin payload — used for long prompts (>100KB). */
  stdin?: string;
}

/**
 * Builds Kimi CLI argv lists.
 *
 * Resulting shape (in order):
 *   kimi [global opts] [--print|--quiet] [--output-format X] [--final-message-only]
 *        [-m MODEL] [--thinking|--no-thinking] [--yolo|--afk] [--plan]
 *        [--continue | -r SESSION_ID]
 *        [--config-file F] [--config '<json>']
 *        [--mcp-config-file F]... [--mcp-config '<json>']...
 *        [--add-dir D]... [--skills-dir D]...
 *        [--agent X | --agent-file F]
 *        [--max-steps-per-turn N] [--max-retries-per-step N] [--max-ralph-iterations N]
 *        [-w WORKDIR]
 *        -p '<prompt>'
 *
 * Global options (kimi puts these BEFORE the subcommand or any options below);
 * we always run the implicit root command (no subcommand) so ordering is just
 * "all flags then prompt".
 */
export class KimiCommandBuilder {
  private args: string[] = [];
  private tempFiles: string[] = [];
  private useResumeMode = false;
  private resolvedWorkingDir?: string;

  async build(
    prompt: string,
    options?: KimiCommandBuilderOptions,
  ): Promise<BuildResult> {
    this.args = [];
    this.tempFiles = [];
    this.useResumeMode = false;
    this.resolvedWorkingDir = undefined;

    this.validateOptions(options);

    // 1. Print mode (mandatory for non-interactive use).
    if (options?.quiet) {
      this.args.push(CLI.FLAGS.QUIET);
    } else {
      this.args.push(CLI.FLAGS.PRINT);
      if (options?.outputFormat) {
        this.args.push(CLI.FLAGS.OUTPUT_FORMAT, options.outputFormat);
      }
      if (options?.inputFormat) {
        this.args.push(CLI.FLAGS.INPUT_FORMAT, options.inputFormat);
      }
      if (options?.finalOnly) {
        this.args.push(CLI.FLAGS.FINAL_MESSAGE_ONLY);
      }
    }

    // 2. Model — native -m flag.
    if (options?.model) {
      this.args.push(CLI.FLAGS.MODEL, options.model);
    }

    // 3. Thinking — native --thinking / --no-thinking flag.
    if (options?.thinking === true) {
      this.args.push(CLI.FLAGS.THINKING);
    } else if (options?.thinking === false) {
      this.args.push(CLI.FLAGS.NO_THINKING);
    }

    // 4. Approvals & plan mode.
    if (options?.yolo) {
      this.args.push(CLI.FLAGS.YOLO);
    } else if (options?.afk) {
      this.args.push(CLI.FLAGS.AFK);
    }
    if (options?.plan) {
      this.args.push(CLI.FLAGS.PLAN);
    }

    // 5. Working directory — pass via -w AND spawn cwd. The flag tells Kimi to
    //    treat that path as the agent's primary workspace; cwd ensures relative
    //    @paths in the prompt resolve correctly.
    this.resolvedWorkingDir = resolveWorkingDirectory({
      workingDir: options?.workingDir || options?.cd,
      prompt,
    });
    if (this.resolvedWorkingDir) {
      this.args.push(CLI.FLAGS.WORK_DIR, this.resolvedWorkingDir);
      Logger.debug(`Using --work-dir: ${this.resolvedWorkingDir}`);
    }

    // 6. Session resume.
    if (options?.kimiSessionId) {
      this.args.push(CLI.FLAGS.RESUME_SHORT, options.kimiSessionId);
      this.useResumeMode = true;
      Logger.debug(`Resume mode: -r ${options.kimiSessionId}`);
    } else if (options?.continueLatest) {
      this.args.push(CLI.FLAGS.CONTINUE);
      this.useResumeMode = true;
      Logger.debug("Resume mode: --continue (most recent session)");
    }

    // 7. Configuration.
    if (options?.configFile) {
      this.args.push(CLI.FLAGS.CONFIG_FILE, options.configFile);
    }

    const inlineConfig = this.normalizeConfig(options?.config);
    if (inlineConfig) {
      this.args.push(CLI.FLAGS.CONFIG, inlineConfig);
    }

    // 8. MCP configuration (both forms repeatable).
    if (options?.mcpConfigFile) {
      const files = Array.isArray(options.mcpConfigFile)
        ? options.mcpConfigFile
        : [options.mcpConfigFile];
      for (const f of files) this.args.push(CLI.FLAGS.MCP_CONFIG_FILE, f);
    }
    if (options?.mcpConfig) {
      const cfgs = Array.isArray(options.mcpConfig)
        ? options.mcpConfig
        : [options.mcpConfig];
      for (const c of cfgs) this.args.push(CLI.FLAGS.MCP_CONFIG, c);
    }

    // 9. Workspace extras.
    if (options?.addDirs && Array.isArray(options.addDirs)) {
      for (const d of options.addDirs) this.args.push(CLI.FLAGS.ADD_DIR, d);
    }
    if (options?.skillsDirs && Array.isArray(options.skillsDirs)) {
      for (const d of options.skillsDirs)
        this.args.push(CLI.FLAGS.SKILLS_DIR, d);
    }

    // 10. Agent spec.
    if (options?.agent) {
      this.args.push(CLI.FLAGS.AGENT, options.agent);
    }
    if (options?.agentFile) {
      this.args.push(CLI.FLAGS.AGENT_FILE, options.agentFile);
    }

    // 11. Loop control.
    if (typeof options?.maxStepsPerTurn === "number") {
      this.args.push(
        CLI.FLAGS.MAX_STEPS_PER_TURN,
        String(options.maxStepsPerTurn),
      );
    }
    if (typeof options?.maxRetriesPerStep === "number") {
      this.args.push(
        CLI.FLAGS.MAX_RETRIES_PER_STEP,
        String(options.maxRetriesPerStep),
      );
    }
    if (typeof options?.maxRalphIterations === "number") {
      this.args.push(
        CLI.FLAGS.MAX_RALPH_ITERATIONS,
        String(options.maxRalphIterations),
      );
    }

    // 12. Verbosity (rarely useful from MCP, but supported).
    if (options?.debug) this.args.push(CLI.FLAGS.DEBUG);
    if (options?.verbose) this.args.push(CLI.FLAGS.VERBOSE);

    // 13. Final prompt.
    return this.handlePrompt(prompt, options);
  }

  /**
   * --config accepts a TOML or JSON string. Object inputs are JSON-stringified.
   * String inputs pass through unchanged.
   */
  private normalizeConfig(
    config?: string | Record<string, any>,
  ): string | undefined {
    if (config === undefined || config === null) return undefined;
    if (typeof config === "string") return config;
    if (typeof config === "object" && Object.keys(config).length > 0) {
      return JSON.stringify(config);
    }
    return undefined;
  }

  private validateOptions(options?: KimiCommandBuilderOptions): void {
    if (options?.yolo && options?.afk) {
      Logger.warn("Both yolo and afk specified — using yolo (it implies afk).");
    }
    if (options?.kimiSessionId && options?.continueLatest) {
      throw new Error(
        "Cannot combine kimiSessionId (-r) with continueLatest (--continue).",
      );
    }
    if (options?.outputFormat && options?.quiet) {
      Logger.warn(
        "outputFormat is ignored when quiet=true (--quiet sets text format).",
      );
    }
    if (options?.inputFormat && !options?.outputFormat && !options?.quiet) {
      Logger.debug("--input-format requires --print (which we always set).");
    }
  }

  private handlePrompt(
    prompt: string,
    options?: KimiCommandBuilderOptions,
  ): BuildResult {
    let finalPrompt = prompt;

    if (options?.concisePrompt) {
      finalPrompt = `Please provide a focused, concise response without unnecessary elaboration. ${prompt}`;
    }

    // Kimi accepts prompt via -p, OR reads from stdin when -p is omitted (in --print mode).
    const MAX_COMMAND_LINE_LENGTH = 100000;
    const useStdin =
      options?.useStdinForLongPrompts !== false &&
      finalPrompt.length > MAX_COMMAND_LINE_LENGTH;

    if (useStdin) {
      Logger.debug(
        `Prompt is ${finalPrompt.length} chars — sending via stdin (no -p)`,
      );
      return {
        args: this.args,
        tempFiles: this.tempFiles,
        finalPrompt,
        useResume: this.useResumeMode,
        workingDir: this.resolvedWorkingDir,
        stdin: finalPrompt,
      };
    }

    this.args.push(CLI.FLAGS.PROMPT, finalPrompt);
    return {
      args: this.args,
      tempFiles: this.tempFiles,
      finalPrompt,
      useResume: this.useResumeMode,
      workingDir: this.resolvedWorkingDir,
    };
  }

  static cleanupTempFile(tempFile: string): void {
    try {
      unlinkSync(tempFile);
      Logger.debug(`Cleaned up temp file: ${tempFile}`);
    } catch (error) {
      Logger.warn(`Failed to cleanup temp file ${tempFile}:`, error);
    }
  }

  static writeTempFile(
    prefix: string,
    data: string,
    ext: string = "json",
  ): string {
    const name = `${prefix}-${randomBytes(8).toString("hex")}.${ext}`;
    const path = join(tmpdir(), name);
    writeFileSync(path, data, "utf8");
    return path;
  }
}
