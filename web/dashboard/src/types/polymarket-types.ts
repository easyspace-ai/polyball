// Polymarket 类型定义
export interface MarketInfo {
  slug: string;
  yesAssetId: string;
  noAssetId: string;
  conditionId: string;
  question: string;
  timestamp: number;
}

export interface Token {
  tokenId: string;
  outcome: string;
  price: number;
  winner?: boolean;
}

export interface Market {
  id: string;
  question: string;
  conditionId: string;
  slug: string;
  resolutionSource: string;
  endDate: string;
  liquidity: string;
  volume: string;
  active: boolean;
  closed: boolean;
  archived: boolean;
  tokens: Token[];
  outcomes: string[];
  outcomePrices: string[];
}

export interface PriceLevel {
  price: string;
  size: string;
}

export interface OrderBook {
  market: string;
  assetId: string;
  hash: string;
  timestamp: string;
  bids: PriceLevel[];
  asks: PriceLevel[];
  minOrderSize: string;
  tickSize: string;
}

export interface TokenPrice {
  bestAsk: number;
  bestBid: number;
}

export interface Position {
  id: string;
  marketId: string;
  tokenId: string;
  outcome: string;
  entryPrice: number;
  size: number;
  timestamp: Date;
  status: PositionStatus;
  currentValue?: number;
  cashPnl?: number;
  percentPnl?: number;
}

export enum PositionStatus {
  OPEN = 'OPEN',
  PENDING_RESOLUTION = 'PENDING_RESOLUTION',
  RESOLVED_WIN = 'RESOLVED_WIN',
  RESOLVED_LOSS = 'RESOLVED_LOSS',
}

export interface Trade {
  id: string;
  marketId: string;
  tokenId: string;
  side: 'BUY' | 'SELL';
  price: number;
  size: number;
  timestamp: Date;
  orderId?: string;
  status: TradeStatus;
}

export enum TradeStatus {
  PENDING = 'PENDING',
  MATCHED = 'MATCHED',
  CONFIRMED = 'CONFIRMED',
  FAILED = 'FAILED',
}

export enum OrderType {
  GTC = 'GTC',
  GTD = 'GTD',
  FOK = 'FOK',
  FAK = 'FAK',
}

export enum Side {
  BUY = 'BUY',
  SELL = 'SELL',
}

export interface OrderRequest {
  tokenId: string;
  price: number;
  size: number;
  side: Side;
  orderType: OrderType;
  expiration?: number;
}

export interface OrderResponse {
  success: boolean;
  orderId?: string;
  errorMsg?: string;
  orderHashes?: string[];
  errorDetails?: any;
}

export interface PriceChangeEvent {
  type: 'price_change';
  market: string;
  assetId: string;
  price: string;
  timestamp: string;
}

export interface PriceChangeMessage {
  event_type: 'price_change';
  price_changes: Array<{
    asset_id: string;
    best_ask: string;
    best_bid: string;
  }>;
}

export interface BookUpdateMessage {
  event_type: 'book';
  asset_id: string;
  bids: PriceLevel[];
  asks: PriceLevel[];
}

export interface TradeEvent {
  type: 'trade';
  market: string;
  price: string;
  size: string;
  side: string;
  timestamp: string;
}

export interface AccountConfig {
  privateKey: string;
  funderAddress: string;
  apiKey?: string;
  apiSecret?: string;
  apiPassphrase?: string;
}

export interface CycleInfo {
  timestamp: number;
  slug: string;
  startTime: Date;
  endTime: Date;
  timeRemaining: number;
}
