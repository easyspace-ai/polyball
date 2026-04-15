import { useState } from 'react';
import { useTradingStore } from '../../store/tradingStore';
import MarketRow from './MarketRow';
import ConfirmDialog from '../common/ConfirmDialog';
import toast from 'react-hot-toast';
import api from '../../api/client';

export default function MarketTable() {
  const markets = useTradingStore((s) => s.markets);
  const config = useTradingStore((s) => s.config);
  const balance = useTradingStore((s) => s.balance) ?? 0;
  const positions = useTradingStore((s) => s.positions);
  const fetchMarkets = useTradingStore((s) => s.fetchMarkets);
  const fetchPositions = useTradingStore((s) => s.fetchPositions);
  const updateMarketAllocation = useTradingStore((s) => s.updateMarketAllocation);
  const loading = useTradingStore((s) => s.loading.markets);

  const [confirmBatch, setConfirmBatch] = useState(false);
  const [buyingBatch, setBuyingBatch] = useState(false);

  const positionIds = new Set(positions.map((p) => p.market_id));

  const selected = markets.filter((m) => m.selected && !positionIds.has(m.id));
  const totalAmount = selected.reduce((sum, m) => sum + m.customAmount, 0);

  const handleBatchBuy = async () => {
    setConfirmBatch(false);
    setBuyingBatch(true);
    try {
      const orders = selected.map((m) => ({
        signedOrder: { order: {}, signature: '', orderType: 'GTC', owner: '' },
        marketId: m.id,
        marketName: m.name,
        outcome: 'YES',
        openPrice: m.open_price,
        amountUsdc: m.customAmount,
        shares: m.customAmount / (m.open_price / 100),
        stopLossPct: m.customStopLoss,
        tokenId: m.token_id_yes,
        tickSize: m.tick_size,
        negRisk: m.neg_risk,
      }));
      await api.post('/orders/buy-batch', { orders });
      toast.success(`批量买入 ${orders.length} 场已提交`);
      await fetchPositions();
    } catch { /* handled by interceptor */ }
    setBuyingBatch(false);
  };

  const handleSingleBuy = async (marketId: string) => {
    const m = markets.find((x) => x.id === marketId);
    if (!m) return;
    try {
      await api.post('/orders/buy', {
        signedOrder: { order: {}, signature: '', orderType: 'GTC', owner: '' },
        marketId: m.id,
        marketName: m.name,
        outcome: 'YES',
        openPrice: m.open_price,
        amountUsdc: m.customAmount,
        shares: m.customAmount / (m.open_price / 100),
        stopLossPct: m.customStopLoss,
        tokenId: m.token_id_yes,
        tickSize: m.tick_size,
        negRisk: m.neg_risk,
      });
      toast.success(`${m.name} 买入已提交`);
      await fetchPositions();
    } catch { /* handled by interceptor */ }
  };

  if (!config) return null;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">未开赛赛事</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {markets.length} 场赛事 · 已选 {selected.length} 场 · 拟投入 ${totalAmount.toFixed(2)}
            {totalAmount > balance && <span className="text-red-500 ml-2">超出余额!</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={fetchMarkets}
            disabled={loading}
            className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 transition"
          >
            {loading ? '刷新中...' : '刷新赛事'}
          </button>
          <button
            onClick={() => setConfirmBatch(true)}
            disabled={selected.length === 0 || buyingBatch || totalAmount > balance}
            className="px-4 py-2 text-sm bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white rounded-lg font-medium transition"
          >
            {buyingBatch ? '提交中...' : `批量买入 (${selected.length})`}
          </button>
        </div>
      </div>

      {markets.length === 0 ? (
        <div className="p-10 text-center text-gray-400">
          <p className="text-lg mb-1">暂无赛事</p>
          <p className="text-sm">点击「刷新赛事」拉取未来未开赛篮球相关市场（约 60 天内），按开赛时间排序</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                <th className="py-2.5 px-3 text-left w-10" />
                <th className="py-2.5 px-3 text-left">赛事</th>
                <th className="py-2.5 px-3 text-center">区间</th>
                <th className="py-2.5 px-3 text-right">价格</th>
                <th className="py-2.5 px-3 text-right">价差</th>
                <th className="py-2.5 px-3 text-right">深度</th>
                <th className="py-2.5 px-3 text-right">金额 ($)</th>
                <th className="py-2.5 px-3 text-right">止损</th>
                <th className="py-2.5 px-3 text-center">操作</th>
              </tr>
            </thead>
            <tbody>
              {markets.map((m) => (
                <MarketRow
                  key={m.id}
                  market={m}
                  config={config}
                  balance={balance}
                  positionIds={positionIds}
                  onUpdate={(field, value) => updateMarketAllocation(m.id, field, value)}
                  onBuy={() => handleSingleBuy(m.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={confirmBatch}
        title="确认批量买入"
        message={`即将买入 ${selected.length} 场赛事，总投入 $${totalAmount.toFixed(2)}。确认继续？`}
        confirmText="确认买入"
        variant="default"
        onConfirm={handleBatchBuy}
        onCancel={() => setConfirmBatch(false)}
      />
    </div>
  );
}
