import { useState } from 'react';
import { useAtomValue } from 'jotai';
import { appSettingsAtom } from '@/app-settings';
import { Button } from '@/components/ui/button';
import { Download, Volume2, CheckCircle2, AlertCircle, Bell } from 'lucide-react';
import { playOrderFilledSound, playOrderPlacedSound, playErrorSound, playNewsAlertSound } from '@/utils/sounds';
import { toast } from 'react-toastify';

export const DebugSettings = () => {
  const settings = useAtomValue(appSettingsAtom);
  const [testingSound, setTestingSound] = useState<string | null>(null);

  const handleDownload = () => {
    const debug = {
      settings,
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
    };
    const blob = new Blob([JSON.stringify(debug, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'debug.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleTestSound = async (soundType: 'filled' | 'placed' | 'error' | 'news') => {
    setTestingSound(soundType);
    
    try {
      switch (soundType) {
        case 'filled':
          await playOrderFilledSound();
          toast.success('订单成交声音播放成功');
          break;
        case 'placed':
          await playOrderPlacedSound();
          toast.success('下单声音播放成功');
          break;
        case 'error':
          await playErrorSound();
          toast.success('错误声音播放成功');
          break;
        case 'news':
          await playNewsAlertSound();
          toast.success('新闻提醒声音播放成功');
          break;
      }
    } catch (error) {
      console.error('Sound test error:', error);
      toast.error(`声音播放失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setTimeout(() => setTestingSound(null), 500);
    }
  };

  return (
    <div className="space-y-6 px-2 py-4">
      <div>
        <h3 className="text-lg font-semibold mb-1">声音测试</h3>
        <p className="text-sm text-muted-foreground mb-4">
          测试各种声音提醒是否正常工作。
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Button 
            onClick={() => handleTestSound('filled')} 
            variant="outline"
            className="justify-start"
            disabled={testingSound !== null}
          >
            <CheckCircle2 className="h-4 w-4 mr-2" />
            {testingSound === 'filled' ? '播放中...' : '订单成交声音'}
          </Button>
          <Button 
            onClick={() => handleTestSound('placed')} 
            variant="outline"
            className="justify-start"
            disabled={testingSound !== null}
          >
            <Volume2 className="h-4 w-4 mr-2" />
            {testingSound === 'placed' ? '播放中...' : '下单声音'}
          </Button>
          <Button 
            onClick={() => handleTestSound('error')} 
            variant="outline"
            className="justify-start"
            disabled={testingSound !== null}
          >
            <AlertCircle className="h-4 w-4 mr-2" />
            {testingSound === 'error' ? '播放中...' : '错误声音'}
          </Button>
          <Button 
            onClick={() => handleTestSound('news')} 
            variant="outline"
            className="justify-start"
            disabled={testingSound !== null}
          >
            <Bell className="h-4 w-4 mr-2" />
            {testingSound === 'news' ? '播放中...' : '新闻提醒声音'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          提示：如果声音无法播放，请检查浏览器是否允许自动播放音频，或查看浏览器控制台的错误信息。
        </p>
      </div>

      <div>
        <h3 className="text-lg font-semibold mb-1">调试信息</h3>
        <p className="text-sm text-muted-foreground mb-4">
          仅在要求时分享这些调试信息。
        </p>
        <Button onClick={handleDownload} variant="outline">
          <Download className="h-4 w-4 mr-2" />
          下载 debug.json
        </Button>
      </div>
    </div>
  );
};

