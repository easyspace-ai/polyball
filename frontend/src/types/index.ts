export interface UserConfig {
  id: number;
  daily_fund_ratio: number;
  stop_loss_pct: number;
  global_tp_pct: number;
  max_spread_cents: number;
  min_depth_multiplier: number;
  refresh_interval_sec: number;
  zone_a_min: number;
  zone_a_max: number;
  zone_a_ratio: number;
  zone_b_min: number;
  zone_b_max: number;
  zone_b_ratio: number;
  zone_c_min: number;
  zone_c_max: number;
  zone_c_ratio: number;
  heartbeat_enabled: boolean;
  updated_at: string;
}

export interface Market {
  id: string;
  name: string;
  start_time: string;
  open_price: number;
  current_price: number;
  spread: number;
  depth_yes: number;
  depth_no: number;
  zone: string;
  token_id_yes: string;
  token_id_no: string;
  tick_size: string;
  neg_risk: boolean;
  slug: string;
  fetched_at: string;
}

export interface Position {
  id: number;
  market_id: string;
  market_name: string;
  outcome: string;
  open_price: number;
  amount_usdc: number;
  shares: number;
  stop_loss_pct: number;
  high_watermark: number;
  current_price: number;
  status: string;
  order_id: string;
  token_id: string;
  tick_size: string;
  neg_risk: boolean;
  bought_at: string | null;
  closed_at: string | null;
  pnl_usdc: number;
  created_at: string;
  updated_at: string;
}

export interface TradeLog {
  id: number;
  market_id: string;
  action: string;
  detail: string;
  status: string;
  created_at: string;
}

export interface PositionSummary {
  total_cost: number;
  total_value: number;
  pnl_usdc: number;
  pnl_pct: number;
  open_count: number;
  stopped_count: number;
  global_tp_target: number;
  tp_progress: number;
}

export interface WalletStatus {
  connected: boolean;
  address?: string;
}

export interface L2Credentials {
  apiKey: string;
  secret: string;
  passphrase: string;
  address: string;
}

export interface OrderBookEntry {
  price: string;
  size: string;
}

export interface OrderBook {
  market: string;
  asset_id: string;
  bids: OrderBookEntry[];
  asks: OrderBookEntry[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export interface WSEvent {
  type: string;
  data: Record<string, unknown>;
}

export interface MarketWithAllocation extends Market {
  suggestedAmount: number;
  customAmount: number;
  customStopLoss: number;
  selected: boolean;
}
