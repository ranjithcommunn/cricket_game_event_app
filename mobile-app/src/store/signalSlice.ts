import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SignalEvent } from '../types';
import { AutomationResult } from '../automation/types';

interface SignalState {
  isConnected: boolean;
  lastSignal: SignalEvent | null;
  lastTriggerResult: AutomationResult | null;
  latencyMs: number | null;
}

const initialState: SignalState = {
  isConnected: false,
  lastSignal: null,
  lastTriggerResult: null,
  latencyMs: null,
};

const signalSlice = createSlice({
  name: 'signal',
  initialState,
  reducers: {
    setConnected(state, action: PayloadAction<boolean>) {
      state.isConnected = action.payload;
      if (!action.payload) state.latencyMs = null;
    },
    setLastSignal(state, action: PayloadAction<SignalEvent>) {
      state.lastSignal = action.payload;
    },
    setLastTriggerResult(state, action: PayloadAction<AutomationResult>) {
      state.lastTriggerResult = action.payload;
    },
    setLatencyMs(state, action: PayloadAction<number>) {
      state.latencyMs = action.payload;
    },
  },
});

export const { setConnected, setLastSignal, setLastTriggerResult, setLatencyMs } = signalSlice.actions;
export default signalSlice.reducer;
