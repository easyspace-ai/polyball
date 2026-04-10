import { useState, useEffect } from 'react';
import { useConfig } from '../../hooks/useConfig';
import type { UserConfig } from '../../types';

export default function ConfigPanel() {
  const { config, updateConfig } = useConfig();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<UserConfig>>({});

  useEffect(() => {
    if (config) setForm(config);
  }, [config]);

  if (!config) return null;

  const handleSave = async () => {
    await updateConfig(form);
    setEditing(false);
  };

  const field = (label: string, key: keyof UserConfig, suffix = '', step = '0.01') => (
    <div className="flex items-center justify-between py-1.5">
      <label className="text-sm text-gray-600">{label}</label>
      {editing ? (
        <div className="flex items-center gap-1">
          <input
            type="number"
            step={step}
            value={form[key] as number ?? ''}
            onChange={(e) => setForm({ ...form, [key]: parseFloat(e.target.value) || 0 })}
            className="w-20 px-2 py-1 text-sm text-right border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 outline-none"
          />
          <span className="text-xs text-gray-400 w-6">{suffix}</span>
        </div>
      ) : (
        <span className="text-sm font-medium text-gray-900">
          {typeof config[key] === 'number' ? (config[key] as number).toFixed(key.includes('ratio') || key.includes('pct') ? 1 : 1) : String(config[key])}
          {suffix && <span className="text-gray-400 ml-0.5">{suffix}</span>}
        </span>
      )}
    </div>
  );

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-gray-900">全局参数</h2>
        {editing ? (
          <div className="flex gap-2">
            <button onClick={() => { setForm(config); setEditing(false); }} className="text-xs px-3 py-1 border border-gray-300 rounded-lg hover:bg-gray-50">取消</button>
            <button onClick={handleSave} className="text-xs px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700">保存</button>
          </div>
        ) : (
          <button onClick={() => setEditing(true)} className="text-xs px-3 py-1 border border-gray-300 rounded-lg hover:bg-gray-50">编辑</button>
        )}
      </div>

      <div className="space-y-0 divide-y divide-gray-100">
        <div className="pb-2">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">风控参数</p>
          {field('当日资金占比', 'daily_fund_ratio', '', '0.01')}
          {field('止损回撤比例', 'stop_loss_pct', '', '0.01')}
          {field('全局止盈比例', 'global_tp_pct', '', '0.01')}
          {field('最大价差', 'max_spread_cents', '¢', '0.1')}
          {field('深度倍数', 'min_depth_multiplier', 'x', '0.5')}
          {field('刷新频率', 'refresh_interval_sec', 's', '1')}
        </div>
        <div className="pt-2">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">区间 A (70-80)</p>
          {field('资金占比', 'zone_a_ratio', '', '0.01')}
        </div>
        <div className="pt-2">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">区间 B (60-70)</p>
          {field('资金占比', 'zone_b_ratio', '', '0.01')}
        </div>
        <div className="pt-2">
          <p className="text-xs text-gray-400 uppercase tracking-wide mb-1">区间 C (50-60)</p>
          {field('资金占比', 'zone_c_ratio', '', '0.01')}
        </div>
      </div>
    </div>
  );
}
