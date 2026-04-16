import React, { createContext, useContext, ReactNode } from 'react';
import { useMarketCycle, UseMarketCycleReturn } from '@/hooks/use-market-cycle';

const MarketConfigContext = createContext<UseMarketCycleReturn | null>(null);

export const MarketConfigProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const marketCycle = useMarketCycle();

  return (
    <MarketConfigContext.Provider value={marketCycle}>
      {children}
    </MarketConfigContext.Provider>
  );
};

export const useMarketConfigContext = (): UseMarketCycleReturn => {
  const context = useContext(MarketConfigContext);
  if (!context) {
    throw new Error('useMarketConfigContext must be used within MarketConfigProvider');
  }
  return context;
};

