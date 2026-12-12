import { createContext, useContext } from 'react';

// The transfer context and its hook. They live apart from TransferProvider so that
// TransferContext.jsx exports only a component, which keeps fast refresh working.
export const TransferContext = createContext(null);

export function useTransfers() {
  const ctx = useContext(TransferContext);
  if (!ctx) throw new Error('useTransfers must be used within <TransferProvider>');
  return ctx;
}
