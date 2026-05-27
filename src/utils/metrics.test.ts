import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import { MetricsCollector } from "./metrics.js";

describe("MetricsCollector", () => {
  let metrics: MetricsCollector;

  beforeEach(() => {
    metrics = new MetricsCollector();
  });

  it("starts at zero", () => {
    assert.strictEqual(metrics.getKimiInvocationsTotal(), 0);
  });

  it("increments the counter", () => {
    metrics.incrementKimiInvocations();
    assert.strictEqual(metrics.getKimiInvocationsTotal(), 1);

    metrics.incrementKimiInvocations();
    assert.strictEqual(metrics.getKimiInvocationsTotal(), 2);
  });

  it("resets for testing", () => {
    metrics.incrementKimiInvocations();
    metrics.resetForTesting();
    assert.strictEqual(metrics.getKimiInvocationsTotal(), 0);
  });

  it("returns valid Prometheus exposition format", () => {
    metrics.incrementKimiInvocations();
    metrics.incrementKimiInvocations();

    const output = metrics.getPrometheusMetrics();
    assert.ok(output.includes("# HELP kimi_invocations_total"));
    assert.ok(output.includes("# TYPE kimi_invocations_total counter"));
    assert.ok(output.includes("kimi_invocations_total 2"));
  });
});
