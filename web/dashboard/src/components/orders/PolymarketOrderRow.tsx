import React from 'react';
import { X } from 'lucide-react';
import type { OpenOrder } from '@/hooks/use-polymarket-orders.hooks';
import type { MarketInfo } from '@/types/polymarket-types';
import { formatPriceAsCents } from '@/utils/price-formatter';
import { Button } from '@/components/ui/button';
import { TableCell } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface PolymarketOrderRowProps {
  order: OpenOrder;
  marketInfo: MarketInfo | null;
  onCancel: (orderId: string) => Promise<boolean>;
}

export const PolymarketOrderRow: React.FC<PolymarketOrderRowProps> = ({
  order,
  marketInfo,
  onCancel,
}) => {
  // 获取订单的方向显示
  const getSideText = () => {
    return order.side === 'BUY' || order.side === 'buy' ? '买入' : '卖出';
  };

  // 获取订单的结果显示
  const getOutcomeText = () => {
    if (order.outcome) {
      return order.outcome;
    }
    // 根据 asset_id 判断是 UP 还是 DOWN
    if (marketInfo) {
      if (order.asset_id === marketInfo.yesAssetId) {
        return 'Up';
      } else if (order.asset_id === marketInfo.noAssetId) {
        return 'Down';
      }
    }
    return order.asset_id?.substring(0, 8) || 'N/A';
  };

  // 计算已成交数量
  const getFilledSize = () => {
    const originalSize = parseFloat(order.original_size || '0');
    const matchedSize = parseFloat(order.size_matched || '0');
    return {
      filled: matchedSize,
      total: originalSize,
    };
  };

  // 计算总价值
  const getTotalValue = () => {
    const originalSize = parseFloat(order.original_size || '0');
    const price = parseFloat(order.price || '0');
    return originalSize * price;
  };

  // 获取过期时间显示
  const getExpirationText = () => {
    if (order.expiration === '0' || !order.expiration || order.expiration === 'Never') {
      return '直到取消';
    }
    try {
      const expDate = new Date(parseInt(order.expiration) * 1000);
      return expDate.toLocaleString('zh-CN', { 
        month: 'short', 
        day: 'numeric', 
        hour: '2-digit', 
        minute: '2-digit' 
      });
    } catch {
      return '直到取消';
    }
  };

  const handleCancel = async () => {
    await onCancel(order.id);
  };

  const filled = getFilledSize();
  const totalValue = getTotalValue();
  const outcomeText = getOutcomeText();
  const isBuy = order.side === 'BUY' || order.side === 'buy';
  const isUp = outcomeText === 'Up' || outcomeText === 'YES';

  return (
    <>
      <TableCell>
        <Badge variant={isBuy ? "default" : "destructive"}>
          {getSideText()}
        </Badge>
      </TableCell>
      <TableCell>
        <Badge variant={isUp ? "default" : "secondary"} className={cn(
          isUp ? "bg-green-500" : "bg-orange-500"
        )}>
          {outcomeText}
        </Badge>
      </TableCell>
      <TableCell className="font-mono text-sm text-right">
        {formatPriceAsCents(parseFloat(order.price || '0'))}¢
      </TableCell>
      <TableCell className="text-sm text-right">
        {filled.filled.toFixed(2)} / {filled.total.toFixed(2)}
      </TableCell>
      <TableCell className="font-mono text-sm text-right">
        ${totalValue.toFixed(2)}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">
        {getExpirationText()}
      </TableCell>
      <TableCell className="text-right">
        <Button
          variant="ghost"
          size="icon"
          onClick={handleCancel}
        >
          <X className="h-4 w-4" />
        </Button>
      </TableCell>
    </>
  );
};

