export class MetricsCollector {
  private kimiInvocations = 0;

  incrementKimiInvocations(): void {
    this.kimiInvocations++;
  }

  getKimiInvocationsTotal(): number {
    return this.kimiInvocations;
  }

  resetForTesting(): void {
    this.kimiInvocations = 0;
  }

  getPrometheusMetrics(): string {
    return [
      '# HELP kimi_invocations_total Total number of Kimi CLI invocations',
      '# TYPE kimi_invocations_total counter',
      `kimi_invocations_total ${this.kimiInvocations}`,
      '',
    ].join('\n');
  }
}

export const metrics = new MetricsCollector();
