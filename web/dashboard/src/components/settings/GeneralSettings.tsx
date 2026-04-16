import { useAtom, useSetAtom } from 'jotai';
import { appSettingsAtom, layoutsAtom, defaultSettings } from '@/app-settings';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { useAppSettingsSync } from '@/hooks/use-app-settings-sync';
import { aioTradesSizesAtom } from '@/hooks/trade/use-aio-trade.hooks';
import { pFloat } from '@/utils/parse-float.utils';
import { toUSD } from '@/utils/to-usd.utils';
import { Separator } from '@/components/ui/separator';

const priceTypes = [
  { value: 'ask', label: 'Ask price' },
  { value: 'bid', label: 'Bid price' },
  { value: 'last', label: 'Last price' },
];

export const GeneralSettings = () => {
  const [settings, setSettings] = useAtom(appSettingsAtom);
  const [aioTradesSizes, setAioTradesSizes] = useAtom(aioTradesSizesAtom);
  const setLayouts = useSetAtom(layoutsAtom);
  useAppSettingsSync();

  const updateTrading = (updates: Partial<typeof settings.trading>) => {
    setSettings((prev) => ({
      ...prev,
      trading: { ...prev.trading, ...updates },
    }));
  };

  const handleSizeChange = (index: number) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = pFloat(e.target.value);
    setAioTradesSizes((prev) => {
      const next = [...prev];
      next[index] = {
        value,
        label: toUSD(value).replace('.00', ''),
      };
      return next;
    });
  };

  const resetGrid = () => {
    setLayouts(defaultSettings.layouts);
  };

  return (
    <div className="space-y-6 px-2 py-4">
      {/* Order Price Settings */}
      <div>
        <h3 className="text-lg font-semibold mb-1">订单价格设置</h3>
        <p className="text-sm text-muted-foreground mb-4">
          创建限价单时使用的买入/卖出价格。
          <br />
          例如，当你开新仓（第一个入场订单）时。
          <br />
          或者增加/减少持仓大小时。
        </p>
        <div className="space-y-4 w-2/3">
          <div className="flex items-center gap-4">
            <Label className="w-1/4 font-semibold">买入价格</Label>
            <Select
              value={settings.trading.buyInto}
              onValueChange={(value: 'ask' | 'bid' | 'last') => updateTrading({ buyInto: value })}
            >
              <SelectTrigger className="w-3/4">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {priceTypes.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label === 'Ask price' ? '卖价' : type.label === 'Bid price' ? '买价' : '最新价'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-4">
            <Label className="w-1/4 font-semibold">卖出价格</Label>
            <Select
              value={settings.trading.sellInto}
              onValueChange={(value: 'ask' | 'bid' | 'last') => updateTrading({ sellInto: value })}
            >
              <SelectTrigger className="w-3/4">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {priceTypes.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label === 'Ask price' ? '卖价' : type.label === 'Bid price' ? '买价' : '最新价'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Separator />

      {/* Normal Mode Buy Price Offset */}
      <div>
        <h3 className="text-lg font-semibold mb-1">普通模式买入价格偏移</h3>
        <p className="text-sm text-muted-foreground mb-4">
          在普通模式下买入时，自动在当前价格基础上加上此偏移值（美分）。
          <br />
          例如：当前价为 37¢，偏移值为 5，则买入价格为 42¢。
        </p>
        <div className="flex items-center gap-4 w-2/3">
          <Label className="w-1/4 font-semibold">价格偏移（美分）</Label>
          <Input
            type="number"
            value={settings.trading.normalBuyPriceOffset ?? 5}
            onChange={(e) => {
              const value = parseFloat(e.target.value) || 0;
              updateTrading({ normalBuyPriceOffset: value });
            }}
            className="w-1/3 font-mono"
            min="0"
            step="1"
          />
          <span className="text-sm text-muted-foreground">
            买入时在当前价基础上加上的美分数值
          </span>
        </div>
      </div>

      <Separator />

      {/* Max Risk Setting */}
      <div>
        <h3 className="text-lg font-semibold mb-1">最大风险设置</h3>
        <p className="text-sm text-muted-foreground mb-4">
          单笔交易可承担的最大风险。
          <br />
          （占账户大小的百分比）
        </p>
        <div className="flex items-center gap-4 w-2/3">
          <Slider
            value={[settings.trading.maxRisk]}
            onValueChange={([value]) => updateTrading({ maxRisk: value })}
            min={0.25}
            max={100}
            step={0.25}
            className="flex-1"
          />
          <div className={`w-20 text-center font-mono text-sm ${
            settings.trading.maxRisk < 5 ? 'text-green-500' :
            settings.trading.maxRisk < 20 ? 'text-orange-500' :
            'text-red-500'
          }`}>
            ({settings.trading.maxRisk.toFixed(2)}%)
          </div>
        </div>
      </div>

      <Separator />

      {/* Fatfinger Protection */}
      <div>
        <h3 className="text-lg font-semibold mb-1">误操作保护</h3>
        <p className="text-sm text-muted-foreground mb-4">
          最大订单大小（USD），输入 0 或清空字段以禁用。
        </p>
        <Input
          type="text"
          value={settings.trading.fatFingerProtection}
          onChange={(e) => {
            const value = e.target.value;
            if (value === '' || !isNaN(pFloat(value))) {
              updateTrading({ fatFingerProtection: value });
            }
          }}
          placeholder="0"
          className="w-1/3 font-mono"
        />
      </div>

      <Separator />

      {/* Size Presets */}
      <div>
        <h3 className="text-lg font-semibold mb-1">数量预设</h3>
        <p className="text-sm text-muted-foreground mb-4">
          用于快速"一体化"交易按钮的 USD 数量。
        </p>
        <div className="flex items-center gap-2 w-2/3">
          {aioTradesSizes.map((size, index) => (
            <Input
              key={index}
              type="text"
              value={size.value}
              onChange={handleSizeChange(index)}
              className="w-1/4 font-mono text-center"
            />
          ))}
        </div>
      </div>

      <Separator />

      {/* Scale Size Sell Settings */}
      <div>
        <h3 className="text-lg font-semibold mb-1">按数量分批卖出设置</h3>
        <p className="text-sm text-muted-foreground mb-4">
          配置按数量分批卖出策略的默认参数，用于快速批量下单。
        </p>
        <div className="space-y-4 w-2/3">
          <div className="flex items-center gap-4">
            <Label className="w-1/3 font-semibold">价格偏移（美分）</Label>
            <Input
              type="number"
              value={settings.scaleSizeSell.priceOffset}
              onChange={(e) => {
                const value = parseFloat(e.target.value) || 0;
                setSettings((prev) => ({
                  ...prev,
                  scaleSizeSell: { ...prev.scaleSizeSell, priceOffset: value },
                }));
              }}
              className="w-1/3 font-mono"
              min="0"
              step="0.1"
            />
            <span className="text-sm text-muted-foreground">
              从当前价格向上偏移的点数
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Label className="w-1/3 font-semibold">价格区间（美分）</Label>
            <Input
              type="number"
              value={settings.scaleSizeSell.priceRange}
              onChange={(e) => {
                const value = parseFloat(e.target.value) || 0;
                setSettings((prev) => ({
                  ...prev,
                  scaleSizeSell: { ...prev.scaleSizeSell, priceRange: value },
                }));
              }}
              className="w-1/3 font-mono"
              min="0"
              step="0.1"
            />
            <span className="text-sm text-muted-foreground">
              价格区间的范围（从价格到到价格）
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Label className="w-1/3 font-semibold">默认订单数量</Label>
            <Input
              type="number"
              value={settings.scaleSizeSell.defaultOrders}
              onChange={(e) => {
                const value = parseInt(e.target.value) || 10;
                setSettings((prev) => ({
                  ...prev,
                  scaleSizeSell: { ...prev.scaleSizeSell, defaultOrders: value },
                }));
              }}
              className="w-1/3 font-mono"
              min="2"
              max="50"
            />
            <span className="text-sm text-muted-foreground">
              默认创建的订单数量
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Label className="w-1/3 font-semibold">默认分布模式</Label>
            <Select
              value={settings.scaleSizeSell.defaultDistribution}
              onValueChange={(value: 'uniform' | 'linear' | 'increasing' | 'decreasing') => {
                setSettings((prev) => ({
                  ...prev,
                  scaleSizeSell: { ...prev.scaleSizeSell, defaultDistribution: value },
                }));
              }}
            >
              <SelectTrigger className="w-1/3">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="uniform">均匀分布</SelectItem>
                <SelectItem value="linear">线性分布</SelectItem>
                <SelectItem value="increasing">递增分布</SelectItem>
                <SelectItem value="decreasing">递减分布</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Separator />

      {/* Chase Strategy Settings */}
      <div>
        <h3 className="text-lg font-semibold mb-1">追价策略设置</h3>
        <p className="text-sm text-muted-foreground mb-4">
          配置追价策略的默认参数。
        </p>
        <div className="space-y-4 w-2/3">
          <div className="flex items-center gap-4">
            <Label className="w-1/3 font-semibold">默认持续时间（秒）</Label>
            <Input
              type="number"
              value={settings.chase.defaultDuration}
              onChange={(e) => {
                const value = parseInt(e.target.value) || 60;
                setSettings((prev) => ({
                  ...prev,
                  chase: { ...prev.chase, defaultDuration: value },
                }));
              }}
              className="w-1/3 font-mono"
              min="0"
              step="1"
            />
            <span className="text-sm text-muted-foreground">
              默认追价持续时间，0 表示无限制
            </span>
          </div>
        </div>
      </div>

      <Separator />

      {/* Reset Interface */}
      <div>
        <h3 className="text-lg font-semibold mb-1">重置界面</h3>
        <p className="text-sm text-muted-foreground mb-4">
          将界面重置为默认设置（包括区块布局）。
        </p>
        <Button onClick={resetGrid} variant="outline">
          重置
        </Button>
      </div>
    </div>
  );
};

