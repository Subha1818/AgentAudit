export interface EvaluateEventResult {
  riskScore: number;
}

/**
 * Stub event risk evaluation — will be implemented with detection rules in a later step.
 */
export async function evaluateEvent(
  event: unknown,
  run: unknown
): Promise<EvaluateEventResult> {
  void event;
  void run;
  return { riskScore: 0 };
}
