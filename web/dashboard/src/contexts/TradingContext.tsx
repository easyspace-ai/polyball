import React, { createContext, useContext, ReactNode } from 'react';
import type { Exchange } from '@/lib/polymarket-exchange';
import { ConnectorContext } from '../hooks/use-exchange-connector.hooks';
import { useExchangeConnector } from '../hooks/use-exchange-connector.hooks';

export const TradingProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // 获取 exchange connector
  const connector = useExchangeConnector();
  
  // 通过 Context 提供 connector
  return (
    <ConnectorContext.Provider value={connector}>
      {children}
    </ConnectorContext.Provider>
  );
};

export const useTradingContext = () => {
  const context = useContext(ConnectorContext);
  if (!context) {
    return { exchange: null };
  }
  return { exchange: context };
};

