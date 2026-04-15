import { create } from 'zustand';
import type { UserConfig, Market, Position, PositionSummary, WalletStatus, MarketWithAllocation } from '../types';
import api from '../api/client';

interface TradingState {
  walletStatus: WalletStatus;
  balance: number | null;
  config: UserConfig | null;
  markets: MarketWithAllocation[];
  positions: Position[];
  summary: PositionSummary | null;
  monitorRunning: boolean;
  loading: {
    wallet: boolean;
    config: boolean;
    markets: boolean;
    positions: boolean;
  };

  setWalletStatus: (status: WalletStatus) => void;
  setBalance: (balance: number) => void;

  fetchWalletStatus: () => Promise<void>;
  fetchBalance: () => Promise<void>;
  sendCredentials: (creds: { apiKey: string; secret: string; passphrase: string; address: string }) => Promise<void>;

  fetchConfig: () => Promise<void>;
  updateConfig: (updates: Partial<UserConfig>) => Promise<void>;

  fetchMarkets: () => Promise<void>;
  updateMarketAllocation: (marketId: string, field: string, value: number | boolean) => void;

  fetchPositions: () => Promise<void>;
  fetchSummary: () => Promise<void>;

  startMonitor: () => Promise<void>;
  stopMonitor: () => Promise<void>;
  fetchMonitorStatus: () => Promise<void>;

  updatePositionPrice: (marketId: string, price: number) => void;
  markPositionStopped: (marketId: string) => void;
}

export const useTradingStore = create<TradingState>((set, get) => ({
  walletStatus: { connected: false },
  balance: null,
  config: null,
  markets: [],
  positions: [],
  summary: null,
  monitorRunning: false,
  loading: { wallet: false, config: false, markets: false, positions: false },

  setWalletStatus: (status) => set({ walletStatus: status }),
  setBalance: (balance) => set({ balance }),

  fetchWalletStatus: async () => {
    try {
      const { data } = await api.get('/wallet/status');
      set({ walletStatus: data });
    } catch { /* handled by interceptor */ }
  },

  fetchBalance: async () => {
    set((s) => ({ loading: { ...s.loading, wallet: true } }));
    try {
      const res = await api.get('/wallet/balance', {
        validateStatus: (s) => s === 200 || s === 401,
      });
      if (res.status === 401) {
        set({ balance: null });
        return;
      }
      const d = res.data as Record<string, unknown>;
      const raw = d?.balance ?? d?.available ?? d?.collateral_balance ?? '0';
      const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? '0'));
      set({ balance: Number.isFinite(n) ? n : null });
    } catch {
      set({ balance: null });
    }
    set((s) => ({ loading: { ...s.loading, wallet: false } }));
  },

  sendCredentials: async (creds) => {
    set((s) => ({ loading: { ...s.loading, wallet: true } }));
    try {
      await api.post('/wallet/credentials', creds);
      set({ walletStatus: { connected: true, address: creds.address } });
    } catch { /* handled by interceptor */ }
    set((s) => ({ loading: { ...s.loading, wallet: false } }));
  },

  fetchConfig: async () => {
    set((s) => ({ loading: { ...s.loading, config: true } }));
    try {
      const { data } = await api.get('/config');
      set({ config: data });
    } catch { /* handled by interceptor */ }
    set((s) => ({ loading: { ...s.loading, config: false } }));
  },

  updateConfig: async (updates) => {
    try {
      const { data } = await api.put('/config', updates);
      set({ config: data });
    } catch { /* handled by interceptor */ }
  },

  fetchMarkets: async () => {
    set((s) => ({ loading: { ...s.loading, markets: true } }));
    try {
      const { data } = await api.get<Market[] | null>('/markets/tomorrow');
      const list = Array.isArray(data) ? data : [];
      const cfg = get().config;
      const balance = get().balance || 0;
      const pool = balance * (cfg?.daily_fund_ratio || 0.2);

      const zoneCounts: Record<string, number> = { A: 0, B: 0, C: 0 };
      list.forEach((m: Market) => {
        if (m.zone) zoneCounts[m.zone]++;
      });

      const marketsWithAlloc: MarketWithAllocation[] = list.map((m: Market) => {
        const ratioMap: Record<string, number> = {
          A: cfg?.zone_a_ratio || 0.2,
          B: cfg?.zone_b_ratio || 0.175,
          C: cfg?.zone_c_ratio || 0.125,
        };
        const count = zoneCounts[m.zone] || 1;
        const suggested = (pool * (ratioMap[m.zone] || 0)) / count;
        return {
          ...m,
          suggestedAmount: Math.round(suggested * 100) / 100,
          customAmount: Math.round(suggested * 100) / 100,
          customStopLoss: cfg?.stop_loss_pct || 0.1,
          selected: true,
        };
      });

      set({ markets: marketsWithAlloc });
    } catch { /* handled by interceptor */ }
    set((s) => ({ loading: { ...s.loading, markets: false } }));
  },

  updateMarketAllocation: (marketId, field, value) => {
    set((s) => ({
      markets: s.markets.map((m) =>
        m.id === marketId ? { ...m, [field]: value } : m
      ),
    }));
  },

  fetchPositions: async () => {
    set((s) => ({ loading: { ...s.loading, positions: true } }));
    try {
      const { data } = await api.get('/positions');
      set({ positions: data || [] });
    } catch { /* handled by interceptor */ }
    set((s) => ({ loading: { ...s.loading, positions: false } }));
  },

  fetchSummary: async () => {
    try {
      const { data } = await api.get('/positions/summary');
      set({ summary: data });
    } catch { /* handled by interceptor */ }
  },

  startMonitor: async () => {
    try {
      await api.post('/monitor/start');
      set({ monitorRunning: true });
    } catch { /* handled by interceptor */ }
  },

  stopMonitor: async () => {
    try {
      await api.post('/monitor/stop');
      set({ monitorRunning: false });
    } catch { /* handled by interceptor */ }
  },

  fetchMonitorStatus: async () => {
    try {
      const { data } = await api.get('/monitor/status');
      set({ monitorRunning: data.running });
    } catch { /* handled by interceptor */ }
  },

  updatePositionPrice: (marketId, price) => {
    set((s) => ({
      positions: s.positions.map((p) =>
        p.market_id === marketId ? { ...p, current_price: price } : p
      ),
    }));
  },

  markPositionStopped: (marketId) => {
    set((s) => ({
      positions: s.positions.map((p) =>
        p.market_id === marketId ? { ...p, status: 'stopped' } : p
      ),
    }));
  },
}));
