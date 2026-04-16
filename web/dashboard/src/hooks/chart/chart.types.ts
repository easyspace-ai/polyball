// Chart types for lightweight-charts

export type LightweightChart = any; // @iam4x/lightweight-charts IChartApi
export type CandleSeries = any; // @iam4x/lightweight-charts ISeriesApi<'Candlestick'>
export type VolumeSeries = any; // @iam4x/lightweight-charts ISeriesApi<'Histogram'>

export interface PriceLine {
  options: () => {
    id: string;
    price: number;
    [key: string]: any;
  };
}

