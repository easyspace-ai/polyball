import cx from 'clsx';
import { useAtom, useAtomValue } from 'jotai';
import React from 'react';
import { useTranslation } from 'react-i18next';
import Select from 'react-select';
import { loadedAtom } from '@/app-state';
import { selectedSymbolAtom, selectedTradeAtom } from '@/atoms/trade.atoms';
import { useTradeOptions } from '@/hooks/use-trade-options';
import { formatSlug } from '@/utils/slug-formatter';
import { GridBlock } from '@/components/ui/grid-block.component';
import { LoadingComponent } from '@/components/ui/loading.component';

import { ChaseTradeComponent } from './chase/chase-trade.component';
import { ScaleSizeTradeComponent } from './scale-size-trade.component';
import { ModernTradeComponent } from './modern-trade.component';

export const TradeComponent = () => {
  const { t } = useTranslation('trading');
  const selectedSymbol = useAtomValue(selectedSymbolAtom);
  const loadedResources = useAtomValue(loadedAtom);
  const tradeOptions = useTradeOptions();

  // Allow UI to show even if balance is not loaded (for viewing purposes)
  // Balance is only needed for actual trading
  const loaded =
    loadedResources?.markets &&
    loadedResources?.tickers;

  const [selected, setSelected] = useAtom(selectedTradeAtom);

  return (
    <GridBlock
      title={
        <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
          <span>{t('title')}</span>
          <span className="font-mono text-muted-foreground">
            {formatSlug(selectedSymbol.replace(/:.+/, ''))}
          </span>
        </div>
      }
    >
      {loaded ? (
        <>
          <div className="px-2 pt-3 select-none">
            <Select
              id="select-trade-type"
              instanceId="select-trade-type"
              className="react-select-container bg-muted uppercase font-bold rounded-md"
              classNamePrefix="react-select"
              isClearable={false}
              blurInputOnSelect={true}
              isSearchable={false}
              options={tradeOptions}
              value={tradeOptions.find((option) => option.value === selected)}
              onChange={(option) => {
                if (option) {
                  setSelected(option.value);
                }
              }}
            />
          </div>
          <div>
            {selected === 'modern' && <ModernTradeComponent />}
            {selected === 'scale_in_size' && <ScaleSizeTradeComponent />}
            {selected === 'chase' && <ChaseTradeComponent />}
          </div>
        </>
      ) : (
        <LoadingComponent />
      )}
    </GridBlock>
  );
};

