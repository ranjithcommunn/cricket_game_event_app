/**
 * Diagnostic mode.
 *
 * When on, the pre-submission guard runs every check and reports its verdict
 * but never authorises a click, so the detection and abort paths can be
 * exercised against a live site without placing a wager.
 *
 * Defaults to OFF at the user's instruction: the app is expected to place
 * real bets again. Every check still runs and every decision is still logged —
 * only the refusal to click is lifted. The toggle remains so a run can be
 * made safe again without a code change.
 */
let diagnosticMode = false;

export const isDiagnosticMode = (): boolean => diagnosticMode;

export const setDiagnosticMode = (on: boolean): void => {
  diagnosticMode = on;
  console.log(`[DIAG] diagnostic mode ${on ? 'ON — no bet will ever be submitted' : 'OFF — live submission enabled'}`);
};
