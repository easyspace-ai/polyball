import React from 'react';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { CryptoSymbol, PeriodVariant } from '@/lib/market-config';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export const MarketSelector: React.FC = () => {
  const { config, setConfig } = useMarketConfigContext();

  const handleSymbolChange = (symbol: CryptoSymbol) => {
    setConfig({
      ...config,
      symbol,
      customSlug: undefined, // 清除自定义 slug
    });
  };

  const handlePeriodChange = (period: PeriodVariant) => {
    setConfig({
      ...config,
      period,
      customSlug: undefined, // 清除自定义 slug
    });
  };

  return (
    <div className="flex items-center gap-2">
      {/* 币种 Tab：BTC/ETH/SOL/XRP */}
      <Tabs value={config.symbol} onValueChange={(value) => handleSymbolChange(value as CryptoSymbol)}>
        <TabsList>
          <TabsTrigger value="BTC">BTC</TabsTrigger>
          <TabsTrigger value="ETH">ETH</TabsTrigger>
          {/*<TabsTrigger value="SOL">SOL</TabsTrigger>*/}
          {/*<TabsTrigger value="XRP">XRP</TabsTrigger>*/}
        </TabsList>
      </Tabs>

      {/* 周期 Tab：5分钟/15分钟/1小时 */}
      <Tabs value={config.period} onValueChange={(value) => handlePeriodChange(value as PeriodVariant)}>
        <TabsList>
          <TabsTrigger value="5m">5m</TabsTrigger>
          <TabsTrigger value="15m">15m</TabsTrigger>
          <TabsTrigger value="1h">1h</TabsTrigger>
        </TabsList>
      </Tabs>
    </div>
  );
};

