import React from 'react';
import { useSignalAutomation } from '../hooks/useSignalAutomation';

const SignalAutomationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useSignalAutomation();
  return <>{children}</>;
};

export default SignalAutomationProvider;
