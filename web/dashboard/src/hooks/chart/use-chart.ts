import type { MutableRefObject } from 'react';

import { useCopyChartPrice } from './use-copy-price';
import { useDrawChart } from './use-draw-chart';
import { useDrawKline } from './use-draw-kline';
import { useHOLC } from './use-ohlc';

export const useChart = ({
  container,
}: {
  container: MutableRefObject<HTMLDivElement | null>;
}) => {
  const { chart, candleSeries, volumeSeries } = useDrawChart({ container });

  useDrawKline({ candleSeries, volumeSeries, chart });
  useCopyChartPrice({ chart, candleSeries });
  useHOLC({ chart, candleSeries, volumeSeries });

  return { chart, candleSeries, volumeSeries };
};

