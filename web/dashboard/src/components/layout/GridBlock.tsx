import React, { useState } from 'react';
import { GripVertical } from 'lucide-react';
import { X } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export interface GridBlockProps {
  title: React.ReactNode;
  newWindow?: string;
  children?: React.ReactNode;
  movable?: boolean;
  onNewWindowOpen?: (window: Window) => void;
  onNewWindowClose?: () => void;
}

export const GridBlock: React.FC<GridBlockProps> = ({
  children,
  title,
  newWindow,
  movable = true,
  onNewWindowOpen,
  onNewWindowClose,
}) => {
  const [isWindowOpen, setIsWindowOpen] = useState(false);

  const handleWindowOpen = () => {
    setIsWindowOpen(true);
    onNewWindowOpen?.(window);
  };

  const handleWindowClose = () => {
    setIsWindowOpen(false);
    onNewWindowClose?.();
  };

  return (
    <>
      {/* 新窗口模式 */}
      {newWindow && isWindowOpen && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm">
          <Card className="h-full w-full">
            <CardHeader className="flex flex-row items-center justify-between border-b">
              <div className="text-sm font-semibold">{title}</div>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleWindowClose}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1 overflow-auto">
              {children}
            </CardContent>
          </Card>
        </div>
      )}

      {/* 正常模式 */}
      <Card className="w-full h-full flex flex-col overflow-hidden">
        <CardHeader className="flex flex-row items-center gap-2 border-b p-2">
          <div className="flex-1 flex items-center gap-2">
            {movable && (
              <div className="text-muted-foreground/50 flex-shrink-0 draggable cursor-move hover:text-muted-foreground transition-colors">
                <GripVertical className="w-4 h-4" />
              </div>
            )}
            <div className="flex-1 select-none text-sm font-semibold">
              {title}
            </div>
          </div>
        </CardHeader>

        {/* 内容区域 */}
        <CardContent className="flex-1 overflow-auto p-0">
          {children}
        </CardContent>
      </Card>
    </>
  );
};

