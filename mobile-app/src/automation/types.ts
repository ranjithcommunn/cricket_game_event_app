export interface AutomationResult {
  success: boolean;
  message: string;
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
  // Set when the click script operates in native-tap mode — reports the
  // button's viewport-center in CSS px + the page's devicePixelRatio so the
  // RN side can compute absolute screen coordinates and dispatch a real
  // MotionEvent instead of a synthetic .click().
  nativeTapCoords?: { x: number; y: number; dpr: number };
}
