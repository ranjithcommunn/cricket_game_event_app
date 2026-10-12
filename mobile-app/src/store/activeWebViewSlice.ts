import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { TypeKey } from '../config/types';

interface ActiveWebViewState {
  activeType: TypeKey | null;
  activeUrl: string | null;
}

const initialState: ActiveWebViewState = {
  activeType: null,
  activeUrl: null,
};

const activeWebViewSlice = createSlice({
  name: 'activeWebView',
  initialState,
  reducers: {
    setActiveWebView(state, action: PayloadAction<{ type: TypeKey; url: string } | null>) {
      state.activeType = action.payload?.type ?? null;
      state.activeUrl = action.payload?.url ?? null;
    },
  },
});

export const { setActiveWebView } = activeWebViewSlice.actions;
export default activeWebViewSlice.reducer;
