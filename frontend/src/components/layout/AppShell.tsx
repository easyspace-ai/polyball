import { useEffect } from 'react';
import WalletPanel from '../wallet/WalletPanel';
import ConfigPanel from '../config/ConfigPanel';
import MarketTable from '../markets/MarketTable';
import MonitorPanel from '../monitor/MonitorPanel';
import { useTradingStore } from '../../store/tradingStore';
import { useWebSocket } from '../../hooks/useWebSocket';

export default function AppShell() {
  useWebSocket();

  const fetchConfig = useTradingStore((s) => s.fetchConfig);
  const fetchWalletStatus = useTradingStore((s) => s.fetchWalletStatus);
  const fetchPositions = useTradingStore((s) => s.fetchPositions);
  const fetchSummary = useTradingStore((s) => s.fetchSummary);
  const fetchMonitorStatus = useTradingStore((s) => s.fetchMonitorStatus);

  useEffect(() => {
    fetchConfig();
    fetchWalletStatus();
    fetchPositions();
    fetchSummary();
    fetchMonitorStatus();
  }, [fetchConfig, fetchWalletStatus, fetchPositions, fetchSummary, fetchMonitorStatus]);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900">Polymarket Basketball Trader</h1>
            <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-xs rounded-full font-medium">半自动</span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="lg:col-span-1 space-y-6">
            <WalletPanel />
            <ConfigPanel />
          </div>
          <div className="lg:col-span-3 space-y-6">
            <MarketTable />
            <MonitorPanel />
          </div>
        </div>
      </main>
    </div>
  );
}
