import React, { useState } from 'react';
import { useAtom } from 'jotai';
import { LayoutGrid } from 'lucide-react';
import { AppBlock } from '@/app-settings';
import { hiddenBlocksAtom } from '@/atoms/app.atoms';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

const blockLabels: Record<AppBlock, string> = {
  [AppBlock.Chart]: '图表',
  [AppBlock.Positions]: '持仓',
  [AppBlock.Orders]: '订单',
  [AppBlock.Account]: '账户',
  [AppBlock.Trade]: '交易',
  [AppBlock.Tickers]: '行情',
  [AppBlock.TickerInfo]: '行情信息',
  [AppBlock.News]: '新闻',
  [AppBlock.Logs]: '日志',
  [AppBlock.OrderBook]: '订单簿',
};

// 只显示实际存在的组件
const availableBlocks: AppBlock[] = [
  AppBlock.Chart,
  AppBlock.Positions,
  AppBlock.Orders,
  AppBlock.Trade,
  AppBlock.OrderBook,
];

export const LayoutMenu: React.FC = () => {
  const [hiddenBlocks, setHiddenBlocks] = useAtom(hiddenBlocksAtom);
  const [open, setOpen] = useState(false);

  const toggleBlock = (block: AppBlock) => {
    if (hiddenBlocks.includes(block)) {
      setHiddenBlocks(hiddenBlocks.filter((b) => b !== block));
    } else {
      setHiddenBlocks([...hiddenBlocks, block]);
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">
          <LayoutGrid className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>布局控制</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {availableBlocks.map((block) => (
          <DropdownMenuItem
            key={block}
            className="flex items-center justify-between cursor-pointer"
            onSelect={(e) => {
              e.preventDefault();
              toggleBlock(block);
            }}
          >
            <Label htmlFor={`block-${block}`} className="cursor-pointer">
              {blockLabels[block]}
            </Label>
            <Switch
              id={`block-${block}`}
              checked={!hiddenBlocks.includes(block)}
              onCheckedChange={() => toggleBlock(block)}
            />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

