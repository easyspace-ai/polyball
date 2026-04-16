import type { MutableRefObject } from 'react';
import { useRef, useEffect } from 'react';
import { useTheme } from 'next-themes';
import useResizeObserver from 'use-resize-observer';

import type {
  LightweightChart,
  CandleSeries,
  VolumeSeries,
} from './chart.types';

// 从 CSS 变量获取颜色值
const getCSSVariable = (varName: string): string => {
  if (typeof window === 'undefined') return '';
  return getComputedStyle(document.documentElement)
    .getPropertyValue(varName)
    .trim();
};

// 将 HSL 字符串转换为十六进制颜色
const hslToHex = (hsl: string): string => {
  if (!hsl) return '';
  const values = hsl.match(/\d+/g);
  if (!values || values.length < 3) return '';
  
  const h = parseInt(values[0]) / 360;
  const s = parseInt(values[1]) / 100;
  const l = parseInt(values[2]) / 100;
  
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
  const m = l - c / 2;
  
  let r = 0, g = 0, b = 0;
  
  if (h < 1/6) { r = c; g = x; b = 0; }
  else if (h < 2/6) { r = x; g = c; b = 0; }
  else if (h < 3/6) { r = 0; g = c; b = x; }
  else if (h < 4/6) { r = 0; g = x; b = c; }
  else if (h < 5/6) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  
  r = Math.round((r + m) * 255);
  g = Math.round((g + m) * 255);
  b = Math.round((b + m) * 255);
  
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
};

export const useDrawChart = ({
  container,
}: {
  container: MutableRefObject<HTMLDivElement | null>;
}) => {
  const { theme } = useTheme();
  const chart = useRef<LightweightChart>();
  const candleSeries = useRef<CandleSeries>();
  const volumeSeries = useRef<VolumeSeries>();

  const { width, height } = useResizeObserver({ ref: container });

  useEffect(() => {
    if (chart.current && width && height) {
      chart.current.resize(width, height, true);
    }
  }, [width, height]);

  // 根据主题更新图表样式
  useEffect(() => {
    if (!chart.current || !candleSeries.current || !volumeSeries.current) return;
    
    const isDark = theme === 'dark';
    
    // 获取颜色值
    const background = isDark ? '#23262F' : '#FFFFFF';
    const textColor = isDark ? '#777E90' : '#64748B';
    const gridColor = isDark ? '#353945' : '#E2E8F0';
    const volumeColor = isDark ? '#353945' : '#CBD5E1';
    
    const chartUp = hslToHex(getCSSVariable('--chart-up')) || (isDark ? '#45b26b' : '#22c55e');
    const chartDown = hslToHex(getCSSVariable('--chart-down')) || (isDark ? '#f44336' : '#ef4444');
    
    // 更新图表布局
    chart.current.applyOptions({
      layout: {
        background: {
          type: 'solid',
          color: background,
        },
        textColor: textColor,
      },
      grid: {
        horzLines: { color: gridColor },
        vertLines: { color: gridColor },
      },
    });
    
    // 更新K线颜色
    candleSeries.current.applyOptions({
      upColor: chartUp,
      downColor: chartDown,
      borderUpColor: chartUp,
      borderDownColor: chartDown,
      wickUpColor: chartUp,
      wickDownColor: chartDown,
    });
    
    // 更新成交量颜色
    volumeSeries.current.applyOptions({
      color: volumeColor,
    });
  }, [theme]);

  useEffect(() => {
    // eslint-disable-next-line import/dynamic-import-chunkname
    import('@iam4x/lightweight-charts').then(({ createChart }) => {
      if (container.current && !chart.current) {
        const isDark = theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
        
        // 获取颜色值
        const background = isDark ? '#23262F' : '#FFFFFF';
        const textColor = isDark ? '#777E90' : '#64748B';
        const gridColor = isDark ? '#353945' : '#E2E8F0';
        const volumeColor = isDark ? '#353945' : '#CBD5E1';
        
        const chartUp = hslToHex(getCSSVariable('--chart-up')) || (isDark ? '#45b26b' : '#22c55e');
        const chartDown = hslToHex(getCSSVariable('--chart-down')) || (isDark ? '#f44336' : '#ef4444');
        
        chart.current = createChart(container.current, {
          layout: {
            background: {
              type: 'solid',
              color: background,
            },
            textColor: textColor,
          },
          crosshair: {
            mode: 0,
          },
          grid: {
            horzLines: { color: gridColor },
            vertLines: { color: gridColor },
          },
          timeScale: {
            timeVisible: true,
            secondsVisible: true,
            rightOffset: 20,
          },
        });

        volumeSeries.current = chart.current.addHistogramSeries({
          color: volumeColor,
          priceFormat: { type: 'volume' },
          priceScaleId: '',
          scaleMargins: {
            top: 0.8,
            bottom: 0,
          },
          lastValueVisible: false,
        });

        candleSeries.current = chart.current.addCandlestickSeries({
          upColor: chartUp,
          downColor: chartDown,
          borderUpColor: chartUp,
          borderDownColor: chartDown,
          wickUpColor: chartUp,
          wickDownColor: chartDown,
        });
      }
    });
  }, [container, theme]);

  return {
    chart: chart.current,
    candleSeries: candleSeries.current,
    volumeSeries: volumeSeries.current,
  };
};

