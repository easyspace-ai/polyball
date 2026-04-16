import { useAtom, useAtomValue } from 'jotai';
import React, { useRef } from 'react';
import { selectedSymbolAtom } from '@/atoms/trade.atoms';
import { useChart } from '@/hooks/chart/use-chart';
import { selectedTimeframeAtom, timeframes } from '@/hooks/use-timeframe';
import { formatSlug } from '@/utils/slug-formatter';
import { GridBlock } from '@/components/layout/GridBlock';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ChartOHLCComponent } from './ChartOHLCComponent';
import { cn } from '@/lib/utils';

export const ChartComponent = ({ movable = true }: { movable?: boolean }) => {
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  const symbol = useAtomValue(selectedSymbolAtom);
  const [interval, setInterval] = useAtom(selectedTimeframeAtom);

  const { candleSeries } = useChart({ container: chartContainerRef });

  return (
    <GridBlock
      movable={movable}
      title={
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2">
            <span className="font-semibold">Chart</span>
            <span className="font-mono text-sm text-muted-foreground">
              {formatSlug(symbol.replace(/:.+/, ''))}
            </span>
          </div>
          <Tabs value={interval} onValueChange={(value) => setInterval(value)}>
            <TabsList className="h-7">
              {timeframes.map((tf) => (
                <TabsTrigger
                  key={tf.value}
                  value={tf.value}
                  className="px-2 py-1 text-xs font-mono"
                >
                  {tf.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      }
    >
      <div className="w-full h-full flex flex-col select-none">
        <div className="flex-1 w-full h-full overflow-hidden relative">
          <ChartOHLCComponent />
          <div ref={chartContainerRef} className="w-full h-full" />
        </div>
      </div>
    </GridBlock>
  );
};

