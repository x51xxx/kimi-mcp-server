import { z } from "zod";
import { UnifiedTool, StructuredToolResult } from "./registry.js";
import { executeCommand } from "../utils/commandExecutor.js";

const pingArgsSchema = z.object({
  prompt: z.string().default("").describe("Message to echo"),
});

export const pingTool: UnifiedTool = {
  name: "ping",
  description: "Echo",
  zodSchema: pingArgsSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  prompt: { description: "Echo test message with structured response." },
  category: "simple",
  execute: async (args) => (args.prompt || args.message || "Pong!") as string,
};

const helpArgsSchema = z.object({});

export const helpTool: UnifiedTool = {
  name: "Help",
  description: "Show Kimi CLI help output",
  zodSchema: helpArgsSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  prompt: { description: "Receive help information" },
  category: "simple",
  execute: async (_args, onProgress) => {
    return executeCommand("kimi", ["--help"], onProgress);
  },
};

const versionArgsSchema = z.object({});

export const versionTool: UnifiedTool = {
  name: "version",
  description: "Display version and system information",
  zodSchema: versionArgsSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: true,
  },
  outputSchema: {
    type: "object",
    properties: {
      kimiCli: { type: "string" },
      nodeJs: { type: "string" },
      platform: { type: "string" },
      mcpServer: { type: "string" },
    },
    required: ["nodeJs", "platform", "mcpServer"],
  },
  prompt: {
    description: "Get version information for Kimi CLI and MCP server",
  },
  category: "simple",
  execute: async (_args, onProgress) => {
    const nodeVersion = process.version;
    const platform = process.platform;
    const mcpServer = "@trishchuk/kimi-mcp-server v0.1.0";

    try {
      const kimiVersion = await executeCommand(
        "kimi",
        ["--version"],
        onProgress,
      );
      return {
        text: `**System Information:**
- Kimi CLI: ${kimiVersion.trim()}
- Node.js: ${nodeVersion}
- Platform: ${platform}
- MCP Server: ${mcpServer}`,
        structuredContent: {
          kimiCli: kimiVersion.trim(),
          nodeJs: nodeVersion,
          platform,
          mcpServer,
        },
      } as StructuredToolResult;
    } catch {
      return {
        text: `**System Information:**
- Kimi CLI: Not installed or not accessible
- Node.js: ${nodeVersion}
- Platform: ${platform}
- MCP Server: ${mcpServer}

*Note: Install Kimi CLI with: curl -LsSf https://code.kimi.com/install.sh | bash*`,
        structuredContent: {
          kimiCli: "not installed",
          nodeJs: nodeVersion,
          platform,
          mcpServer,
        },
      } as StructuredToolResult;
    }
  },
};
