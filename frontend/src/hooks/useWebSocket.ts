import { useEffect, useRef, useCallback } from 'react';
import { useTradingStore } from '../store/tradingStore';
import type { WSEvent } from '../types';

export function useWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout>>();
  const reconnectAttempt = useRef(0);

  const updatePositionPrice = useTradingStore((s) => s.updatePositionPrice);
  const markPositionStopped = useTradingStore((s) => s.markPositionStopped);
  const fetchPositions = useTradingStore((s) => s.fetchPositions);
  const fetchSummary = useTradingStore((s) => s.fetchSummary);

  const playBeep = useCallback(() => {
    try {
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.frequency.value = 800;
      gain.gain.value = 0.3;
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.3);
    } catch { /* audio not available */ }
  }, []);

  const handleMessage = useCallback((event: MessageEvent) => {
    try {
      const wsEvent: WSEvent = JSON.parse(event.data);

      switch (wsEvent.type) {
        case 'price_update':
          updatePositionPrice(
            wsEvent.data.market_id as string,
            wsEvent.data.current_price as number
          );
          break;

        case 'stop_loss_triggered':
          markPositionStopped(wsEvent.data.market_id as string);
          playBeep();
          fetchPositions();
          fetchSummary();
          break;

        case 'global_tp_triggered':
          playBeep();
          fetchPositions();
          fetchSummary();
          break;

        case 'order_filled':
          fetchPositions();
          fetchSummary();
          break;
      }
    } catch { /* ignore malformed messages */ }
  }, [updatePositionPrice, markPositionStopped, fetchPositions, fetchSummary, playBeep]);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    ws.onopen = () => {
      reconnectAttempt.current = 0;
    };

    ws.onmessage = handleMessage;

    ws.onclose = () => {
      const delay = Math.min(1000 * Math.pow(2, reconnectAttempt.current), 30000);
      reconnectAttempt.current++;
      reconnectTimer.current = setTimeout(connect, delay);
    };

    ws.onerror = () => {
      ws.close();
    };

    wsRef.current = ws;
  }, [handleMessage]);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connect]);

  return { connected: wsRef.current?.readyState === WebSocket.OPEN };
}
