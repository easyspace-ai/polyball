import { useSetAtom } from 'jotai';
import { useContext } from 'react';
import type { Order } from '@/types/trading-types';

import { ConnectorContext } from './use-exchange-connector.hooks';
import { logsAtom } from './use-logs.hooks';

export const useCancelOrders = () => {
  const connector = useContext(ConnectorContext);
  const log = useSetAtom(logsAtom);

  return async (orders: Order[]) => {
    log(`[USER] Cancel ${orders.length} order(s)`);

    await connector?.cancelOrders?.(orders);
  };
};

export const useCancelAllOrders = () => {
  const connector = useContext(ConnectorContext);
  const log = useSetAtom(logsAtom);

  return async (symbol?: string) => {
    if (symbol) {
      log(`[USER] Cancel all ${symbol} orders`);
      await connector?.cancelSymbolOrders?.(symbol);
    } else {
      log(`[USER] Cancel all orders`);
      await connector?.cancelAllOrders?.();
    }
  };
};

