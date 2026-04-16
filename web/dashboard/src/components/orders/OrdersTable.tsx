import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { TableVirtuoso } from 'react-virtuoso';
import { usePolymarketOrders, type OpenOrder } from '@/hooks/use-polymarket-orders.hooks';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { polymarketClient } from '@/services/polymarket-client';
import { Button } from '@/components/ui/button';
import { GridBlock } from '@/components/layout/GridBlock';
import { Table, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { PolymarketOrderRow } from './PolymarketOrderRow';
import { cn } from '@/lib/utils';

const TableComponent = (props: Record<string, any>) => (
  <Table {...props} />
);

const TableRowComponent = (props: Record<string, any>) => (
  <TableRow {...props} />
);

export const OrdersComponent = () => {
  const { t } = useTranslation('orders');
  const { orders, isLoading, error, refresh, cancelOrder, cancelAllOrders } = usePolymarketOrders();
  const { marketInfo } = useMarketConfigContext();
  const isClientReady = polymarketClient.isReady();

  // 过滤当前市场的订单
  const filteredOrders = useMemo(() => {
    return orders;
  }, [orders, marketInfo]);

  const handleCancelAll = async () => {
    if (filteredOrders.length === 0) return;
    await cancelAllOrders();
  };

  return (
    <GridBlock
      title={
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2">
            <span>{t('title')}</span>
            <Badge variant="secondary" className="font-mono">
              {filteredOrders.length}
            </Badge>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={refresh}
            disabled={isLoading}
          >
            <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
          </Button>
        </div>
      }
    >
      <div className="p-4 h-full flex flex-col">
        {!isClientReady && (
          <div className="text-sm text-muted-foreground mb-4 flex items-center gap-2 p-2">
            <div>请先在账号设置中配置并初始化客户端以查看挂单</div>
          </div>
        )}

        {error && isClientReady && (
          <div className="text-sm text-destructive mb-4 flex items-center gap-2 p-2">
            <div>错误: {error}</div>
          </div>
        )}

        {isLoading && filteredOrders.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : filteredOrders.length === 0 && !error ? (
          <div className="text-sm text-muted-foreground text-center py-8">
            {isClientReady ? '暂无挂单' : '请先初始化客户端'}
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            <TableVirtuoso
              data={filteredOrders}
              totalCount={filteredOrders.length}
              increaseViewportBy={{ top: 300, bottom: 300 }}
              components={{
                Table: TableComponent,
                TableRow: TableRowComponent,
              }}
              fixedHeaderContent={() => (
                <TableRow>
                  <TableHead>方向</TableHead>
                  <TableHead>结果</TableHead>
                  <TableHead className="text-right">价格</TableHead>
                  <TableHead className="text-right">已成交</TableHead>
                  <TableHead className="text-right">总计</TableHead>
                  <TableHead>过期时间</TableHead>
                  <TableHead className="text-right"></TableHead>
                </TableRow>
              )}
              itemContent={(_index, order) => (
                <PolymarketOrderRow 
                  order={order} 
                  marketInfo={marketInfo}
                  onCancel={cancelOrder}
                />
              )}
            />
            {filteredOrders.length > 0 && (
              <div className="pt-4 border-t">
                <Button
                  variant="destructive"
                  size="sm"
                  className="w-full"
                  onClick={handleCancelAll}
                  disabled={isLoading}
                >
                  <X className="mr-2 h-4 w-4" />
                  {t('actions.cancelAll')}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </GridBlock>
  );
};

