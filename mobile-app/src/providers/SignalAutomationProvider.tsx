import React from 'react';
import { useSignalAutomation } from '../hooks/useSignalAutomation';
import { useConnectivityGuard } from '../hooks/useConnectivityGuard';

const SignalAutomationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useSignalAutomation();
  // Mounted alongside the automation so connectivity is watched for the whole
  // session, not only while a bet screen happens to be open.
  useConnectivityGuard();
  return <>{children}</>;
};

export default SignalAutomationProvider;
