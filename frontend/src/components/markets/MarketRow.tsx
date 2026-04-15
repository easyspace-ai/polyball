import type { MarketWithAllocation, UserConfig } from '../../types';
import { validateEntry } from '../../hooks/useConfig';

interface Props {
  market: MarketWithAllocation;
  config: UserConfig;
  balance: number;
  positionIds: Set<string>;
  onUpdate: (field: string, value: number | boolean) => void;
  onBuy: () => void;
}

export default function MarketRow({ market, config, balance, positionIds, onUpdate, onBuy }: Props) {
  const validation = validateEntry(market, market.customAmount, config, balance, positionIds);
  const isOwned = positionIds.has(market.id);
  const spreadOk = market.spread <= config.max_spread_cents;
  const depthOk = market.depth_yes >= market.customAmount * config.min_depth_multiplier;

  const zoneBadge: Record<string, string> = {
    A: 'bg-purple-100 text-purple-700',
    B: 'bg-blue-100 text-blue-700',
    C: 'bg-teal-100 text-teal-700',
  };

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50 transition">
      <td className="py-3 px-3">
        <input
          type="checkbox"
          checked={market.selected}
          onChange={(e) => onUpdate('selected', e.target.checked)}
          disabled={isOwned}
          className="rounded border-gray-300"
        />
      </td>
      <td className="py-3 px-3">
        <div className="max-w-[200px]">
          <p className="text-sm font-medium text-gray-900 truncate">{market.name}</p>
          <p className="text-xs text-gray-400 font-mono">{market.id.slice(0, 8)}...</p>
        </div>
      </td>
      <td className="py-3 px-3 text-center">
        <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${zoneBadge[market.zone] || 'bg-gray-100 text-gray-600'}`}>
          {market.zone || '—'}
        </span>
      </td>
      <td className="py-3 px-3 text-right text-sm font-mono">{market.open_price.toFixed(1)}¢</td>
      <td className="py-3 px-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <span className={`w-2 h-2 rounded-full ${spreadOk ? 'bg-green-500' : 'bg-red-500'}`} />
          <span className="text-sm font-mono">{market.spread.toFixed(1)}¢</span>
        </div>
      </td>
      <td className="py-3 px-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <span className={`w-2 h-2 rounded-full ${depthOk ? 'bg-green-500' : 'bg-red-500'}`} />
          <span className="text-sm font-mono">${market.depth_yes.toFixed(0)}</span>
        </div>
      </td>
      <td className="py-3 px-3">
        <input
          type="number"
          step="0.5"
          min="0"
          value={market.customAmount}
          onChange={(e) => onUpdate('customAmount', parseFloat(e.target.value) || 0)}
          disabled={isOwned}
          className="w-20 px-2 py-1 text-sm text-right border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 outline-none disabled:bg-gray-100"
        />
      </td>
      <td className="py-3 px-3">
        <input
          type="number"
          step="0.01"
          min="0"
          max="1"
          value={market.customStopLoss}
          onChange={(e) => onUpdate('customStopLoss', parseFloat(e.target.value) || 0)}
          disabled={isOwned}
          className="w-16 px-2 py-1 text-sm text-right border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 outline-none disabled:bg-gray-100"
        />
      </td>
      <td className="py-3 px-3 text-center">
        {isOwned ? (
          <span className="inline-block px-2 py-1 rounded text-xs font-medium bg-blue-100 text-blue-700">已买入</span>
        ) : (
          <button
            onClick={onBuy}
            disabled={!validation.valid}
            className="px-3 py-1 text-xs font-medium rounded-lg bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white transition"
            title={validation.errors.join(', ')}
          >
            买入
          </button>
        )}
      </td>
    </tr>
  );
}
