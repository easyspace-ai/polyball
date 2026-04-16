import type { StoreData, Order, Position, Ticker, Market } from '@/types/trading-types';

export interface Store {
  readonly latency: number;
  readonly balance: StoreData['balance'];
  readonly markets: Market[];
  readonly tickers: Ticker[];
  readonly orders: Order[];
  readonly positions: Position[];
  readonly loaded: StoreData['loaded'];
  readonly options: StoreData['options'];

  update(changes: Partial<StoreData>): void;
  reset(): void;
  subscribe(callback: (data: StoreData) => void): () => void;

  // Order methods
  addOrder(order: Order): void;
  updateOrder(order: Pick<Order, 'id'>, changes: Partial<Order>): void;
  removeOrder(order: Pick<Order, 'id'>): void;
  removeOrders(orders: Array<Pick<Order, 'id'>>): void;
  addOrUpdateOrder(order: Order): void;
  addOrUpdateOrders(orders: Order[]): void;

  // Position methods
  updatePosition(position: Pick<Position, 'side' | 'symbol'>, changes: Partial<Position>): void;
  updatePositions(updates: Array<[Pick<Position, 'side' | 'symbol'>, Partial<Position>]>): void;
  removePosition(position: Pick<Position, 'side' | 'symbol'>): void;

  // Ticker methods
  updateTicker(ticker: Pick<Ticker, 'id'>, changes: Partial<Ticker>): void;
  addOrUpdateTickers(tickers: Ticker[]): void;

  // Market methods
  updateMarket(market: Pick<Market, 'id'>, changes: Partial<Market>): void;

  // Settings
  setSetting(key: keyof StoreData['options'], value: boolean): void;
}

