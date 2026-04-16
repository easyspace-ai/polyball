import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMarketConfigContext } from '@/contexts/MarketConfigContext';
import { Loader2 } from 'lucide-react';
import { MarketSelector } from './MarketSelector';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface MarketConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const MarketConfigDialog: React.FC<MarketConfigDialogProps> = ({ open, onOpenChange }) => {
  const { config, setConfig, isLoading } = useMarketConfigContext();
  const [customSlug, setCustomSlug] = useState(config.customSlug || '');
  const [mode, setMode] = useState<'preset' | 'custom'>('preset');

  const handleSave = () => {
    if (mode === 'preset') {
      setConfig({
        symbol: config.symbol,
        period: config.period,
        customSlug: undefined,
      });
    } else {
      if (customSlug.trim()) {
        setConfig({
          symbol: config.symbol,
          period: config.period,
          customSlug: customSlug.trim(),
        });
      }
    }
    onOpenChange(false);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSave();
    }
  };

  const exampleSlugs = [
    'will-bitcoin-btc-be-above-70000-on-2025-01-31',
    'will-ethereum-eth-be-above-3000-on-2025-01-31',
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>配置市场</DialogTitle>
          <DialogDescription>
            选择预设市场（BTC/ETH + 15分钟/1小时）或输入自定义市场 slug
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <Tabs value={mode} onValueChange={(v) => setMode(v as 'preset' | 'custom')}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="preset">预设市场</TabsTrigger>
              <TabsTrigger value="custom">自定义市场</TabsTrigger>
            </TabsList>

            <TabsContent value="preset" className="space-y-4">
              <div className="space-y-2">
                <Label>选择币种和周期</Label>
                <MarketSelector />
                <p className="text-xs text-muted-foreground">
                  系统会自动根据当前时间生成对应的市场 slug
                </p>
              </div>
            </TabsContent>

            <TabsContent value="custom" className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="slug">市场 Slug</Label>
                <Input
                  id="slug"
                  placeholder="例如: will-bitcoin-btc-be-above-70000-on-2025-01-31"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  onKeyPress={handleKeyPress}
                  disabled={isLoading}
                />
                <p className="text-xs text-muted-foreground">
                  市场 slug 是 Polymarket 市场的唯一标识符
                </p>
              </div>

              <div className="space-y-2">
                <Label>示例市场（点击快速填充）</Label>
                <div className="flex flex-col gap-2">
                  {exampleSlugs.map((exampleSlug) => (
                    <Button
                      key={exampleSlug}
                      variant="outline"
                      size="sm"
                      onClick={() => setCustomSlug(exampleSlug)}
                      className="justify-start text-left"
                    >
                      {exampleSlug}
                    </Button>
                  ))}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleSave} disabled={isLoading}>
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            保存
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

