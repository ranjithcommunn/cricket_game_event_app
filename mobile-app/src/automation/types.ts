export interface AutomationResult {
  success: boolean;
  message: string;
}

export interface AutomationMessage {
  source: 'cricket-signal-automation';
  requestId: string;
  success: boolean;
  message: string;
}
