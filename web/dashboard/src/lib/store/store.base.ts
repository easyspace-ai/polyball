import type {
  LegacyBalance,
  LegacyMarket,
  LegacyOrder,
  LegacyPosition,
  LegacyTicker,
} from '../trading-types';
import { clone } from '../utils/clone';
import type { Store, StoreData, StoreDataLoaded, StoreOptions, Writable, WritableStoreData } from './store.interface';

export const defaultStore: StoreData = {
  latency: 0,
  balance: { used: 0, free: 0, total: 0, upnl: 0 },
  markets: [],
  tickers: [],
  orders: [],
  positions: [],
  loaded: {
    balance: false,
    orders: false,
    markets: false,
    tickers: false,
    positions: false,
  },
  options: {
    isHedged: false,
  },
};

export class DefaultStore implements Store {
  private listeners = new Set<(data: StoreData) => void>();
  private state: WritableStoreData = clone(defaultStore);

  get latency() {
    return this.state.latency;
  }

  get balance() {
    return this.state.balance;
  }

  get markets() {
    return this.state.markets;
  }

  get tickers() {
    return this.state.tickers;
  }

  get orders() {
    return this.state.orders;
  }

  get positions() {
    return this.state.positions;
  }

  get loaded() {
    return this.state.loaded;
  }

  get options() {
    return this.state.options;
  }

  update = (changes: Partial<StoreData>) => {
    Object.assign(this.state, changes);
    this.notify();
  };

  reset = () => {
    this.state = clone(defaultStore);
    this.notify();
  };

  subscribe = (cb: (data: StoreData) => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  removeOrders = (orders: Array<Pick<LegacyOrder, 'id'>>) => {
    orders.forEach((order) => {
      const idx = this.state.orders.findIndex((o) => o.id === order.id);
      if (idx > -1) this.state.orders.splice(idx, 1);
    });
    this.notify();
  };

  removeOrder = (order: Pick<LegacyOrder, 'id'>) => {
    const idx = this.state.orders.findIndex((o) => o.id === order.id);
    if (idx > -1) {
      this.state.orders.splice(idx, 1);
      this.notify();
    }
  };

  updateOrder = (order: Pick<LegacyOrder, 'id'>, changes: Partial<LegacyOrder>) => {
    const idx = this.state.orders.findIndex((o) => o.id === order.id);
    if (idx > -1) {
      this.updateInArray('orders', idx, changes);
      this.notify();
    }
  };

  addOrder = (order: LegacyOrder) => {
    this.state.orders.push(order);
    this.notify();
  };

  addOrUpdateOrder = (order: LegacyOrder) => {
    const idx = this.state.orders.findIndex((o) => o.id === order.id);
    if (idx > -1) {
      this.updateInArray('orders', idx, order);
    } else {
      this.state.orders.push(order);
    }
    this.notify();
  };

  addOrUpdateOrders = (orders: LegacyOrder[]) => {
    orders.forEach((order) => {
      const idx = this.state.orders.findIndex((o) => o.id === order.id);
      if (idx > -1) {
        this.updateInArray('orders', idx, order);
      } else {
        this.state.orders.push(order);
      }
    });
    this.notify();
  };

  removePosition = (position: Pick<LegacyPosition, 'side' | 'symbol'>) => {
    const idx = this.state.positions.findIndex(
      (p) => p.side === position.side && p.symbol === position.symbol
    );
    if (idx > -1) {
      this.state.positions.splice(idx, 1);
      this.notify();
    }
  };

  updatePosition = (
    position: Pick<LegacyPosition, 'side' | 'symbol'>,
    changes: Partial<LegacyPosition>
  ) => {
    const idx = this.state.positions.findIndex(
      (p) => p.side === position.side && p.symbol === position.symbol
    );
    if (idx > -1) {
      this.updateInArray('positions', idx, changes);
      this.notify();
    }
  };

  updatePositions = (
    updates: Array<[Pick<LegacyPosition, 'side' | 'symbol'>, Partial<LegacyPosition>]>
  ) => {
    const indexesChanges = updates.map(([position, changes]) => {
      const idx = this.state.positions.findIndex(
        (p) => p.side === position.side && p.symbol === position.symbol
      );
      return [idx, changes] as const;
    });

    if (indexesChanges.some(([idx]) => idx !== -1)) {
      indexesChanges.forEach(([idx, changes]) =>
        this.updateInArray('positions', idx, changes)
      );
      this.notify();
    }
  };

  updateTicker = (ticker: Pick<LegacyTicker, 'id'>, changes: Partial<LegacyTicker>) => {
    const idx = this.state.tickers.findIndex((t) => t.id === ticker.id);
    if (idx > -1) {
      this.updateInArray('tickers', idx, changes);
      this.notify();
    }
  };

  addOrUpdateTickers = (tickers: LegacyTicker[]) => {
    tickers.forEach((ticker) => {
      const idx = this.state.tickers.findIndex((o) => o.id === ticker.id);
      if (idx > -1) {
        this.updateInArray('tickers', idx, ticker);
      } else {
        this.state.tickers.push(ticker);
      }
    });
    this.notify();
  };

  updateMarket = (market: Pick<LegacyMarket, 'id'>, changes: Partial<LegacyMarket>) => {
    const idx = this.state.markets.findIndex((m) => m.id === market.id);
    if (idx > -1) {
      this.updateInArray('markets', idx, changes);
      this.notify();
    }
  };

  setSetting = (key: keyof StoreOptions, value: boolean) => {
    if (this.state.options[key] !== value) {
      this.state.options[key] = value;
      this.notify();
    }
  };

  private updateInArray = <
    K extends 'markets' | 'orders' | 'positions' | 'tickers',
  >(
    key: K,
    idx: number,
    changes: Partial<StoreData[K][number]>
  ) => {
    if (idx > -1 && key in this.state) {
      this.state[key][idx] = { ...this.state[key][idx], ...changes };
    }
  };

  private notify = () => {
    if (this.listeners.size > 0) {
      this.listeners.forEach((cb) => cb(this.state));
    }
  };
}

