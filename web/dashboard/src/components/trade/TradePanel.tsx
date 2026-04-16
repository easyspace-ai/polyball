import { useAtom, useAtomValue } from 'jotai';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { loadedAtom } from '@/app-state';
import { selectedSymbolAtom, selectedTradeAtom } from '@/atoms/trade.atoms';
import { useTradeOptions } from '@/hooks/use-trade-options';
import { formatSlug } from '@/utils/slug-formatter';
import { GridBlock } from '@/components/layout/GridBlock';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Loader2 } from 'lucide-react';

import { ChaseTradeComponent } from './strategies/ChaseTrade';
import { ScaleSizeTradeComponent } from './strategies/ScaleSizeTrade';
import { ModernTradeComponent } from './strategies/ModernTrade';

export const TradeComponent = () => {
  const { t } = useTranslation('trading');
  const selectedSymbol = useAtomValue(selectedSymbolAtom);
  const loadedResources = useAtomValue(loadedAtom);
  const tradeOptions = useTradeOptions();

  // Allow UI to show even if balance is not loaded (for viewing purposes)
  // Balance is only needed for actual trading
  const loaded =
    loadedResources?.markets &&
    loadedResources?.tickers;

  const [selected, setSelected] = useAtom(selectedTradeAtom);

  return (
    <GridBlock
      title={
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2">
            <span>{t('title')}</span>
            <Badge variant="outline" className="font-mono">
              {formatSlug(selectedSymbol.replace(/:.+/, ''))}
            </Badge>
          </div>
        </div>
      }
    >
      {loaded ? (
        <div className="p-4">
          <Tabs value={selected} onValueChange={setSelected} className="w-full">
            <TabsList className="grid w-full grid-cols-3 mb-4">
              {tradeOptions.map((option) => (
                <TabsTrigger key={option.value} value={option.value} className="text-xs">
                  {option.label}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabsContent value="modern">
              <ModernTradeComponent />
            </TabsContent>
            <TabsContent value="scale_in_size">
              <ScaleSizeTradeComponent />
            </TabsContent>
            <TabsContent value="chase">
              <ChaseTradeComponent />
            </TabsContent>
          </Tabs>
        </div>
      ) : (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
    </GridBlock>
  );
};

