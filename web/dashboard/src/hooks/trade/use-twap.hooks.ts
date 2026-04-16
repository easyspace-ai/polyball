import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { random } from 'lodash';
import { useEffect, useRef } from 'react';
import type { OrderSide, PlaceOrderOpts } from '@/types/trading-types';
import { OrderType } from '@/types/trading-types';
import { tickersAtom } from '../../app-state';
import { fatFingerValueAtom } from '../../atoms/trade.atoms';
import { fatFingerError } from '../../utils/errors.utils';
import { genId } from '../../utils/id.utils';
import {
  addPreventClosePage,
  removePreventClosePage,
} from '../../utils/prevent-close.utils';
import { usePlaceOrders } from '../use-place-orders.hooks';
import { logsAtom } from '../use-logs.hooks';
import { useTradingContext } from '../../contexts/TradingContext';

export interface TWAPOpts {
  symbol: string;
  size: number;
  length: number;
  lotsCount: number;
  side: OrderSide;
  reduceOnly: boolean;
  randomness: number;
}

export enum TWAPStatus {
  Iddle = 'iddle',
  Running = 'running',
  Paused = 'paused',
  Ended = 'Ended',
}

export interface TWAPState {
  symbol: string;
  size: number;
  sizeExecuted: number;
  lots: number[];
  side: OrderSide;
  status: TWAPStatus;
  lotsCount: number;
  lotsExecuted: number;
  nextOrderAt: number;
}

class TWAPManager {
  state: TWAPState;

  private opts: TWAPOpts;
  private _timeoutId: NodeJS.Timeout | undefined;
  private _updateState: (state: TWAPState) => void;
  private _placeOrders: (orders: PlaceOrderOpts[]) => Promise<any>;

  constructor(
    opts: TWAPOpts,
    updateState: (state: TWAPState) => void,
    placeOrder: (orders: PlaceOrderOpts[]) => Promise<any>
  ) {
    this.opts = opts;

    this._updateState = updateState;
    this._placeOrders = placeOrder;

    const quotient = Math.floor(opts.lotsCount / 2);
    const remainder = opts.lotsCount % 2;

    const halfLots = Array(quotient).fill(opts.size / opts.lotsCount);
    const lots = halfLots.flatMap((lot) => {
      const rand = random(0, opts.randomness);
      const diff = Math.abs(lot * rand);

      const lotA = lot + diff;
      const lotB = lot - diff;

      return [lotA, lotB];
    });

    if (remainder > 0) {
      lots.push(opts.size / opts.lotsCount);
    }

    this.state = {
      symbol: this.opts.symbol,
      side: this.opts.side,
      size: this.opts.size,
      status: TWAPStatus.Iddle,
      lots,
      lotsCount: this.opts.lotsCount,
      sizeExecuted: 0,
      lotsExecuted: 0,
      nextOrderAt: 0,
    };
  }

  start = async () => {
    if (this.state.status === TWAPStatus.Iddle) {
      this.updateState({
        status: TWAPStatus.Running,
        nextOrderAt: Date.now(),
      });
    }

    const { order, orderFreq } = this.formatOrder();
    
    // 验证并调整拆分订单（使用默认配置值）
    // 注意：这里在类方法中，无法访问 React hooks，使用默认值
    const { orders: validatedOrders, warnings } = validateAndAdjustSplitOrders([order]);
    if (warnings.length > 0) {
      console.warn('TWAP 订单调整警告:', warnings);
    }
    
    if (validatedOrders.length === 0) {
      throw new Error('订单验证失败：订单金额过小');
    }
    
    await this._placeOrders(validatedOrders);

    this.updateState({ sizeExecuted: this.state.sizeExecuted + order.amount });

    const rand = random(-this.opts.randomness, this.opts.randomness);

    const wait = orderFreq * 60 * 1000;
    const waitWithJitter = wait + wait * rand;

    const nextOrderAt = Date.now() + waitWithJitter;
    const lotsExecuted = this.state.lotsExecuted + 1;

    if (this.state.lots.length === 0) {
      this.updateState({ status: TWAPStatus.Ended, lotsExecuted });
      return false;
    }

    this.updateState({ lotsExecuted, nextOrderAt });
    this._timeoutId = setTimeout(() => this.start(), waitWithJitter);

    return true;
  };

