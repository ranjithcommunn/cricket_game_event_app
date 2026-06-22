import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SignalEvent } from '../types';
import { AutomationResult } from '../automation/types';

interface SignalState {
  isConnected: boolean;
  lastSignal: SignalEvent | null;
  lastTriggerResult: AutomationResult | null;
}

const initialState: SignalState = {
  isConnected: false,
  lastSignal: null,
  lastTriggerResult: null,
};

const signalSlice = createSlice({
  name: 'signal',
  initialState,
  reducers: {
    setConnected(state, action: PayloadAction<boolean>) {
      state.isConnected = action.payload;
    },
    setLastSignal(state, action: PayloadAction<SignalEvent>) {
      state.lastSignal = action.payload;
    },
    setLastTriggerResult(state, action: PayloadAction<AutomationResult>) {
      state.lastTriggerResult = action.payload;
    },
  },
});

export const { setConnected, setLastSignal, setLastTriggerResult } = signalSlice.actions;
export default signalSlice.reducer;
