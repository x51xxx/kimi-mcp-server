import { z } from "zod";
import { UnifiedTool } from "./registry.js";
import { executeCommandDetailed } from "../utils/commandExecutor.js";
import { executeKimiCLI } from "../utils/kimiExecutor.js";
import { MODELS } from "../constants.js";
import { Logger } from "../utils/logger.js";
import { resolveWorkingDirectory } from "../utils/workingDirResolver.js";

const reviewKimiArgsSchema = z.object({
  prompt: z
    .string()
    .optional()
    .describe("Custom review instructions or focus areas (optional)"),
  uncommitted: z
    .boolean()
    .optional()
    .describe("Review staged + unstaged + untracked changes (working tree)"),
  base: z
    .string()
    .optional()
    .describe(
      'Review changes against a specific base branch (e.g., "main", "develop")',
    ),
  commit: z
    .string()
    .optional()
    .describe("Review changes introduced by a specific commit SHA"),
  title: z
    .string()
    .optional()
    .describe("Optional title for the review summary"),
  model: z
    .string()
    .optional()
    .describe(
      `Optional model override. Known: ${Object.values(MODELS).join(", ")}. If omitted, uses your Kimi CLI default.`,
    ),
  thinking: z
    .boolean()
    .default(true)
    .describe("Enable thinking mode for deeper review (recommended)."),
  workingDir: z
    .string()
    .optional()
    .describe("Working directory to run the review in"),
  timeout: z
    .number()
    .optional()
    .describe("Maximum execution time in milliseconds"),
});

/**
 * Kimi CLI does not ship a native `review` subcommand. We collect the relevant diff
 * via git ourselves, embed it in a focused review prompt, and execute through the
 * standard print-mode pipeline.
 */
async function collectDiff(
  workingDir: string,
  opts: { uncommitted?: boolean; base?: string; commit?: string },
): Promise<string> {
  const args: string[] = [];
  if (opts.commit) {
    args.push("show", "--stat", "--patch", opts.commit);
  } else if (opts.base) {
    args.push("diff", `${opts.base}...HEAD`, "--stat", "--patch");
  } else if (opts.uncommitted) {
    // Combine staged + unstaged + untracked summary
    args.push("diff", "HEAD", "--stat", "--patch");
  } else {
    // Default: diff against tracked HEAD
    args.push("diff", "HEAD", "--stat", "--patch");
  }

  const result = await executeCommandDetailed("git", args, {
    cwd: workingDir,
    timeoutMs: 30000,
  });

  if (!result.ok) {
    throw new Error(result.stderr || `git ${args.join(" ")} failed`);
  }

  let untracked = "";
  if (opts.uncommitted) {
    const ls = await executeCommandDetailed(
      "git",
      ["ls-files", "--others", "--exclude-standard"],
      { cwd: workingDir, timeoutMs: 10000 },
    );
    if (ls.ok && ls.stdout.trim()) {
      untracked = `\n\n## Untracked files\n\n${ls.stdout.trim()}`;
    }
  }

  return result.stdout + untracked;
}

function buildReviewPrompt(
  diff: string,
  opts: { prompt?: string; base?: string; commit?: string; title?: string },
): string {
  const focus = opts.prompt ? `\n## Custom focus\n${opts.prompt}\n` : "";

  const scope = opts.commit
    ? `commit \`${opts.commit}\``
    : opts.base
      ? `branch diff vs \`${opts.base}\``
      : "working tree changes";

  return `# Code Review${opts.title ? `: ${opts.title}` : ""}

You are reviewing ${scope}. Focus on:
- correctness and edge cases
- security and input validation
- performance (when meaningful)
- readability, naming, comments
- test coverage and gaps

For each finding, output:
- **File:line** — short title
- Severity: critical | major | minor | nit
- One-paragraph explanation
- Suggested fix (code snippet when useful)

End with a brief summary section: ship / ship with fixes / block.
${focus}
## Diff
\`\`\`diff
${diff.length > 200000 ? diff.substring(0, 200000) + "\n\n[... truncated for context limits ...]" : diff}
\`\`\`
`;
}

export const reviewKimiTool: UnifiedTool = {
  name: "review-changes",
  description:
    "Run a code review against the current repository using Kimi (collects git diff + structured review prompt).",
  zodSchema: reviewKimiArgsSchema,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  prompt: {
    description:
      "Review uncommitted changes / branch diff / specific commit with Kimi",
  },
  category: "kimi",
  execute: async (args, onProgress) => {
    const {
      prompt,
      uncommitted,
      base,
      commit,
      title,
      model,
      thinking,
      workingDir,
      timeout,
    } = args;

    try {
      onProgress?.("Collecting git diff...");

      const resolvedDir =
        resolveWorkingDirectory({ workingDir: workingDir as string }) ||
        process.cwd();

      const diff = await collectDiff(resolvedDir, {
        uncommitted: uncommitted as boolean | undefined,
        base: base as string | undefined,
        commit: commit as string | undefined,
      });

      if (!diff.trim()) {
        return "✅ No changes to review.";
      }

      const reviewPrompt = buildReviewPrompt(diff, {
        prompt: prompt as string | undefined,
        base: base as string | undefined,
        commit: commit as string | undefined,
        title: title as string | undefined,
      });

      onProgress?.("Running Kimi review...");

      const response = await executeKimiCLI(
        reviewPrompt,
        {
          model: model as string | undefined,
          thinking: (thinking ?? true) as boolean,
          afk: true,
          finalOnly: true,
          workingDir: resolvedDir,
          timeoutMs: (timeout as number) || 600000,
        },
        onProgress,
      );

      const header = `## Code Review Results\n\n**Model:** ${model ?? "Kimi CLI default"}\n${
        base ? `**Base:** ${base}\n` : ""
      }${commit ? `**Commit:** ${commit}\n` : ""}${title ? `**Title:** ${title}\n` : ""}\n`;

      return header + response;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      Logger.error("Review failed:", error);

      if (
        errorMessage.includes("command not found") ||
        errorMessage.includes("not found")
      ) {
        if (errorMessage.toLowerCase().includes("kimi")) {
          return "❌ **Error**: Kimi CLI not found. Install: `curl -LsSf https://code.kimi.com/install.sh | bash`";
        }
        if (errorMessage.toLowerCase().includes("git")) {
          return "❌ **Error**: git not found. Install git and run inside a git repository.";
        }
      }

      if (
        errorMessage.includes("authentication") ||
        errorMessage.includes("unauthorized")
      ) {
        return "❌ **Authentication Failed**: Run `kimi` once and `/login` first";
      }

      return `❌ **Review Failed**: ${errorMessage}`;
    }
  },
};
