import { useAtom } from 'jotai';
import { appSettingsAtom } from '@/app-settings';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { useAppSettingsSync } from '@/hooks/use-app-settings-sync';
import { pFloat } from '@/utils/parse-float.utils';

export enum NewsTradeType {
  Market = 'market',
  Limit = 'limit',
  Twap = 'twap',
  Chase = 'chase',
}

export const NewsTradingSettings = () => {
  const [settings, setSettings] = useAtom(appSettingsAtom);
  useAppSettingsSync();

  const updateNewsTrading = (updates: Partial<typeof settings.newsTrading>) => {
    setSettings((prev) => ({
      ...prev,
      newsTrading: { ...prev.newsTrading, ...updates },
    }));
  };

  return (
    <div className="space-y-6 px-2 py-4">
      {/* Order Type */}
      <div>
        <h3 className="text-lg font-semibold mb-1">订单类型</h3>
        <p className="text-sm text-muted-foreground mb-4">
          从新闻流交易时使用的订单类型。
        </p>
        <Select
          value={settings.newsTrading.orderType || NewsTradeType.Market}
          onValueChange={(value: NewsTradeType) => updateNewsTrading({ orderType: value })}
          className="w-1/3"
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NewsTradeType.Market}>MARKET</SelectItem>
            <SelectItem value={NewsTradeType.Limit}>LIMIT</SelectItem>
            <SelectItem value={NewsTradeType.Twap}>TWAP</SelectItem>
            <SelectItem value={NewsTradeType.Chase}>CHASE</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Separator />

      {/* Default Size */}
      <div>
        <h3 className="text-lg font-semibold mb-1">默认数量</h3>
        <p className="text-sm text-muted-foreground mb-4">
          在买入/卖出输入框中预填充的默认 USD 数量。
          <br />
          当您直接从新闻流更新数量时，它将按代币保存。
        </p>
        <Input
          type="text"
          value={settings.newsTrading.shortcutBuySellSize}
          onChange={(e) => {
            const value = pFloat(e.target.value);
            if (!isNaN(value)) {
              updateNewsTrading({ shortcutBuySellSize: value });
            }
          }}
          className="w-1/4 font-mono text-center"
          placeholder="1000"
        />
      </div>

      <Separator />

      {/* Size Presets */}
      <div>
        <h3 className="text-lg font-semibold mb-1">数量预设</h3>
        <p className="text-sm text-muted-foreground mb-4">
          在新闻交易和"一体化"交易表单中使用的 USD 数量。
          <br />
          （输入 0 将禁用该预设）
        </p>
        <div className="flex items-center gap-2 w-2/3">
          {settings.newsTrading.sizePresets.map((preset, index) => (
            <Input
              key={index}
              type="text"
              value={preset}
              onChange={(e) => {
                const value = pFloat(e.target.value);
                if (!isNaN(value)) {
                  const newPresets = [...settings.newsTrading.sizePresets];
                  newPresets[index] = value;
                  updateNewsTrading({ sizePresets: newPresets });
                }
              }}
              placeholder="0"
              className="w-1/4 font-mono text-center"
            />
          ))}
        </div>
      </div>
    </div>
  );
};

