// 交易通用类型定义（适配层）
// 将传统交易所类型适配为 Polymarket 类型

import type { MarketInfo, TokenPrice, Position as PolymarketPosition, OrderType as PolymarketOrderType, Side as PolymarketSide } from './polymarket-types';

// Writable type helper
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

// 传统交易所类型（用于兼容现有组件）
export enum OrderStatus {
  Open = 'open',
  Closed = 'closed',
  Canceled = 'canceled',
}

export enum OrderType {
  Market = 'market',
  Limit = 'limit',
  StopLoss = 'stop_market',
  TakeProfit = 'take_profit_market',
  TrailingStopLoss = 'trailing_stop_market',
}

export enum OrderTimeInForce {
  GTC = 'GTC', // Good Till Cancel
  IOC = 'IOC', // Immediate Or Cancel
  FOK = 'FOK', // Fill Or Kill
  GTD = 'GTD', // Good Till Date
  PostOnly = 'PostOnly', // Post Only
}

export enum OrderSide {
  Buy = 'buy',
  Sell = 'sell',
}

export enum PositionSide {
  Long = 'long',
  Short = 'short',
}

export type Timeframe =
  | '1d'
  | '1h'
  | '1m'
  | '1w'
  | '2h'
  | '3m'
  | '4h'
  | '5m'
  | '6h'
  | '12h'
  | '15m'
  | '30m';

export type Candle = {
  readonly timestamp: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
};

export type Balance = {
  readonly used: number;
  readonly free: number;
  readonly total: number;
  readonly upnl: number;
};

export type Market = {
  readonly id: string;
  readonly symbol: string; // slug for Polymarket
  readonly base: string;
  readonly quote: string;
  readonly active: boolean;
  readonly precision: {
    readonly amount: number;
    readonly price: number;
  };
  readonly limits: {
    readonly amount: {
      readonly min: number;
      readonly max: number;
    };
    readonly leverage: {
      readonly min: number;
      readonly max: number;
    };
  };
};

export type Ticker = {
  readonly id: string;
  readonly symbol: string; // slug for Polymarket
  readonly bid: number;
  readonly ask: number;
  readonly last: number;
  readonly mark: number;
  readonly index: number;
  readonly percentage: number;
  readonly openInterest: number;
  readonly fundingRate: number;
  readonly volume: number;
  readonly quoteVolume: number;
};

export type Order = {
  readonly id: string;
  readonly parentId?: string;
  readonly status: OrderStatus;
  readonly symbol: string; // slug for Polymarket
  readonly type: OrderType;
  readonly side: OrderSide;
  readonly price: number;
  readonly amount: number;
  readonly filled: number;
  readonly remaining: number;
  readonly reduceOnly: boolean;
  readonly tokenId?: string; // Polymarket token ID
};

export type Position = {
  readonly symbol: string; // slug for Polymarket
  readonly side: PositionSide; // long/short -> yes/no
  readonly entryPrice: number;
  readonly notional: number;
  readonly leverage: number;
  readonly unrealizedPnl: number;
  readonly contracts: number;
  readonly liquidationPrice: number;
  readonly tokenId?: string; // Polymarket token ID
  readonly outcome?: string; // yes/no for Polymarket
};

export type PlaceOrderOpts = {
  readonly symbol: string; // slug
  readonly type: OrderType;
  readonly side: OrderSide;
  readonly amount: number;
  readonly price?: number;
  readonly stopLoss?: number;
  readonly takeProfit?: number;
  readonly reduceOnly?: boolean;
  readonly timeInForce?: string;
  readonly tokenId?: string; // Polymarket token ID (yesAssetId or noAssetId)
};

export type UpdateOrderOpts = {
  readonly order: Order;
  readonly update: { readonly amount: number } | { readonly price: number };
};

export type OHLCVOptions = {
  readonly symbol: string;
  readonly interval: Timeframe;
  readonly from?: number;
  readonly to?: number;
  readonly limit?: number;
};

export type OrderBook = {
  bids: Array<{ price: number; amount: number; total: number }>;
  asks: Array<{ price: number; amount: number; total: number }>;
};

export type StoreDataLoaded = {
  readonly balance: boolean;
  readonly orders: boolean;
  readonly markets: boolean;
  readonly tickers: boolean;
  readonly positions: boolean;
};

export type StoreOptions = {
  readonly isHedged: boolean;
};

export type StoreData = {
  readonly latency: number;
  readonly balance: Balance;
  readonly markets: Market[];
  readonly tickers: Ticker[];
  readonly orders: Order[];
  readonly positions: Position[];
  readonly loaded: StoreDataLoaded;
  readonly options: StoreOptions;
};

export type OrderFillEvent = {
  readonly side: OrderSide;
  readonly amount: number;
  readonly price: number;
  readonly symbol: string;
  readonly orderId: string;
};

// 类型转换工具函数
export function convertPolymarketSideToOrderSide(side: PolymarketSide): OrderSide {
  return side === PolymarketSide.BUY ? OrderSide.Buy : OrderSide.Sell;
}

export function convertOrderSideToPolymarketSide(side: OrderSide): PolymarketSide {
  return side === OrderSide.Buy ? PolymarketSide.BUY : PolymarketSide.SELL;
}

export function convertPolymarketOrderTypeToOrderType(orderType: PolymarketOrderType): OrderType {
  // Polymarket 只有 GTC/GTD/FOK/FAK，映射到 Limit/Market
  switch (orderType) {
    case PolymarketOrderType.FOK:
    case PolymarketOrderType.FAK:
      return OrderType.Market;
    case PolymarketOrderType.GTC:
    case PolymarketOrderType.GTD:
    default:
      return OrderType.Limit;
  }
}

export function convertOrderTypeToPolymarketOrderType(orderType: OrderType): PolymarketOrderType {
  switch (orderType) {
    case OrderType.Market:
      return PolymarketOrderType.FAK; // Fill-And-Kill for market orders
    case OrderType.Limit:
    default:
      return PolymarketOrderType.GTC; // Good-Til-Cancelled for limit orders
  }
}

export function convertTokenPriceToTicker(
  tokenPrice: TokenPrice,
  symbol: string,
  tokenId: string
): Ticker {
  return {
    id: tokenId,
    symbol,
    bid: tokenPrice.bestBid,
    ask: tokenPrice.bestAsk,
    last: (tokenPrice.bestBid + tokenPrice.bestAsk) / 2,
    mark: (tokenPrice.bestBid + tokenPrice.bestAsk) / 2,
    index: (tokenPrice.bestBid + tokenPrice.bestAsk) / 2,
    percentage: 0,
    openInterest: 0,
    fundingRate: 0,
    volume: 0,
    quoteVolume: 0,
  };
}

export function convertMarketInfoToMarket(marketInfo: MarketInfo): Market {
  return {
    id: marketInfo.conditionId,
    symbol: marketInfo.slug,
    base: marketInfo.slug.split('-')[0] || 'UNKNOWN',
    quote: 'USDC',
    active: true,
    precision: {
      amount: 0.01,
      price: 0.0001, // Polymarket uses 4 decimal places for prices (0-1 range)
    },
    limits: {
      amount: {
        min: 0.01,
        max: 1000000,
      },
      leverage: {
        min: 1,
        max: 1, // Polymarket doesn't use leverage
      },
    },
  };
}
