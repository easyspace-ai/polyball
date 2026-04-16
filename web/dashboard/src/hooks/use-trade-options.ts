import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { TradeComponentType } from '../app-settings';

export const useTradeOptions = () => {
  const { t } = useTranslation('trading');
  
  return useMemo(() => [
    { value: TradeComponentType.Modern, label: t('types.modern', 'Modern') },
    { value: TradeComponentType.ScaleInSize, label: t('types.scaleInSize') },
    { value: TradeComponentType.Chase, label: t('types.chase') },
  ], [t]);
};