  pause = () => {
    if (this.state.status === TWAPStatus.Running) {
      this.updateState({ status: TWAPStatus.Paused });
      if (this._timeoutId) clearTimeout(this._timeoutId);
    }
  };

  resume = () => {
    if (this.state.status === TWAPStatus.Paused) {
      const nextOrderAt =
        this.state.nextOrderAt > Date.now()
          ? this.state.nextOrderAt
          : Date.now();

      this._timeoutId = setTimeout(
        () => this.start(),
        nextOrderAt - Date.now()
      );

      this.updateState({ status: TWAPStatus.Running });
    }
  };

  stop = () => {
    if (this.state.status !== TWAPStatus.Ended) {
      this.updateState({ status: TWAPStatus.Ended });
      if (this._timeoutId) clearTimeout(this._timeoutId);
    }
  };

  private formatOrder = () => {
    const lotSize = this.state.lots.shift();
    const orderFreq = this.opts.length / this.opts.lotsCount;

    if (!lotSize) {
      throw new Error('TWAP should be over by now...');
    }

    const order: PlaceOrderOpts = {
      symbol: this.opts.symbol,
      type: OrderType.Market,
      side: this.opts.side,
      amount: lotSize,
      reduceOnly: this.opts.reduceOnly,
    };

    return { order, orderFreq };
  };

  private updateState(state: Partial<TWAPState>) {
    this.state = { ...this.state, ...state };
    this._updateState(this.state);
  }
}

export const twapInstances = new Map<string, TWAPManager>();
export const twapsAtom = atom<Array<TWAPState & { id: string }>>([]);

export const useTwapTrade = () => {
  const tickers = useAtomValue(tickersAtom);
  const fatFinger = useAtomValue(fatFingerValueAtom);

  const placeOrders = usePlaceOrders();
  const log = useSetAtom(logsAtom);

  const [twaps, setTwaps] = useAtom(twapsAtom);

  const startTwap = async (opts: TWAPOpts) => {
    const ticker = tickers.find((t) => t.symbol === opts.symbol);
    const price = ticker ? ticker.last : 0;

    if (fatFinger && price * opts.size > fatFinger) {
      fatFingerError();
      return;
    }

    const newId = genId();
    const updateState = (state: TWAPState) => {
      setTwaps((t) =>
        t.map((t2) => (t2.id === newId ? { ...t2, ...state } : t2))
      );
    };

    const twap = new TWAPManager(opts, updateState, placeOrders);

    setTwaps((t) => [...t, { ...twap.state, id: newId }]);
    twapInstances.set(newId, twap);

    log(
      `[USER] Start TWAP ${opts.side.toUpperCase()} ${opts.size} ${opts.symbol}`
    );

    try {
      const started = await twap.start();

      if (started) {
        addPreventClosePage();
      }
    } catch {
      // do nothing, error would already be reported
    }
  };

  const pauseTwap = (twapId: string) => {
    const twap = twapInstances.get(twapId);
    if (twap) twap.pause();
  };

  const resumeTwap = (twapId: string) => {
    const twap = twapInstances.get(twapId);
    if (twap) twap.resume();
  };

  const stopTwap = (twapId: string) => {
    const twap = twapInstances.get(twapId);
    if (twap) {
      twap.stop();
      twapInstances.delete(twapId);

      setTwaps((t) => {
        const next = t.filter((t2) => t2.id !== twapId);
        if (next.length === 0) removePreventClosePage();
        return next;
      });
    }
  };

  const stopAll = () => {
    twapInstances.forEach((t) => t.stop());
    twapInstances.clear();
    setTwaps([]);
    removePreventClosePage();
  };

  return {
    twaps: twaps.filter((t) => t.status !== TWAPStatus.Ended),
    startTwap,
    pauseTwap,
    resumeTwap,
    stopTwap,
    stopAll,
  };
};

