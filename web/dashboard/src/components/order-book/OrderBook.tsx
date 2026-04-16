import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import useResizeObserver from 'use-resize-observer';
import { RefreshCw } from 'lucide-react';
import {
  orderBookDisplayDollarAtom,
  orderBookPrecisionOptionsAtom,
  orderBookPrecisitionOptionIdxAtom,
} from '@/atoms/orderbook.atoms';
import { useOrderBook } from '@/hooks/use-order-book.hooks';
import { GridBlock } from '@/components/layout/GridBlock';
import { OrderBookTable } from './OrderBookTable';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useTradingContext } from '@/contexts/TradingContext';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { websocketService } from '@/services/websocket-service';
import { logsAtom, LogSeverity } from '@/hooks/use-logs.hooks';

export const OrderBookComponent = () => {
  const { t } = useTranslation('orderbook');
  useOrderBook();

  const container = useRef<HTMLDivElement | null>(null);
  const { height } = useResizeObserver({ ref: container });
  const rows = (height ? Math.floor(height / 18) : 30) - 1;

  const [displayDollar, setDisplayDollar] = useAtom(orderBookDisplayDollarAtom);
  const options = useAtomValue(orderBookPrecisionOptionsAtom);
  const [precisionIdx, setPrecisionIdx] = useAtom(orderBookPrecisitionOptionIdxAtom);
  const [isRefreshing, setIsRefreshing] = useState(false);
  
  const { exchange } = useTradingContext();
  const { marketInfo } = useMarketConfigContext();
  const log = useSetAtom(logsAtom);

  const currentPrecision = options[precisionIdx];

  const handleRefresh = async () => {
    if (!exchange || !marketInfo || isRefreshing) {
      return;
    }

    setIsRefreshing(true);
    log(`[ORDERBOOK] 手动刷新订单簿: ${marketInfo.slug}`, LogSeverity.Info);

    try {
      // 方法1: 如果 WebSocket 已连接，重新订阅
      if (websocketService.isConnectedAndSubscribed()) {
        log(`[ORDERBOOK] 刷新方法: 重新订阅 WebSocket`, LogSeverity.Info);
        websocketService.resubscribe();
      } else if ((exchange as any).retryOrderBookSubscription) {
        // 方法2: 使用 exchange 的重试方法
        log(`[ORDERBOOK] 刷新方法: 使用 Exchange 重试方法`, LogSeverity.Info);
        (exchange as any).retryOrderBookSubscription();
      } else {
        // 方法3: 重新启动 exchange
        log(`[ORDERBOOK] 刷新方法: 重新启动 Exchange`, LogSeverity.Info);
        await (exchange as any).start();
      }
      
      // 等待一下，让数据有时间更新
      setTimeout(() => {
        setIsRefreshing(false);
        log(`[ORDERBOOK] 刷新完成`, LogSeverity.Info);
      }, 1000);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : '未知错误';
      console.error('❌ Failed to refresh order book:', error);
      log(`[ORDERBOOK] 刷新失败: ${errorMsg}`, LogSeverity.Error);
      setIsRefreshing(false);
    }
  };

  return (
    <GridBlock
      title={
        <div className="flex items-center justify-between w-full">
          <span className="text-sm font-semibold">{t('title')}</span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0"
              onClick={handleRefresh}
              disabled={isRefreshing || !exchange || !marketInfo}
              title="刷新订单簿"
            >
              <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
            </Button>
            <Button
              variant={displayDollar ? "default" : "outline"}
              size="sm"
              className="h-6 w-6 p-0 font-mono"
              onClick={() => setDisplayDollar(!displayDollar)}
            >
              $
            </Button>
            <Select
              value={currentPrecision?.value.toString()}
              onValueChange={(value) => {
                const idx = options.findIndex((o) => o.value.toString() === value);
                if (idx >= 0) {
                  setPrecisionIdx(idx);
                }
              }}
            >
              <SelectTrigger className="h-6 w-16 text-xs font-mono">
                <SelectValue placeholder={t('labels.precision')} />
              </SelectTrigger>
              <SelectContent>
                {options.map((option, idx) => (
                  <SelectItem key={idx} value={option.value.toString()} className="font-mono">
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    >
      <div
        ref={container}
        className="h-full overflow-auto bg-muted/30"
      >
        <OrderBookTable rows={rows} />
      </div>
    </GridBlock>
  );
};

