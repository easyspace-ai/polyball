import { useState } from 'react';
import { useTradingStore } from '../../store/tradingStore';
import { useWallet } from '../../hooks/useWallet';

export default function WalletPanel() {
  const [keyInput, setKeyInput] = useState('');
  const { address, loading: walletLoading, error, importPrivateKey, disconnect, privateKey: hasKey } = useWallet();
  const balance = useTradingStore((s) => s.balance);
  const config = useTradingStore((s) => s.config);
  const fetchBalance = useTradingStore((s) => s.fetchBalance);
  const walletStatus = useTradingStore((s) => s.walletStatus);

  const connected = hasKey || walletStatus.connected;
  const displayAddr = address || walletStatus.address;
  const pool = (balance || 0) * (config?.daily_fund_ratio || 0.2);

  const handleConnect = async () => {
    if (!keyInput.trim()) return;
    try {
      await importPrivateKey(keyInput.trim());
      setKeyInput('');
      await fetchBalance();
    } catch { /* error shown by hook */ }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">钱包</h2>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${connected ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-gray-400'}`} />
          {connected ? '已连接' : '未连接'}
        </span>
      </div>

      {!connected ? (
        <div className="space-y-3">
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="输入私钥 (0x...)"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
          />
          {error && <p className="text-red-500 text-xs">{error}</p>}
          <button
            onClick={handleConnect}
            disabled={walletLoading || !keyInput.trim()}
            className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-lg text-sm font-medium transition"
          >
            {walletLoading ? '连接中...' : '连接钱包'}
          </button>
          <p className="text-xs text-gray-400 text-center">私钥仅在浏览器内存中使用，不会上传服务器</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">地址</span>
            <span className="font-mono text-gray-700 text-xs">
              {displayAddr ? `${displayAddr.slice(0, 6)}...${displayAddr.slice(-4)}` : '-'}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">USDC 余额</span>
            <span className="font-semibold text-gray-900">{balance != null ? `$${balance.toFixed(2)}` : '-'}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">当日资金池</span>
            <span className="font-semibold text-blue-600">${pool.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">资金池比例</span>
            <span className="text-gray-700">{((config?.daily_fund_ratio || 0.2) * 100).toFixed(0)}%</span>
          </div>
          <div className="flex gap-2">
            <button onClick={fetchBalance} className="flex-1 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 transition">
              刷新余额
            </button>
            <button onClick={disconnect} className="flex-1 py-1.5 text-sm border border-red-300 text-red-600 rounded-lg hover:bg-red-50 transition">
              断开连接
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
