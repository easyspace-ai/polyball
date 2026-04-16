import cx from 'clsx';
import React, { useState, useEffect } from 'react';
import { FaTimes } from 'react-icons/fa';
import { Clock } from 'lucide-react';
import { OrderSide } from '@/lib/trading-types';
import type { ChaseManager } from '@/hooks/trade/use-chase.hooks';

// 格式化时间为 MM:SS
const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export const ChaseRow = ({ chase }: { chase: ChaseManager }) => {
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  const [price, setPrice] = useState<number>(0);

  useEffect(() => {
    if (chase.opts.duration && chase.opts.duration > 0) {
      const updateTime = () => {
        const remaining = chase.remainingTime;
        setRemainingTime(remaining);
        if (remaining !== null && remaining <= 0) {
          // 时间到了，自动停止
          chase.stop();
        }
      };
      updateTime();
      const interval = setInterval(updateTime, 1000);
      return () => clearInterval(interval);
    } else {
      setRemainingTime(null);
    }
  }, [chase]);

  // 安全地获取价格，定期更新
  useEffect(() => {
    const updatePrice = () => {
      try {
        const currentPrice = chase.price;
        setPrice(currentPrice);
      } catch (error) {
        // 如果获取价格失败，使用默认值 0
        setPrice(0);
      }
    };
    updatePrice();
    const interval = setInterval(updatePrice, 1000);
    return () => clearInterval(interval);
  }, [chase]);

  const symbolDisplay = chase.opts.tokenId 
    ? (chase.opts.tokenId === chase.opts.symbol ? '上涨' : '下跌')
    : chase.opts.symbol.replace(/\/.+/, '');

  return (
    <div className="flex items-center h-[20px] mb-1.5 last:mb-0">
      <div
        className={cx('h-full w-[4px]', {
          'bg-red-500': chase.opts.side === OrderSide.Sell,
          'bg-green-500': chase.opts.side === OrderSide.Buy,
        })}
      />
      <div className="font-bold ml-2 flex items-center text-xs">
        <span>{symbolDisplay}</span>
        {chase.opts.stalk && <span className="text-[10px] ml-1">[跟踪]</span>}
        {chase.opts.max === Infinity && !chase.opts.stalk && (
          <span className="text-[10px] ml-1">[无限]</span>
        )}
      </div>
      {remainingTime !== null && remainingTime > 0 && (
        <div className="ml-2 flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground whitespace-nowrap">剩余:</span>
          <div 
            className="px-2.5 py-1 rounded-md flex items-center gap-1.5 shadow-sm min-w-[60px] justify-center"
            style={{ backgroundColor: '#22c55e', color: '#ffffff' }}
          >
            <Clock className="w-3 h-3 flex-shrink-0" style={{ color: '#ffffff' }} />
            <span className="font-mono font-bold text-sm leading-none" style={{ color: '#ffffff' }}>
              {formatTime(remainingTime)}
            </span>
          </div>
        </div>
      )}
      <div className="flex-1 text-center font-mono font-bold animate-pulse text-xs">
        {price > 0 ? `${chase.opts.size} @ $${price.toFixed(4)}` : `${chase.opts.size} @ --`}
      </div>
      <div className="ml-auto">
        <span
          className="text-red-500 cursor-pointer hover:text-red-700"
          onClick={() => chase.stop()}
        >
          <FaTimes />
        </span>
      </div>
    </div>
  );
};

