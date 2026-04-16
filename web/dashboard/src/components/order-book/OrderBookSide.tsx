import React from 'react';
import { cn } from '@/lib/utils';

interface OrderBookOrder {
  price: number;
  amount: number;
  total: number;
}

export const OrderBookSide = ({
  side,
  orders,
  precision,
  max,
}: {
  side: 'bids' | 'asks';
  orders: OrderBookOrder[];
  precision: number;
  max: number;
}) => {
  const formatPrice = (price: number) => {
    return price.toFixed(Math.max(0, Math.abs(Math.log10(precision))));
  };

  const formatAmount = (amount: number) => {
    return amount.toFixed(2);
  };

  return (
    <div className="flex flex-col h-full">
      {orders.length > 0 ? (
        orders.map((order, idx) => {
          const width = (order.total / max) * 100;
          return (
            <div
              key={`${order.price}-${idx}`}
              className={cn(
                'relative grid grid-cols-3 gap-2 px-2 py-1 text-xs font-mono hover:bg-secondary/50 transition-colors',
                {
                  'text-red-500': side === 'asks',
                  'text-green-500': side === 'bids',
                }
              )}
            >
              {/* 深度条背景 */}
              <div
                className={cn(
                  'absolute inset-0 opacity-20',
                  {
                    'bg-red-500': side === 'asks',
                    'bg-green-500': side === 'bids',
                  }
                )}
                style={{ width: `${width}%`, right: side === 'asks' ? 0 : 'auto' }}
              />
              
              {/* 价格 */}
              <div className="relative z-10 text-right">
                {formatPrice(order.price)}
              </div>
              
              {/* 数量 */}
              <div className="relative z-10 text-right">
                {formatAmount(order.amount)}
              </div>
              
              {/* 总量 */}
              <div className="relative z-10 text-right">
                {formatAmount(order.total)}
              </div>
            </div>
          );
        })
      ) : (
        <div className="flex items-center justify-center h-full text-xs text-muted-foreground">
          暂无数据
        </div>
      )}
    </div>
  );
};

