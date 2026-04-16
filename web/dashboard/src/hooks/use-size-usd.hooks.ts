import { atom, useAtom, useAtomValue } from 'jotai';
import { useEffect, useRef, useState } from 'react';
import { adjust } from '@/utils/safe-math.utils';
import { selectedMarketAtom, selectedTickerAtom } from '../app-state';
import { selectedSymbolAtom } from '../atoms/trade.atoms';
import { pFloat } from '../utils/parse-float.utils';

const writableStringAtom = atom('');

export const useSizeUSD = ({
  sizeAtom,
  sizeUSDAtom,
}: {
  sizeAtom: typeof writableStringAtom;
  sizeUSDAtom: typeof writableStringAtom;
}) => {
  const symbol = useAtomValue(selectedSymbolAtom);
  const market = useAtomValue(selectedMarketAtom);
  const ticker = useAtomValue(selectedTickerAtom);
  const currSymbol = useRef(symbol);

  const [size, setSize] = useAtom(sizeAtom);
  const [sizeUSD, setSizeUSD] = useAtom(sizeUSDAtom);
  const [sizeUSDTouched, setSizeUSDTouched] = useState(false);

  const pAmt = market?.precision?.amount ?? 0.01;

  const displayedSizeUSD = sizeUSDTouched
    ? sizeUSD
    : Math.round(pFloat(size) * (ticker?.last ?? 0) * 100) / 100;

  const handleChangeSize = (value: string) => {
    setSize(value);
    setSizeUSD('');
    setSizeUSDTouched(false);
  };

  const handleChangeSizeUSD = (value: string) => {
    const rawSize = pFloat(value) / (ticker?.last ?? 0);
    const flooredSize = adjust(rawSize, pAmt);
    setSize(flooredSize.toString());
    setSizeUSD(value);
    setSizeUSDTouched(true);
  };

  useEffect(() => {
    if (currSymbol.current !== symbol) {
      currSymbol.current = symbol;
      setSize('');
      setSizeUSD('');
    }
  }, [symbol, setSize, setSizeUSD]);

  useEffect(() => {
    return () => {
      setSize('');
      setSizeUSD('');
    };
  }, [setSize, setSizeUSD]);

  return {
    size,
    sizeUSD: displayedSizeUSD ? `${displayedSizeUSD}` : '',
    handleChangeSize,
    handleChangeSizeUSD,
  };
};

