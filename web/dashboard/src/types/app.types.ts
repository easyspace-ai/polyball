import { TradeComponentType, AppBlock } from '@/app-settings';

export { AppBlock, TradeComponentType };

export enum NewsTradeType {
  Market = 'market',
  Limit = 'limit',
  Twap = 'twap',
  Chase = 'chase',
}

export const tradeOptions = [
  { value: TradeComponentType.AllInOne, label: 'All-in-One' },
  { value: TradeComponentType.Simple, label: 'Simple' },
  { value: TradeComponentType.ScaleInRisk, label: 'Scale in by risk' },
  { value: TradeComponentType.ScaleInSize, label: 'Scale in by size' },
  { value: TradeComponentType.Twap, label: 'TWAP' },
  { value: TradeComponentType.Chase, label: 'Chase' },
];

