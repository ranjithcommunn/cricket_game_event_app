export interface AutomationResult {
  success: boolean;
  message: string;
  /**
   * Structured payload for scripts that report findings rather than perform an
   * action. Optional so every existing call site keeps its contract.
   */
  data?: OpenBetsReport;
}

/**
 * What the page says about bets that are already placed.
 *
 * Phase 2 hinges on one distinction: an UNMATCHED bet can be cancelled through
 * the site's own control, a MATCHED one cannot be cancelled by anybody. Until
 * a real page is inspected we do not know which these sites produce, or
 * whether a cancel control is even rendered, so this first pass reports what
 * is actually on the page instead of assuming a shape.
 */
export interface OpenBetsReport {
  /** Containers that look like a list of placed bets. */
  candidates: Array<{
    selector: string;
    rowCount: number;
    sampleText: string;
  }>;
  /** Anything that looks like it cancels a bet. */
  cancelControls: Array<{
    selector: string;
    label: string;
    visible: boolean;
    disabled: boolean;
  }>;
  /** Occurrences of matched/unmatched wording anywhere on the page. */
  statusWords: Array<{ word: string; count: number; nearbyText: string }>;
  pageUrl: string;
}

export interface PageDebugMessage {
  source: 'cricket-page-debug';
  kind?: string;
  message?: string;
}

export interface AutomationMessage {
  source: 'cricket-signal-automation';
  requestId: string;
  success: boolean;
  message: string;
  /** Present only for the open-bets inspector. */
  data?: OpenBetsReport;
  // Set when the click script operates in native-tap mode — reports the
  // button's viewport-center in CSS px + the page's devicePixelRatio so the
  // RN side can compute absolute screen coordinates and dispatch a real
  // MotionEvent instead of a synthetic .click().
  nativeTapCoords?: { x: number; y: number; dpr: number };
}
