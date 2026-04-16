import { useSetAtom } from 'jotai';
import type { PlaceOrderOpts } from '@/types/trading-types';
import { OrderType } from '@/types/trading-types';
import { logsAtom } from './use-logs.hooks';

export const useLogOrder = () => {
  const log = useSetAtom(logsAtom);

  return (order: PlaceOrderOpts) => {
    const side = order.side === 'buy' ? 'BUY' : 'SELL';
    const symbol = order.symbol;
    const price = order.type === OrderType.Market ? 'MARKET' : order.price;
    log(`[USER] Place order - ${side} ${symbol} ${order.amount} @ ${price}`);
  };
};

