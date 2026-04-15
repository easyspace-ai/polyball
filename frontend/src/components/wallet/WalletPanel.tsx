import { useState } from 'react';
import { useTradingStore } from '../../store/tradingStore';
import { useWallet } from '../../hooks/useWallet';

export default function WalletPanel() {
  const [keyInput, setKeyInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [showAddAnother, setShowAddAnother] = useState(false);

  const {
    address,
    loading: walletLoading,
    error,
    importPrivateKey,
    disconnect,
    privateKey: hasKey,
    accounts,
    activeAccountId,
    selectAccount,
    deleteAccount,
    updateAccountLabel,
  } = useWallet();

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
      await importPrivateKey(keyInput.trim(), labelInput);
      setKeyInput('');
      setLabelInput('');
      await fetchBalance();
    } catch {
      /* error shown by hook */
    }
  };

  const handleSelectAccount = async (id: string) => {
    if (id === activeAccountId && connected) return;
    try {
      await selectAccount(id);
      await fetchBalance();
    } catch {
      /* error shown by hook */
    }
  };

  const startEdit = (id: string, current: string) => {
    setEditingId(id);
    setEditLabel(current);
  };

  const commitEdit = () => {
    if (editingId) {
      updateAccountLabel(editingId, editLabel);
      setEditingId(null);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">钱包</h2>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
            connected ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
          }`}
        >
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-500' : 'bg-gray-400'}`} />
          {connected ? '已连接' : '未连接'}
        </span>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">账号列表</h3>
        {accounts.length === 0 ? (
          <p className="text-sm text-gray-400">暂无已保存账号。连接时填写备注即可保存到此设备。</p>
        ) : (
          <ul className="space-y-2 max-h-48 overflow-y-auto">
            {accounts.map((acc) => (
              <li
                key={acc.id}
                className={`flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-sm ${
                  acc.id === activeAccountId ? 'border-blue-300 bg-blue-50/50' : 'border-gray-200 bg-gray-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {editingId === acc.id ? (
                    <div className="flex flex-1 gap-1 items-center">
                      <input
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 text-xs border border-gray-300 rounded"
                        onKeyDown={(e) => e.key === 'Enter' && commitEdit()}
                      />
                      <button type="button" onClick={commitEdit} className="text-xs text-blue-600">
                        保存
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit(acc.id, acc.label)}
                      className="font-medium text-gray-800 text-left truncate hover:text-blue-700"
                      title="点击编辑备注"
                    >
                      {acc.label}
                    </button>
                  )}
                  <span className="font-mono text-[10px] text-gray-500 shrink-0">
                    {acc.address.slice(0, 6)}…{acc.address.slice(-4)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={walletLoading}
                    onClick={() => handleSelectAccount(acc.id)}
                    className="flex-1 py-1 text-xs rounded-md bg-white border border-gray-300 hover:bg-gray-50 disabled:opacity-50"
                  >
                    {acc.id === activeAccountId && connected ? '当前' : '切换'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`从本机删除账号「${acc.label}」？私钥将从本地移除。`)) deleteAccount(acc.id);
                    }}
                    className="px-2 py-1 text-xs rounded-md text-red-600 border border-red-200 hover:bg-red-50"
                  >
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-amber-700 mt-2 leading-snug">
          私钥保存在本浏览器 localStorage，刷新后仍可用；请勿在公共电脑上使用。
        </p>
      </div>

      {!connected ? (
        <div className="space-y-3 border-t border-gray-100 pt-4">
          <p className="text-sm text-gray-600">导入新私钥并保存到列表</p>
          <input
            type="text"
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            placeholder="备注名（如 主号 / 测试）"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          />
          <input
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="私钥 (0x...)"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
          />
          {error && <p className="text-red-500 text-xs">{error}</p>}
          <button
            onClick={handleConnect}
            disabled={walletLoading || !keyInput.trim()}
            className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-lg text-sm font-medium transition"
          >
            {walletLoading ? '连接中...' : '连接并保存'}
          </button>
          <p className="text-xs text-gray-400 text-center">L2 凭证由后端持有；私钥仅用于浏览器内签名</p>
        </div>
      ) : null}

      {connected && (
        <div className="space-y-3 border-t border-gray-100 pt-4">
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
            <button
              type="button"
              onClick={fetchBalance}
              className="flex-1 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50 transition"
            >
              刷新余额
            </button>
            <button
              type="button"
              onClick={disconnect}
              className="flex-1 py-1.5 text-sm border border-red-300 text-red-600 rounded-lg hover:bg-red-50 transition"
            >
              退出登录
            </button>
          </div>
        </div>
      )}

      {connected && (
        <div className="space-y-3 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={() => setShowAddAnother((v) => !v)}
            className="text-sm text-blue-600 hover:text-blue-800"
          >
            {showAddAnother ? '收起' : '+ 添加其他账号到列表'}
          </button>
          {showAddAnother && (
            <div className="space-y-3 border-l-2 border-blue-100 pl-3">
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="备注名"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="私钥 (0x...)"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              {error && <p className="text-red-500 text-xs">{error}</p>}
              <button
                type="button"
                onClick={async () => {
                  await handleConnect();
                  setShowAddAnother(false);
                }}
                disabled={walletLoading || !keyInput.trim()}
                className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded-lg text-sm font-medium"
              >
                {walletLoading ? '连接中...' : '保存并切换到新账号'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
