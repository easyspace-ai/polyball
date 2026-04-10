import { useEffect } from 'react';
import { useTradingStore } from '../store/tradingStore';
import type { UserConfig, Market } from '../types';

export function useConfig() {
  const config = useTradingStore((s) => s.config);
  const fetchConfig = useTradingStore((s) => s.fetchConfig);
  const updateConfig = useTradingStore((s) => s.updateConfig);

  useEffect(() => {
    if (!config) fetchConfig();
  }, [config, fetchConfig]);

  return { config, fetchConfig, updateConfig };
}

export function calcSuggestedAmount(
  totalPool: number,
  zone: 'A' | 'B' | 'C',
  countInZone: number,
  config: UserConfig
): number {
  const ratioMap: Record<string, number> = {
    A: config.zone_a_ratio,
    B: config.zone_b_ratio,
    C: config.zone_c_ratio,
  };
  if (countInZone === 0) return 0;
  return (totalPool * (ratioMap[zone] || 0)) / countInZone;
}

export function validateEntry(
  market: Market,
  amount: number,
  config: UserConfig,
  walletBalance: number,
  existingPositionIds: Set<string>
) {
  const checks = [
    { pass: market.spread <= config.max_spread_cents, msg: '价差超限' },
    { pass: market.depth_yes >= amount * config.min_depth_multiplier, msg: '深度不足' },
    { pass: !existingPositionIds.has(market.id), msg: '已持有该仓位' },
    { pass: walletBalance >= amount, msg: '余额不足' },
  ];
  return {
    valid: checks.every((c) => c.pass),
    errors: checks.filter((c) => !c.pass).map((c) => c.msg),
  };
}
