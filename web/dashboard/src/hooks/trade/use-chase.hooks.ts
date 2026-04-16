import { proxy, useSnapshot } from '@iam4x/valtio';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useRef } from 'react';
import type { Order, StoreData } from '@/types/trading-types';
import {
  OrderTimeInForce,
  OrderType,
  OrderSide,
} from '@/types/trading-types';
import { adjust } from '@/utils/safe-math.utils';
import { fatFingerValueAtom } from '../../atoms/trade.atoms';
import { fatFingerError } from '../../utils/errors.utils';
import { genId } from '../../utils/id.utils';
import {
  addPreventClosePage,
  removePreventClosePage,
} from '../../utils/prevent-close.utils';
import { useTradingContext } from '../../contexts/TradingContext';
import { logsAtom } from '../use-logs.hooks';

export interface ChaseOpts {
  symbol: string;
  size: number;
  side: OrderSide;
  min: number;
  max: number;
  distance: number;
  reduceOnly?: boolean;
  stalk?: boolean;
  duration?: number; // 持续时间（秒），默认60秒
  tokenId?: string; // Polymarket token ID (yes/no)
}

type Chases = Array<{ id: string; chase: ChaseManager }>;
const chasesProxy = proxy<Chases>([]);

const priceK: Record<OrderSide, 'ask' | 'bid'> = {
  [OrderSide.Buy]: 'bid',
  [OrderSide.Sell]: 'ask',
};

export class ChaseManager {
  id: string;
  opts: ChaseOpts;
  exchange: any; // PolymarketExchange
  fatFinger: number;

  watchedOrderIds: string[] = [];
  isUpdatingOrders = false;

  minTicksDistance = 1;
  startTime: number = Date.now();
  durationTimer: NodeJS.Timeout | null = null;

  constructor(
    id: string,
    opts: ChaseOpts,
    exchange: any,
    fatFinger: number
  ) {
    this.id = id;
    this.opts = opts;
    this.exchange = exchange;
    this.fatFinger = fatFinger;
  }

  get price() {
    const market = this.exchange.store.markets.find(
      (m: any) => m.symbol === this.opts.symbol
    );

    const ticker = this.exchange.store.tickers.find(
      (t: any) => t.symbol === this.opts.symbol
    );

    if (!ticker || !market) {
      throw new Error(`No ticker/market found for ${this.opts.symbol}`);
    }

    const pPrice = market.precision.price;
    const sidePrice = ticker[priceK[this.opts.side]];

    if (!this.opts.stalk) {
      return adjust(
        this.opts.side === OrderSide.Buy
          ? sidePrice - pPrice * this.minTicksDistance
          : sidePrice + pPrice * this.minTicksDistance,
        pPrice
      );
    }

    const distanceInUsd = (sidePrice * this.opts.distance) / 100;

    return adjust(
      this.opts.side === OrderSide.Sell
        ? sidePrice + distanceInUsd
        : sidePrice - distanceInUsd,
      pPrice
    );
  }

  start = async () => {
    if (this.fatFinger && this.opts.size * this.price > this.fatFinger) {
      fatFingerError();
      this.handleChaseFinished();
      return false;
    }

    this.startTime = Date.now();
    this.watchedOrderIds = await this.tryPlaceOrder();

    if (this.watchedOrderIds.length > 0) {
      // 设置时间限制
      if (this.opts.duration && this.opts.duration > 0) {
        this.durationTimer = setTimeout(() => {
          this.handleChaseFinished();
        }, this.opts.duration * 1000);
      }
      // Subscribe to exchange updates
      // Note: This would need to be implemented in PolymarketExchange
      return true;
    }

    this.handleChaseFinished();
    return false;
  };

  tryPlaceOrder = async (tries = 1): Promise<string[]> => {
    if (tries > 10) return [];

    const orderIds = await this.exchange.placeOrder({
      symbol: this.opts.symbol,
      side: this.opts.side,
      type: OrderType.Limit,
      price: this.price,
      amount: this.opts.size,
      reduceOnly: this.opts.reduceOnly,
      timeInForce: OrderTimeInForce.PostOnly,
    });

    if (orderIds.length > 0) {
      return orderIds;
    }

    this.minTicksDistance += 1;
    return this.tryPlaceOrder(tries + 1);
  };

  onExchangeStoreUpdate = (update: StoreData) => {
    const orders = update.orders.filter((o: Order) =>
      this.watchedOrderIds.includes(o.id)
    );

    if (orders.length) {
      this.adjustOrders(orders);
    }

    if (!orders.length && !this.isUpdatingOrders) {
      this.handleChaseFinished();
    }
  };

  adjustOrders = async (orders: Order[]) => {
    if (this.isUpdatingOrders) return;
    this.isUpdatingOrders = true;

    const lastOrderPrice = orders[0].price;
    const tickerPrice = this.price;

    if (
      !this.opts.stalk &&
      ((this.opts.side === OrderSide.Buy && tickerPrice < lastOrderPrice) ||
        (this.opts.side === OrderSide.Sell && tickerPrice > lastOrderPrice))
    ) {
      this.isUpdatingOrders = false;
    } else if (
      tickerPrice !== lastOrderPrice &&
      tickerPrice > this.opts.min &&
      tickerPrice < this.opts.max
    ) {
      await this.exchange.cancelOrders(orders);
      this.watchedOrderIds = await this.tryPlaceOrder();
    }

    this.isUpdatingOrders = false;
  };

  stop = () => {
    if (this.durationTimer) {
      clearTimeout(this.durationTimer);
      this.durationTimer = null;
    }
    this.exchange.cancelOrders(
      this.exchange.store.orders.filter((o: Order) =>
        this.watchedOrderIds.includes(o.id)
      )
    );
    this.handleChaseFinished();
  };

  handleChaseFinished = () => {
    if (this.durationTimer) {
      clearTimeout(this.durationTimer);
      this.durationTimer = null;
    }
    const idx = chasesProxy.findIndex((c) => c.id === this.id);
    if (idx > -1) chasesProxy.splice(idx, 1);

    if (chasesProxy.length === 0) {
      removePreventClosePage();
    }
  };

  get remainingTime(): number | null {
    if (!this.opts.duration || this.opts.duration <= 0) {
      return null;
    }
    const elapsed = (Date.now() - this.startTime) / 1000;
    const remaining = this.opts.duration - elapsed;
    return Math.max(0, Math.floor(remaining));
  }
}

export const useChaseTrade = () => {
  const log = useSetAtom(logsAtom);
  const fatFinger = useAtomValue(fatFingerValueAtom);

  const { exchange } = useTradingContext();
  const chases = useSnapshot(chasesProxy);

  const startChase = async (opts: ChaseOpts) => {
    if (!exchange) {
      throw new Error('交易所未初始化');
    }

    // 验证必需字段
    if (!opts.side) {
      throw new Error('订单方向未设置');
    }
    if (!opts.size || opts.size <= 0) {
      throw new Error('订单数量无效');
    }
    if (!opts.symbol) {
      throw new Error('交易对未选择');
    }

    const chase = new ChaseManager(genId(), opts, exchange, fatFinger);
    chasesProxy.push({ id: chase.id, chase });

    const started = await chase.start();

    if (started) {
      addPreventClosePage();

      const sideText = opts.side === OrderSide.Buy ? 'BUY' : 'SELL';
      log(
        `[USER] Start CHASE ${sideText} ${opts.size} ${opts.symbol}`
      );
    }
  };

  return {
    startChase,
    chases: chases as Chases,
  };
};

