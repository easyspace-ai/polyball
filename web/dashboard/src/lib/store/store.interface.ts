import type {
  LegacyBalance,
  LegacyMarket,
  LegacyOrder,
  LegacyPosition,
  LegacyTicker,
} from '../trading-types';

export type StoreDataLoaded = {
  balance: boolean;
  orders: boolean;
  markets: boolean;
  tickers: boolean;
  positions: boolean;
};

export type StoreOptions = {
  isHedged: boolean;
};

export type StoreData = {
  latency: number;
  balance: LegacyBalance;
  markets: LegacyMarket[];
  tickers: LegacyTicker[];
  orders: LegacyOrder[];
  positions: LegacyPosition[];
  loaded: StoreDataLoaded;
  options: StoreOptions;
};

export type Writable<T> =
  T extends Date | RegExp | ((...args: any[]) => any)
    ? T
    : T extends ReadonlyMap<infer K, infer V>
      ? Map<Writable<K>, Writable<V>>
      : T extends ReadonlySet<infer U>
        ? Set<Writable<U>>
        : T extends readonly unknown[]
          ? `${bigint}` extends `${any & keyof T}`
            ? { -readonly [K in keyof T]: Writable<T[K]> }
            : Array<Writable<T[number]>>
          : T extends Record<string, unknown>
            ? { -readonly [K in keyof T]: Writable<T[K]> }
            : T;

export type WritableStoreData = {
  latency: number;
  balance: Writable<LegacyBalance>;
  markets: Array<Writable<LegacyMarket>>;
  tickers: Array<Writable<LegacyTicker>>;
  orders: Array<Writable<LegacyOrder>>;
  positions: Array<Writable<LegacyPosition>>;
  loaded: Writable<StoreDataLoaded>;
  options: Writable<StoreOptions>;
};

export interface Store {
  latency: number;
  balance: LegacyBalance;
  markets: LegacyMarket[];
  tickers: LegacyTicker[];
  orders: LegacyOrder[];
  positions: LegacyPosition[];
  loaded: StoreDataLoaded;
  options: StoreOptions;

  update(changes: Partial<StoreData>): void;
  reset(): void;
  subscribe(cb: (data: StoreData) => void): () => void;

  addOrder(order: LegacyOrder): void;
  addOrUpdateOrder(order: LegacyOrder): void;
  addOrUpdateOrders(orders: LegacyOrder[]): void;
  updateOrder(order: Pick<LegacyOrder, 'id'>, changes: Partial<LegacyOrder>): void;
  removeOrder(order: Pick<LegacyOrder, 'id'>): void;
  removeOrders(orders: Array<Pick<LegacyOrder, 'id'>>): void;

  updatePosition(position: Pick<LegacyPosition, 'side' | 'symbol'>, changes: Partial<LegacyPosition>): void;
  updatePositions(updates: Array<[Pick<LegacyPosition, 'side' | 'symbol'>, Partial<LegacyPosition>]>): void;
  removePosition(position: Pick<LegacyPosition, 'side' | 'symbol'>): void;

  updateTicker(ticker: Pick<LegacyTicker, 'id'>, changes: Partial<LegacyTicker>): void;
  addOrUpdateTickers(tickers: LegacyTicker[]): void;

  updateMarket(market: Pick<LegacyMarket, 'id'>, changes: Partial<LegacyMarket>): void;

  setSetting(key: keyof StoreOptions, value: boolean): void;
}

