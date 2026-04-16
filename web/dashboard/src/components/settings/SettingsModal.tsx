import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AccountsComponent } from './AccountsComponent';
import { GeneralSettings } from './GeneralSettings';
import { ShortcutsSettings } from './ShortcutsSettings';
import { NewsTradingSettings } from './NewsTradingSettings';
import { DebugSettings } from './DebugSettings';
import { Settings, Key, Newspaper, User, Bug } from 'lucide-react';

type SettingsTab = 'general' | 'accounts' | 'shortcuts' | 'news-trading' | 'debug';

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
  { id: 'general', label: '通用', icon: <Settings className="h-4 w-4" /> },
  { id: 'accounts', label: '账户', icon: <User className="h-4 w-4" /> },
  { id: 'shortcuts', label: '快捷键', icon: <Key className="h-4 w-4" /> },
  { id: 'news-trading', label: '新闻交易', icon: <Newspaper className="h-4 w-4" /> },
  { id: 'debug', label: '调试', icon: <Bug className="h-4 w-4" /> },
];

export const SettingsModal = ({ open, onOpenChange }: SettingsModalProps) => {
  const { t } = useTranslation('settings');
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');

  const renderContent = () => {
    switch (activeTab) {
      case 'general':
        return <GeneralSettings />;
      case 'accounts':
        return <AccountsComponent />;
      case 'shortcuts':
        return <ShortcutsSettings />;
      case 'news-trading':
        return <NewsTradingSettings />;
      case 'debug':
        return <DebugSettings />;
      default:
        return <GeneralSettings />;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b">
          <DialogTitle>{t('title')}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-1 overflow-hidden">
          {/* Left Navigation */}
          <div className="w-48 border-r flex-shrink-0 flex flex-col">
            <nav className="flex-1 p-2 space-y-1">
              {tabs.map((tab) => (
                <Button
                  key={tab.id}
                  variant={activeTab === tab.id ? 'secondary' : 'ghost'}
                  className={cn(
                    'w-full justify-start gap-2',
                    activeTab === tab.id && 'bg-primary/10 text-primary'
                  )}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.icon}
                  {tab.label}
                </Button>
              ))}
            </nav>
          </div>

          {/* Right Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {renderContent()}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

