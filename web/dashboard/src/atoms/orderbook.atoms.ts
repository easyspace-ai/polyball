import { atom } from 'jotai';
import { focusAtom } from 'jotai-optics';
import type { OrderBook } from '@/types/trading-types';
import { clone } from '@/lib/store.base';

export const orderBookAtom = atom<OrderBook>({ asks: [], bids: [] });

// 分别存储 UP (YES) 和 DOWN (NO) 的订单簿
export const yesOrderBookAtom = atom<OrderBook>({ asks: [], bids: [] });
export const noOrderBookAtom = atom<OrderBook>({ asks: [], bids: [] });

export const orderBookDisplayDollarAtom = atom(false);

export const orderBookPrecisionOptionsAtom = atom([
  { value: 0.0001, label: 0.0001 },
  { value: 0.001, label: 0.001 },
  { value: 0.01, label: 0.01 },
  { value: 0.1, label: 0.1 },
  { value: 1, label: 1 },
]);

export const orderBookPrecisitionOptionIdxAtom = atom(0);

export const orderBookPrecisionAtom = atom((get) => {
  const options = get(orderBookPrecisionOptionsAtom);
  const idx = get(orderBookPrecisitionOptionIdxAtom);
  return options[idx]?.value || 0.0001;
});

