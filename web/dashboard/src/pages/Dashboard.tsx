import { useAtomValue, useSetAtom } from 'jotai';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Layouts } from 'react-grid-layout';
import { WidthProvider, Responsive } from 'react-grid-layout';
import { AppBlock } from '@/types/app.types';
import { layoutsAtom, hiddenBlocksAtom } from '@/app-settings';
import { TradingProvider } from '@/contexts/TradingContext';
import { GridBlock } from '@/components/layout/GridBlock';
import { TradingHeader } from '@/components/layout/TradingHeader';
import { MarketConfigDialog } from '@/components/market/MarketConfigDialog';
import { SettingsModal } from '@/components/settings/SettingsModal';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { selectedSymbolAtom } from '@/atoms/trade.atoms';

// Import actual components
import { ChartComponent } from '@/components/chart/ChartComponent';
import { PositionsTableComponent } from '@/components/positions/PositionsTable';
import { OrdersComponent } from '@/components/orders/OrdersTable';
import { TradeComponent } from '@/components/trade/TradePanel';
import { OrderBookComponent } from '@/components/order-book/OrderBook';
import { LogsComponent } from '@/components/logs/LogsComponent';

const ResponsiveGridLayout = WidthProvider(Responsive);

const blocks: Record<AppBlock, React.ComponentType> = {
  [AppBlock.Chart]: ChartComponent,
  [AppBlock.Positions]: PositionsTableComponent,
  [AppBlock.Orders]: OrdersComponent,
  [AppBlock.Trade]: TradeComponent,
  [AppBlock.OrderBook]: OrderBookComponent,
  [AppBlock.Logs]: LogsComponent,
  [AppBlock.Account]: () => null,
  [AppBlock.Tickers]: () => null,
  [AppBlock.TickerInfo]: () => null,
  [AppBlock.News]: () => null,
};

const DashboardContent = () => {
  const { t } = useTranslation('common');
  const { marketInfo, isLoading } = useMarketConfigContext();
  const setLayouts = useSetAtom(layoutsAtom);
  const hiddenBlocks = useAtomValue(hiddenBlocksAtom);
  const layouts = useAtomValue(layoutsAtom);
  const setSelectedSymbol = useSetAtom(selectedSymbolAtom);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showConfigDialog, setShowConfigDialog] = useState(false);
  
  // 当市场信息变化时，更新选中的symbol
  useEffect(() => {
    if (marketInfo) {
      setSelectedSymbol(marketInfo.slug);
    }
  }, [marketInfo, setSelectedSymbol]);

  const withoutHidden = useMemo(
    () => ({
      lg: layouts.lg.filter((l) => !hiddenBlocks.includes(l.i as AppBlock)),
      xs: layouts.xs.filter((l) => !hiddenBlocks.includes(l.i as AppBlock)),
    }),
    [hiddenBlocks, layouts.lg, layouts.xs]
  );

  const updateLayouts = useCallback(
    (update: Layouts) => {
      const lg = [...update.lg];
      const xs = [...update.xs];

      if (hiddenBlocks.length > 0) {
        lg.push(
          ...layouts.lg.filter((l) => hiddenBlocks.includes(l.i as AppBlock))
        );
        xs.push(
          ...layouts.xs.filter((l) => hiddenBlocks.includes(l.i as AppBlock))
        );
      }

      const lgHasChanged = layouts.lg.some((l) => {
        const updated = lg.find((u) => u.i === l.i);
        return (
          updated &&
          (updated.h !== l.h ||
            updated.w !== l.w ||
            updated.x !== l.x ||
            updated.y !== l.y)
        );
      });

      const xsHasChanged = layouts.xs.some((l) => {
        const updated = xs.find((u) => u.i === l.i);
        return (
          updated &&
          (updated.h !== l.h ||
            updated.w !== l.w ||
            updated.x !== l.x ||
            updated.y !== l.y)
        );
      });

      if (lgHasChanged || xsHasChanged) {
        setLayouts({ lg, xs });
      }
    },
    [hiddenBlocks, layouts.lg, layouts.xs, setLayouts]
  );

  // 移除空状态页面，直接显示主界面（默认使用 BTC 15m）

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <TradingHeader onSettingsClick={() => setSettingsOpen(true)} />
      <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
      <div className="flex-1 p-2">
        <ResponsiveGridLayout
          draggableHandle=".draggable"
          layouts={withoutHidden}
          breakpoints={{ xs: 0, lg: 1750 }}
          cols={{ xs: 20, lg: 20 }}
          rowHeight={52}
          margin={{ xs: [2, 2], lg: [2, 2] }}
          onLayoutChange={(_, update) => updateLayouts(update)}
        >
          {Object.entries(blocks)
            .filter(([key]) => {
              const block = key as AppBlock;
              return !hiddenBlocks.includes(block) && 
                     block !== AppBlock.Account && 
                     block !== AppBlock.News &&
                     block !== AppBlock.Tickers &&
                     block !== AppBlock.TickerInfo;
            })
            .map(([key, Component]) => (
              <div key={key}>
                <Component />
              </div>
            ))}
        </ResponsiveGridLayout>
      </div>
      <MarketConfigDialog open={showConfigDialog} onOpenChange={setShowConfigDialog} />
    </div>
  );
};

const Dashboard = () => {
  return (
    <TradingProvider>
      <DashboardContent />
    </TradingProvider>
  );
};

export default Dashboard;

