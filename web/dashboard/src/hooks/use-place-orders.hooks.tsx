import { useAtomValue } from 'jotai';
import type { PlaceOrderOpts } from '@/types/trading-types';
import { fatFingerValueAtom } from '../atoms/trade.atoms';
import { fatFingerError } from '../utils/errors.utils';
import { useTradingContext } from '../contexts/TradingContext';
import { useLogOrder } from './use-log-order.hooks';
import { useGetTickerPrice } from './use-ticker-price.hooks';
import { soundAtom } from '@/atoms/app.atoms';
import { playOrderPlacedSound } from '@/utils/sounds';

export const usePlaceOrders = () => {
  const getTickerPrice = useGetTickerPrice();
  const { exchange } = useTradingContext();
  const logOrder = useLogOrder();
  const fatFinger = useAtomValue(fatFingerValueAtom);
  const soundEnabled = useAtomValue(soundAtom);

  return async (
    input: Array<Omit<PlaceOrderOpts, 'price'> & { price?: number }>
  ) => {
    if (!exchange?.placeOrders) {
      return [];
    }

    const orders = input.map((opts) => {
      const price = opts.price || getTickerPrice(opts.symbol, opts.side);
      return { ...opts, price };
    });

    const totalSize = orders.reduce(
      (acc, order) => acc + (order.price || 0) * order.amount,
      0
    );

    if (fatFinger && totalSize > fatFinger) {
      fatFingerError();
      return [];
    }

    orders.forEach(logOrder);
    const orderIds = await exchange.placeOrders(orders);

    // 播放下单声音
    if (soundEnabled && orderIds.length > 0) {
      playOrderPlacedSound();
    }

    return orderIds;
  };
};

