import React from 'react';
import type { Position as PolymarketPosition } from '@/types/polymarket-types';
import type { MarketInfo } from '@/types/polymarket-types';
import { formatPriceAsCents } from '@/utils/price-formatter';
import { TableCell } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface PolymarketPositionRowProps {
  position: PolymarketPosition;
  marketInfo: MarketInfo | null;
}

export const PolymarketPositionRow: React.FC<PolymarketPositionRowProps> = ({
  position,
  marketInfo,
}) => {
  // 获取结果文本
  const getOutcomeText = () => {
    if (position.outcome) {
      const outcome = position.outcome.toUpperCase();
      if (outcome === 'YES' || outcome === 'UP') {
        return 'Up';
      } else if (outcome === 'NO' || outcome === 'DOWN') {
        return 'Down';
      }
      return position.outcome;
    }
    // 根据 tokenId 判断
    if (marketInfo) {
      if (position.tokenId === marketInfo.yesAssetId) {
        return 'Up';
      } else if (position.tokenId === marketInfo.noAssetId) {
        return 'Down';
      }
    }
    return 'N/A';
  };

  // 计算成本（初始价值）
  const getCost = () => {
    if (position.currentValue !== undefined && position.cashPnl !== undefined) {
      return position.currentValue - position.cashPnl;
    }
    return position.entryPrice * position.size;
  };

  // 获取当前价值
  const getCurrentValue = () => {
    if (position.currentValue !== undefined) {
      return position.currentValue;
    }
    return position.entryPrice * position.size;
  };

  // 获取盈亏
  const getReturn = () => {
    const cashPnl = position.cashPnl || 0;
    const percentPnl = position.percentPnl || 0;
    return {
      cash: cashPnl,
      percent: percentPnl,
    };
  };

  const outcomeText = getOutcomeText();
  const cost = getCost();
  const value = getCurrentValue();
  const returns = getReturn();

  const isUp = outcomeText === 'Up' || outcomeText === 'YES';
  const isPositive = returns.cash >= 0;

  return (
    <>
      <TableCell>
        <Badge variant={isUp ? "default" : "secondary"} className={cn(
          isUp ? "bg-green-500" : "bg-orange-500"
        )}>
          {outcomeText}
        </Badge>
      </TableCell>
      <TableCell className="font-mono text-sm">
        {position.size.toFixed(2)}
      </TableCell>
      <TableCell className="font-mono text-sm">
        {formatPriceAsCents(position.entryPrice)}¢
      </TableCell>
      <TableCell>
        <div className="font-mono font-semibold">
          ${value.toFixed(2)}
        </div>
        <div className="text-xs text-muted-foreground">
          成本 ${cost.toFixed(2)}
        </div>
      </TableCell>
      <TableCell>
        <span className={cn(
          "text-sm font-medium",
          isPositive ? "text-green-500" : "text-destructive"
        )}>
          {isPositive ? '+' : ''}${returns.cash.toFixed(2)} ({isPositive ? '+' : ''}{returns.percent.toFixed(2)}%)
        </span>
      </TableCell>
    </>
  );
};

