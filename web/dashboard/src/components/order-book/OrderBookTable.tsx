import { useAtomValue } from 'jotai';
import React, { useEffect, useRef } from 'react';
import { yesOrderBookAtom, noOrderBookAtom, orderBookPrecisionAtom } from '@/atoms/orderbook.atoms';
import { OrderBookSide } from './OrderBookSide';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export const OrderBookTable = ({ rows }: { rows: number }) => {
  const yesOrderBook = useAtomValue(yesOrderBookAtom);
  const noOrderBook = useAtomValue(noOrderBookAtom);
  const precision = useAtomValue(orderBookPrecisionAtom);

  // 调试：检查订单簿数据
  React.useEffect(() => {
    console.log('📚 [OrderBookTable] Order book data:', {
      yesBids: yesOrderBook.bids.length,
      yesAsks: yesOrderBook.asks.length,
      noBids: noOrderBook.bids.length,
      noAsks: noOrderBook.asks.length,
    });
  }, [yesOrderBook, noOrderBook]);
  
  // 用于自动滚动到底部的 ref
  const yesAsksRef = useRef<HTMLDivElement>(null);
  const noAsksRef = useRef<HTMLDivElement>(null);

  // 计算每边显示的行数（上下各一半）
  const rowsPerSide = Math.floor(rows / 2);

  // 计算最大总量（用于显示深度条）
  const maxYes = Math.max(
    ...yesOrderBook.bids.map((o) => o.total),
    ...yesOrderBook.asks.map((o) => o.total),
    1
  );
  const maxNo = Math.max(
    ...noOrderBook.bids.map((o) => o.total),
    ...noOrderBook.asks.map((o) => o.total),
    1
  );

  // ASKS 已经按降序排序（最高价在前），直接取前 N 个
  // BIDS 已经按降序排序（最高价在前），直接取前 N 个
  const yesAsks = yesOrderBook.asks.slice(0, rowsPerSide);
  const yesBids = yesOrderBook.bids.slice(0, rowsPerSide);
  const noAsks = noOrderBook.asks.slice(0, rowsPerSide);
  const noBids = noOrderBook.bids.slice(0, rowsPerSide);

  // 当 ASKS 数据更新时，自动滚动到底部（显示最接近盘口的最低价格）
  useEffect(() => {
    if (yesAsksRef.current && yesAsks.length > 0) {
      yesAsksRef.current.scrollTop = yesAsksRef.current.scrollHeight;
    }
  }, [yesAsks]);

  useEffect(() => {
    if (noAsksRef.current && noAsks.length > 0) {
      noAsksRef.current.scrollTop = noAsksRef.current.scrollHeight;
    }
  }, [noAsks]);

  return (
    <div className="h-full flex flex-col">
      {/* 标题行 */}
      <div className="h-8 flex border-b">
        <div className="w-1/2 border-r flex items-center px-2">
          <Badge variant="default" className="bg-green-500">
            <TrendingUp className="w-3 h-3 mr-1" />
            UP (YES)
          </Badge>
        </div>
        <div className="w-1/2 flex items-center px-2">
          <Badge variant="destructive">
            <TrendingDown className="w-3 h-3 mr-1" />
            DOWN (NO)
          </Badge>
        </div>
      </div>

      {/* 内容区域 */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左边：UP (YES) */}
        <div className="w-1/2 border-r flex flex-col">
          {/* ASKS (卖单) - 在上 */}
          <div ref={yesAsksRef} className="flex-1 overflow-y-auto">
            <OrderBookSide
              side="asks"
              orders={yesAsks}
              precision={precision}
              max={maxYes}
            />
          </div>
          
          {/* BIDS (买单) - 在下 */}
          <div className="flex-1 overflow-y-auto border-t">
            <OrderBookSide
              side="bids"
              orders={yesBids}
              precision={precision}
              max={maxYes}
            />
          </div>
        </div>

        {/* 右边：DOWN (NO) */}
        <div className="w-1/2 flex flex-col">
          {/* ASKS (卖单) - 在上 */}
          <div ref={noAsksRef} className="flex-1 overflow-y-auto">
            <OrderBookSide
              side="asks"
              orders={noAsks}
              precision={precision}
              max={maxNo}
            />
          </div>
          
          {/* BIDS (买单) - 在下 */}
          <div className="flex-1 overflow-y-auto border-t">
            <OrderBookSide
              side="bids"
              orders={noBids}
              precision={precision}
              max={maxNo}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

