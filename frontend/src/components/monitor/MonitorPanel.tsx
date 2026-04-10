import { useState } from 'react';
import { useTradingStore } from '../../store/tradingStore';
import ConfirmDialog from '../common/ConfirmDialog';
import toast from 'react-hot-toast';
import api from '../../api/client';

export default function MonitorPanel() {
  const positions = useTradingStore((s) => s.positions);
  const summary = useTradingStore((s) => s.summary);
  const monitorRunning = useTradingStore((s) => s.monitorRunning);
  const startMonitor = useTradingStore((s) => s.startMonitor);
  const stopMonitor = useTradingStore((s) => s.stopMonitor);
  const fetchPositions = useTradingStore((s) => s.fetchPositions);
  const fetchSummary = useTradingStore((s) => s.fetchSummary);

  const [confirmSellAll, setConfirmSellAll] = useState(false);
  const [selling, setSelling] = useState<number | null>(null);

  const openPositions = positions.filter((p) => p.status === 'open');
  const closedPositions = positions.filter((p) => p.status !== 'open');

  const handleSellSingle = async (positionId: number) => {
    setSelling(positionId);
    try {
      await api.post('/orders/sell', {
        signedOrder: { order: {}, signature: '', orderType: 'FOK', owner: '' },
        positionId,
      });
      toast.success('卖出已提交');
      await fetchPositions();
      await fetchSummary();
    } catch { /* handled by interceptor */ }
    setSelling(null);
  };

  const handleSellAll = async () => {
    setConfirmSellAll(false);
    try {
      await api.post('/orders/sell-all');
      toast.success('一键全平已执行');
      await fetchPositions();
      await fetchSummary();
    } catch { /* handled by interceptor */ }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      open: 'bg-blue-100 text-blue-700',
      stopped: 'bg-gray-100 text-gray-500 line-through',
      closed: 'bg-gray-100 text-gray-500 line-through',
      manual: 'bg-gray-100 text-gray-500 line-through',
    };
    const labels: Record<string, string> = {
      open: '持有', stopped: '已止损', closed: '已平仓', manual: '手动卖出',
    };
    return (
      <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${map[status] || map.open}`}>
        {labels[status] || status}
      </span>
    );
  };

  const pnlDisplay = (pnl: number) => (
    <span className={`font-mono text-sm ${pnl > 0 ? 'text-green-600' : pnl < 0 ? 'text-red-600' : 'text-gray-500'}`}>
      {pnl > 0 ? '+' : ''}{pnl.toFixed(2)}
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Summary */}
      {summary && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-gray-900">盈亏总览</h2>
            <div className="flex gap-2">
              <button
                onClick={monitorRunning ? stopMonitor : startMonitor}
                className={`px-4 py-1.5 text-sm rounded-lg font-medium transition ${monitorRunning ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}
              >
                {monitorRunning ? '停止监控' : '启动监控'}
              </button>
              <button
                onClick={() => setConfirmSellAll(true)}
                disabled={openPositions.length === 0}
                className="px-4 py-1.5 text-sm rounded-lg font-medium bg-red-600 hover:bg-red-700 disabled:bg-gray-300 text-white transition"
              >
                一键全平
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <p className="text-xs text-gray-400">总投入</p>
              <p className="text-lg font-semibold">${summary.total_cost.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">当前价值</p>
              <p className="text-lg font-semibold">${summary.total_value.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-400">浮动盈亏</p>
              <p className={`text-lg font-semibold ${summary.pnl_usdc > 0 ? 'text-green-600' : summary.pnl_usdc < 0 ? 'text-red-600' : ''}`}>
                {summary.pnl_usdc > 0 ? '+' : ''}${summary.pnl_usdc.toFixed(2)}
                <span className="text-sm ml-1">({(summary.pnl_pct * 100).toFixed(1)}%)</span>
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-400">止盈进度</p>
              <div className="mt-1">
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-green-500 h-2 rounded-full transition-all"
                    style={{ width: `${Math.min(Math.max(summary.tp_progress * 100, 0), 100)}%` }}
                  />
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {(summary.tp_progress * 100).toFixed(1)}% / {(summary.global_tp_target * 100).toFixed(0)}%
                </p>
              </div>
            </div>
          </div>

          <div className="flex gap-4 mt-3 text-xs text-gray-400">
            <span>持仓 {summary.open_count} 场</span>
            <span>已止损 {summary.stopped_count} 场</span>
            <span className={`${monitorRunning ? 'text-green-500' : 'text-gray-400'}`}>
              监控 {monitorRunning ? '运行中' : '已停止'}
            </span>
          </div>
        </div>
      )}

      {/* Positions */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">持仓列表</h2>
          <button onClick={() => { fetchPositions(); fetchSummary(); }} className="text-sm text-blue-600 hover:text-blue-700">
            刷新
          </button>
        </div>

        {positions.length === 0 ? (
          <div className="p-10 text-center text-gray-400">暂无持仓</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                  <th className="py-2.5 px-3 text-left">赛事</th>
                  <th className="py-2.5 px-3 text-center">状态</th>
                  <th className="py-2.5 px-3 text-right">买入价</th>
                  <th className="py-2.5 px-3 text-right">当前价</th>
                  <th className="py-2.5 px-3 text-right">高水位</th>
                  <th className="py-2.5 px-3 text-right">投入</th>
                  <th className="py-2.5 px-3 text-right">盈亏</th>
                  <th className="py-2.5 px-3 text-center">操作</th>
                </tr>
              </thead>
              <tbody>
                {[...openPositions, ...closedPositions].map((p) => {
                  const livePnl = p.status === 'open'
                    ? (p.current_price - p.open_price) / 100 * p.shares
                    : p.pnl_usdc;
                  return (
                    <tr key={p.id} className="border-b border-gray-100 hover:bg-gray-50 transition">
                      <td className="py-3 px-3">
                        <p className="text-sm font-medium text-gray-900 truncate max-w-[180px]">{p.market_name}</p>
                        <p className="text-xs text-gray-400">{p.outcome}</p>
                      </td>
                      <td className="py-3 px-3 text-center">{statusBadge(p.status)}</td>
                      <td className="py-3 px-3 text-right text-sm font-mono">{p.open_price.toFixed(1)}¢</td>
                      <td className="py-3 px-3 text-right text-sm font-mono">{p.current_price.toFixed(1)}¢</td>
                      <td className="py-3 px-3 text-right text-sm font-mono">{p.high_watermark.toFixed(1)}¢</td>
                      <td className="py-3 px-3 text-right text-sm font-mono">${p.amount_usdc.toFixed(2)}</td>
                      <td className="py-3 px-3 text-right">{pnlDisplay(livePnl)}</td>
                      <td className="py-3 px-3 text-center">
                        {p.status === 'open' && (
                          <button
                            onClick={() => handleSellSingle(p.id)}
                            disabled={selling === p.id}
                            className="px-3 py-1 text-xs font-medium rounded-lg bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-50 transition"
                          >
                            {selling === p.id ? '卖出中...' : '卖出'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmSellAll}
        title="确认一键全平"
        message={`即将市价卖出所有 ${openPositions.length} 个持仓，并撤销所有挂单。此操作不可撤销。`}
        confirmText="确认全平"
        variant="danger"
        onConfirm={handleSellAll}
        onCancel={() => setConfirmSellAll(false)}
      />
    </div>
  );
}
