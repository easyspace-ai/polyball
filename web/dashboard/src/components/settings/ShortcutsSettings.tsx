import { useState, useEffect } from 'react';
import { useAtom } from 'jotai';
import { appSettingsAtom } from '@/app-settings';
import { useAppSettingsSync } from '@/hooks/use-app-settings-sync';
import { Separator } from '@/components/ui/separator';

type Shortcuts = typeof appSettingsAtom['_value']['shortcuts'];

const shortcutsLayout: Array<{
  category: string;
  shortcuts: Partial<Record<keyof Shortcuts, string>>;
}> = [
  {
    category: '通用',
    shortcuts: {
      toggleSettings: '打开设置',
      togglePrivacy: '切换隐私模式',
      toggleSound: '切换声音',
      togglePreview: '切换预览交易图表线',
      toggleFavorite: '切换收藏的标的',
    },
  },
  {
    category: '图表',
    shortcuts: {
      cycleTimeframes: '切换图表时间周期',
    },
  },
  {
    category: '标的',
    shortcuts: {
      searchFocus: '聚焦搜索标的',
    },
  },
  {
    category: '持仓',
    shortcuts: {
      nextPosition: '选择下一个持仓',
      previousPosition: '选择上一个持仓',
    },
  },
  {
    category: '交易',
    shortcuts: {
      scaleByRiskFocus: '选择按风险分批交易',
      scaleBySizeFocus: '选择按数量分批交易',
      allInOneFocus: '选择一体化交易',
      simpleTrade: '选择简单订单',
      twapTrade: '选择 TWAP 订单',
      chaseTrade: '选择追价订单',
    },
  },
  {
    category: '新闻',
    shortcuts: {
      selectFirstNews: '选择第一条新闻',
      nextNews: '选择下一条新闻',
      previousNews: '选择上一条新闻',
      buyNews: '买入新闻',
      sellNews: '卖出新闻',
    },
  },
];

export const ShortcutsSettings = () => {
  const [settings, setSettings] = useAtom(appSettingsAtom);
  const [editing, setEditing] = useState(false);
  useAppSettingsSync();

  const updateShortcuts = (updates: Partial<typeof settings.shortcuts>) => {
    setSettings((prev) => ({
      ...prev,
      shortcuts: { ...prev.shortcuts, ...updates },
    }));
  };

  const handleChangeKeycap = (shortcutKey: keyof Shortcuts) => {
    if (!editing) {
      setEditing(true);

      const selectedKeys: string[] = [];

      const listener = ({ key }: KeyboardEvent) => {
        if (!selectedKeys.includes(key)) {
          selectedKeys.push(key);
        }
      };

      const listener2 = () => {
        updateShortcuts({ [shortcutKey]: selectedKeys });
        setEditing(false);
        window.removeEventListener('keydown', listener);
        window.removeEventListener('keyup', listener2);
      };

      window.addEventListener('keydown', listener);
      window.addEventListener('keyup', listener2);
    }
  };

  const formatKeys = (keys: string[]) => {
    return keys.map((key) => {
      // 格式化按键显示
      if (key.startsWith('Key')) return key.replace('Key', '');
      if (key.startsWith('Digit')) return key.replace('Digit', '');
      if (key === 'ArrowUp') return '↑';
      if (key === 'ArrowDown') return '↓';
      if (key === 'ArrowLeft') return '←';
      if (key === 'ArrowRight') return '→';
      return key;
    }).join(' + ');
  };

  return (
    <div className="space-y-6 px-2 py-4 relative">
      {editing && (
        <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-10">
          <div className="bg-primary/90 text-primary-foreground rounded-md text-center font-semibold px-6 py-3 shadow-lg">
            按下并释放按键以更改快捷键。
          </div>
        </div>
      )}
      <div className={editing ? 'blur-sm pointer-events-none' : ''}>
        <div>
          <h3 className="text-lg font-semibold mb-1">快捷键</h3>
          <p className="text-sm text-muted-foreground mb-4">
            您可以根据喜好调整快捷键。
            <br />
            快捷键是全局的，在应用的任何地方都有效。
          </p>
        </div>

        <div className="space-y-4">
          {shortcutsLayout.map(({ category, shortcuts }) => (
            <div key={category}>
              <h4 className="text-base font-semibold mb-2">{category}</h4>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(shortcuts).map(([shortcut, description]) => (
                  <div
                    key={shortcut}
                    className="flex items-center justify-between border rounded-md px-3 py-2 hover:bg-muted/50 cursor-pointer transition-colors"
                    onClick={() => handleChangeKeycap(shortcut as keyof Shortcuts)}
                  >
                    <div className="text-sm text-muted-foreground">
                      {description}
                    </div>
                    <div className="flex items-center gap-1">
                      {settings.shortcuts[shortcut as keyof Shortcuts]?.map((key, idx) => (
                        <span key={key}>
                          {idx > 0 && <span className="mx-1 text-muted-foreground">+</span>}
                          <kbd className="px-2 py-1 text-xs font-mono bg-muted border rounded">
                            {formatKeys([key])}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <Separator className="my-4" />
            </div>
          ))}
        </div>

        <p className="text-xs text-muted-foreground mt-4">
          买入/卖出新闻的快捷键需要在新闻交易设置中启用。
        </p>
      </div>
    </div>
  );
};

