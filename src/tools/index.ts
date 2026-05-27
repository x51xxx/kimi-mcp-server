import { toolRegistry } from "./registry.js";
import { askKimiTool } from "./ask-kimi.tool.js";
import { batchKimiTool } from "./batch-kimi.tool.js";
import { reviewKimiTool } from "./review-kimi.tool.js";
import { brainstormTool } from "./brainstorm.tool.js";
import { listSessionsTool } from "./list-sessions.tool.js";
import { healthTool } from "./health.tool.js";
import { pingTool, helpTool, versionTool } from "./simple-tools.js";
import { bgKimiTool } from "./bg-kimi.tool.js";
import { planKimiTool } from "./plan-kimi.tool.js";
import { digestKimiTool } from "./digest-kimi.tool.js";
import { delegateKimiTool } from "./delegate-kimi.tool.js";
import { metricsTool } from "./metrics.tool.js";

toolRegistry.push(
  askKimiTool,
  batchKimiTool,
  reviewKimiTool,
  brainstormTool,
  bgKimiTool,
  planKimiTool,
  digestKimiTool,
  delegateKimiTool,
  listSessionsTool,
  healthTool,
  pingTool,
  helpTool,
  versionTool,
  metricsTool,
);

export * from "./registry.js";
