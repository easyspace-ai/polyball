import cx from 'clsx';
import React from 'react';
import { FaTimes } from 'react-icons/fa';
import { OrderSide } from '@/types/trading-types';
import type { ChaseManager } from '@/../hooks/trade/use-chase.hooks';

export const ChaseRow = ({ chase }: { chase: ChaseManager }) => {
  return (
    <div className="flex items-center h-[20px] mb-1.5 last:mb-0">
      <div
        className={cx('h-full w-[4px]', {
          'bg-red-500': chase.opts.side === OrderSide.Sell,
          'bg-green-500': chase.opts.side === OrderSide.Buy,
        })}
      />
      <div className="font-bold ml-2 flex items-center">
        <span>{chase.opts.symbol.replace(/\/.+/, '')}</span>
        {chase.opts.stalk && <span className="text-xs ml-1">[STALK]</span>}
        {chase.opts.max === Infinity && !chase.opts.stalk && (
          <span className="text-xs ml-1">[INFINITE]</span>
        )}
      </div>
      <div className="flex-1 text-center font-mono font-bold animate-pulse">
        {`${chase.opts.size} @ $${chase.price.toFixed(4)}`}
      </div>
      <div className="ml-auto">
        <span
          className="text-red-500 cursor-pointer"
          onClick={() => chase.stop()}
        >
          <FaTimes />
        </span>
      </div>
    </div>
  );
};

