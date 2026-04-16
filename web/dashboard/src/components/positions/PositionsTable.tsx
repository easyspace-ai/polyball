import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { TableVirtuoso } from 'react-virtuoso';
import { usePolymarketPositions } from '@/hooks/use-polymarket-positions.hooks';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { polymarketClient } from '@/services/polymarket-client';
import { GridBlock } from '@/components/layout/GridBlock';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, RefreshCw } from 'lucide-react';
import { PolymarketPositionRow } from './PolymarketPositionRow';
import { cn } from '@/lib/utils';

const TableComponent = (props: Record<string, any>) => (
  <Table {...props} />
);

const TableRowComponent = (props: Record<string, any>) => (
  <TableRow {...props} />
);

export const PositionsTableComponent = ({
  movable = true,
}: {
  movable?: boolean;
}) => {
  const { t } = useTranslation('positions');
  const { positions, isLoading, error, refresh } = usePolymarketPositions();
  const { marketInfo } = useMarketConfigContext();
  const isClientReady = polymarketClient.isReady();

  // 过滤当前市场的持仓（暂时显示所有持仓以便调试）
  const filteredPositions = useMemo(() => {
    return positions;
  }, [positions, marketInfo]);

  return (
    <GridBlock
      movable={movable}
      title={
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2">
            <span>{t('title')}</span>
            <Badge variant="secondary" className="font-mono">
              {filteredPositions.length}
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
      <div className="p-4 h-full overflow-auto">
        {!isClientReady && (
          <div className="text-sm text-muted-foreground mb-4 flex items-center gap-2 p-2">
            <div>请先在账号设置中配置并初始化客户端以查看持仓</div>
          </div>
        )}

        {error && isClientReady && (
          <div className="text-sm text-destructive mb-4 flex items-center gap-2 p-2">
            <div>错误: {error}</div>
          </div>
        )}

        {isLoading && filteredPositions.length === 0 ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : filteredPositions.length === 0 && !error ? (
          <div className="text-sm text-muted-foreground text-center py-8">
            {isClientReady ? '暂无持仓' : '请先初始化客户端'}
          </div>
        ) : (
          <TableVirtuoso
            data={filteredPositions}
            totalCount={filteredPositions.length}
            increaseViewportBy={{ top: 300, bottom: 300 }}
            components={{
              Table: TableComponent,
              TableRow: TableRowComponent,
            }}
            fixedHeaderContent={() => (
              <TableRow>
                <TableHead>结果</TableHead>
                <TableHead>数量</TableHead>
                <TableHead>均价</TableHead>
                <TableHead>价值</TableHead>
                <TableHead>回报</TableHead>
              </TableRow>
            )}
            itemContent={(_index, position) => (
              <PolymarketPositionRow 
                position={position} 
                marketInfo={marketInfo}
              />
            )}
          />
        )}
      </div>
    </GridBlock>
  );
};

