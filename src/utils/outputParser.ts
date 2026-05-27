import { Logger } from "./logger.js";

export type ResponseMode = "clean" | "full";

export interface KimiAssistantMessage {
  role: "assistant";
  content: string;
  tool_calls?: Array<{
    type: "function";
    id: string;
    function: { name: string; arguments: string };
  }>;
}

export interface KimiToolMessage {
  role: "tool";
  tool_call_id: string;
  content: string;
}

export type KimiStreamMessage = KimiAssistantMessage | KimiToolMessage;

export interface KimiOutput {
  /** Final assistant text — what a clean-mode caller wants. */
  response: string;
  /** All assistant messages, in order. */
  assistantMessages: string[];
  /** All tool calls captured (only when output-format=stream-json). */
  toolCalls: Array<{ name: string; arguments: string; result?: string }>;
  rawStdout: string;
  rawStderr?: string;
  /** True when the parser successfully decoded stream-json. */
  parsedJson: boolean;
}

/**
 * Try to parse Kimi's `--output-format=stream-json` output (JSONL).
 * Falls back to treating stdout as plain text otherwise.
 */
export function parseKimiOutput(
  rawStdout: string,
  rawStderr?: string,
): KimiOutput {
  const trimmed = rawStdout.trim();
  if (!trimmed) {
    return {
      response: "",
      assistantMessages: [],
      toolCalls: [],
      rawStdout,
      rawStderr,
      parsedJson: false,
    };
  }

  // Heuristic: stream-json starts each line with `{"role":...}`.
  if (looksLikeStreamJson(trimmed)) {
    const parsed = parseStreamJson(trimmed);
    if (parsed) {
      Logger.kimiResponse(parsed.response);
      return { ...parsed, rawStdout, rawStderr, parsedJson: true };
    }
  }

  // Plain text from --output-format=text or --quiet
  Logger.kimiResponse(trimmed);
  return {
    response: trimmed,
    assistantMessages: [trimmed],
    toolCalls: [],
    rawStdout,
    rawStderr,
    parsedJson: false,
  };
}

function looksLikeStreamJson(s: string): boolean {
  const firstLine = s.split("\n", 1)[0].trim();
  if (!firstLine.startsWith("{") || !firstLine.endsWith("}")) return false;
  try {
    const obj = JSON.parse(firstLine);
    return obj && typeof obj === "object" && "role" in obj;
  } catch {
    return false;
  }
}

interface ParsedStream {
  response: string;
  assistantMessages: string[];
  toolCalls: Array<{ name: string; arguments: string; result?: string }>;
}

function parseStreamJson(s: string): ParsedStream | null {
  const lines = s.split("\n");
  const assistantMessages: string[] = [];
  const toolCalls: Array<{ name: string; arguments: string; result?: string }> =
    [];
  let lastAssistant = "";
  // tool_call_id -> index into toolCalls
  const toolCallIndex = new Map<string, number>();

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    let msg: KimiStreamMessage;
    try {
      msg = JSON.parse(t);
    } catch {
      continue;
    }

    if (msg.role === "assistant") {
      const content =
        typeof msg.content === "string"
          ? msg.content
          : Array.isArray((msg as any).content)
            ? (msg as any).content
                .filter((c: any) => c?.type === "text")
                .map((c: any) => c.text)
                .join("")
            : "";
      if (content) {
        assistantMessages.push(content);
        lastAssistant = content;
      }
      if (msg.tool_calls && Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          const idx =
            toolCalls.push({
              name: tc.function?.name || "unknown",
              arguments: tc.function?.arguments || "",
            }) - 1;
          if (tc.id) toolCallIndex.set(tc.id, idx);
        }
      }
    } else if (msg.role === "tool") {
      const idx = toolCallIndex.get(msg.tool_call_id);
      if (idx !== undefined) {
        toolCalls[idx].result =
          typeof msg.content === "string" ? msg.content : "";
      }
    }
  }

  if (assistantMessages.length === 0 && toolCalls.length === 0) return null;

  return {
    response: lastAssistant || assistantMessages.join("\n\n"),
    assistantMessages,
    toolCalls,
  };
}

export function formatKimiResponse(
  output: KimiOutput,
  includeMetadata: boolean = false,
): string {
  let formatted = "";
  if (includeMetadata && output.toolCalls.length > 0) {
    formatted += `**Tool Calls (${output.toolCalls.length}):**\n`;
    for (const tc of output.toolCalls) {
      formatted += `- \`${tc.name}\``;
      if (tc.arguments)
        formatted += `  args: \`${tc.arguments.substring(0, 120)}\``;
      formatted += "\n";
    }
    formatted += "\n";
  }
  formatted += output.response || "(empty response)";
  return formatted;
}

export function formatKimiResponseFull(output: KimiOutput): string {
  const stderr = output.rawStderr || "";
  const stdout = output.rawStdout || "";

  if (!stderr.trim() && !stdout.trim()) return "(empty response)";

  let formatted = "";

  if (output.toolCalls.length > 0) {
    formatted += `**Tool Calls:**\n`;
    for (const tc of output.toolCalls) {
      formatted += `- \`${tc.name}\` args: \`${tc.arguments.substring(0, 200)}\`\n`;
      if (tc.result) {
        formatted += `  result: \`${tc.result.substring(0, 200)}\`\n`;
      }
    }
    formatted += "\n";
  }

  if (output.assistantMessages.length > 1) {
    formatted += `**Assistant Messages:**\n`;
    output.assistantMessages.forEach((m, i) => {
      formatted += `\n--- Message ${i + 1} ---\n${m}\n`;
    });
    formatted += "\n";
  }

  if (stderr.trim()) {
    formatted += `**Execution Log (stderr):**\n\`\`\`\n${stderr.trim()}\n\`\`\`\n\n`;
  }

  formatted += `**Final Response:**\n${output.response || "(empty)"}`;
  return formatted;
}

export function formatKimiResponseForMCP(
  result: string,
  includeMetadata: boolean = false,
  stderr?: string,
  responseMode: ResponseMode = "clean",
): string {
  try {
    const parsed = parseKimiOutput(result, stderr);
    if (responseMode === "full") return formatKimiResponseFull(parsed);
    return formatKimiResponse(parsed, includeMetadata);
  } catch {
    if (responseMode === "full" && stderr?.trim()) {
      return `**Execution Log:**\n\`\`\`\n${stderr.trim()}\n\`\`\`\n\n**Final Response:**\n${result.trim() || "(empty)"}`;
    }
    return result.trim() || stderr?.trim() || result;
  }
}

export function extractCodeBlocks(text: string): string[] {
  const re = /```[\s\S]*?```/g;
  return text.match(re) || [];
}

export function extractDiffBlocks(text: string): string[] {
  const re = /```diff[\s\S]*?```/g;
  return text.match(re) || [];
}

export function isErrorResponse(output: KimiOutput | string): boolean {
  const keywords = [
    "error",
    "failed",
    "unable",
    "cannot",
    "authentication",
    "permission denied",
    "rate limit",
    "quota exceeded",
  ];
  const text =
    typeof output === "string"
      ? output.toLowerCase()
      : output.response.toLowerCase();
  return keywords.some((k) => text.includes(k));
}
