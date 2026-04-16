import { useAtomValue } from 'jotai';
import React from 'react';
import { selectedSymbolAtom } from '@/atoms/trade.atoms';
import { selectedTimeframeAtom, timeframes } from '@/hooks/use-timeframe';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import {
  displayHOLCAtom,
  displayVolumeAtom,
} from '@/hooks/chart/use-ohlc';
import { Badge } from '@/components/ui/badge';

export const ChartOHLCComponent = () => {
  const symbol = useAtomValue(selectedSymbolAtom);
  const interval = useAtomValue(selectedTimeframeAtom);
  const { config } = useMarketConfigContext();

  const holc = useAtomValue(displayHOLCAtom);
  const volume = useAtomValue(displayVolumeAtom);

  const cryptoSymbol = config.symbol || 'BTC';
  const timeframeLabel = timeframes.find((i) => i.value === interval)?.label || interval;

  return (
    <div className="absolute top-2 left-3 z-10 flex items-center gap-2">
      <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
        <Badge variant="outline" className="font-mono">
          {cryptoSymbol}
        </Badge>
        <Badge variant="outline" className="font-mono">
          {timeframeLabel}
        </Badge>
        <span className="mx-1">·</span>
        <div className="flex items-center gap-1 text-xs">
          <span>O</span>
          <span className="text-muted-foreground/70">{holc.open}</span>
          <span>H</span>
          <span className="text-muted-foreground/70">{holc.high}</span>
          <span>L</span>
          <span className="text-muted-foreground/70">{holc.low}</span>
          <span>C</span>
          <span className="text-muted-foreground/70">{holc.close}</span>
          <span>V</span>
          <span className="text-muted-foreground/70">{volume.toFixed(2)}</span>
          <span className="text-muted-foreground/70">
            ({holc.close < holc.open ? '-' : '+'}
            {holc.percentage})
          </span>
        </div>
      </div>
    </div>
  );
};

