import { atom, useAtomValue } from 'jotai';
import { mean } from 'lodash';
import { OrderSide, OrderType } from '@/types/trading-types';
import { adjust } from '@/utils/safe-math.utils';
import { balanceAtom, selectedMarketAtom } from '../../app-state';
import {
  tradeSideAtom,
  priceScaleRatioAtom,
  nbOrdersAtom,
  selectedSymbolAtom,
  riskAtom,
  tradeTakeProfitAtom,
  tradeStopLossAtom,
  tradeEntryOrCurrentPriceAtom,
  quantityScaledAtom,
} from '../../atoms/trade.atoms';
import { easeRange } from '../../utils/ease-range.utils';
import { pFloat } from '../../utils/parse-float.utils';
import { generatePriceRange } from '../../utils/price-range.utils';
import { usePlaceOrders } from '../use-place-orders.hooks';
import { validateAndAdjustSplitOrders } from '@/utils/order-validation.utils';
import { useAtomValue } from 'jotai';
import { appSettingsAtom } from '../../app-settings';

const takerFees = 0.006;
const makerFees = 0.06;

export const scaledInRiskTradeAtom = atom((get) => {
  const balance = get(balanceAtom);

  const market = get(selectedMarketAtom);

  const qtyStepSize = market?.precision?.amount ?? 0.01;
  const tickSize = market?.precision?.price ?? 0.01;

  const side = get(tradeSideAtom);
  const risk = get(riskAtom);
  const takeProfit = get(tradeTakeProfitAtom);
  const scaleRatio = get(quantityScaledAtom);
  const easeRatio = get(priceScaleRatioAtom);
  const nbOrders = get(nbOrdersAtom);

  const from = pFloat(get(tradeEntryOrCurrentPriceAtom));
  const stop = pFloat(get(tradeStopLossAtom));

  const lot = (Math.max(from, stop) - Math.min(from, stop)) / nbOrders;
  const to = from > stop ? stop + lot : stop - lot;

  const priceRange = generatePriceRange({ from, to, nbOrders });
  const priceRangeEased = easeRange(priceRange, easeRatio, side);

  const scaleAvgPrice = mean(priceRangeEased);
  const avgPrice = 1 / ((1 - scaleRatio) / from + scaleRatio / scaleAvgPrice);

  const riskWithFees = risk - takerFees - makerFees;
  const riskInUSD = balance.total * (riskWithFees / 100);

  const priceDiff = side === OrderSide.Buy ? avgPrice - stop : stop - avgPrice;
  const totalSize = riskInUSD / priceDiff;

  const rawEntrySize = totalSize * (1 - scaleRatio);
  const rawScaleSize = totalSize * scaleRatio;

  const entryQty = adjust(rawEntrySize, qtyStepSize);
  const scaledInQty = adjust(rawScaleSize, qtyStepSize);
  const totalQty = adjust(totalSize, qtyStepSize);

  const scaledOrdersCount = entryQty ? nbOrders - 1 : nbOrders;
  const scaledSize = scaledInQty / scaledOrdersCount;

  const orders: Array<{
    size: number;
    price: number;
    stopLoss?: number;
    takeProfit?: number;
  }> = priceRangeEased.map((price, idx) => ({
    size: adjust(scaledSize, qtyStepSize),
    price: adjust(price, tickSize),
    stopLoss: idx === 0 ? stop : undefined,
  }));

  if (entryQty > 0) {
    orders[0].size = entryQty;
  }

  if (takeProfit && orders.length) {
    orders[0].takeProfit = pFloat(takeProfit);
  }

  return {
    entryQty: (entryQty || orders[0].size) > 0 ? entryQty || orders[0].size : 0,
    scaledInQty: scaledInQty > 0 ? scaledInQty : 0,
    totalQty: totalQty > 0 ? totalQty : 0,
    avgPrice,
    riskInUSD,
    risk,
    orders,
    side,
    stop,
    takeProfit,
  };
});

export const useScaledInRiskTrade = () => {
  const placeOrders = usePlaceOrders();
  const settings = useAtomValue(appSettingsAtom);

  const symbol = useAtomValue(selectedSymbolAtom);
  const { orders, side } = useAtomValue(scaledInRiskTradeAtom);

  const scaleIn = async () => {
    const orderOpts = orders.map((order) => ({
      side,
      symbol,
      price: order.price,
      amount: order.size,
      type: OrderType.Limit,
      takeProfit: order.takeProfit,
      stopLoss: order.stopLoss,
    }));

    // 验证并调整拆分订单（使用配置值）
    const { orders: validatedOrders, warnings } = validateAndAdjustSplitOrders(
      orderOpts,
      settings.trading.minOrderValueUSD ?? 1.2
    );
    if (warnings.length > 0) {
      console.warn('Scale Risk 订单调整警告:', warnings);
    }

    await placeOrders(validatedOrders);
  };

  return scaleIn;
};

