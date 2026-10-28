/**
 * Diagnostic mode.
 *
 * When on, the pre-submission guard runs every check and reports its verdict
 * but never authorises a click, so the detection and abort paths can be
 * exercised against a live site without placing a wager.
 *
 * Defaults to ON. The safe default matters more than the convenient one here:
 * a build that silently starts betting because a flag was missed is a much
 * worse failure than one that declines to bet until told to.
 */
let diagnosticMode = true;

export const isDiagnosticMode = (): boolean => diagnosticMode;

export const setDiagnosticMode = (on: boolean): void => {
  diagnosticMode = on;
  console.log(`[DIAG] diagnostic mode ${on ? 'ON — no bet will ever be submitted' : 'OFF — live submission enabled'}`);
};
