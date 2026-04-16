import { useAtomValue } from 'jotai';
import React from 'react';
import dayjs from 'dayjs';
import { Virtuoso } from 'react-virtuoso';
import { cn } from '@/lib/utils';
import { GridBlock } from '@/components/layout/GridBlock';
import type { Log } from '@/hooks/use-logs.hooks';
import { LogSeverity, logsAtom } from '@/hooks/use-logs.hooks';

const LogMessageComponent = ({ log }: { log: Log }) => {
  const topic = /^(\[.*?\])/.exec(log.message)?.[1];
  const message = log.message.replace(topic || '', '').trim();

  return (
    <div key={log.id} className="font-mono text-[13px] flex">
      <span className="text-muted-foreground/50 shrink-0">
        [{dayjs(log.timestamp).format('hh:mm:ss.SSS A')}]
      </span>
      {topic && (
        <span className="ml-2 text-muted-foreground/30 shrink-0">
          {topic.replace('[', '').replace(']', '')}
        </span>
      )}
      <span
        className={cn('ml-2', {
          'text-foreground/90': log.type === LogSeverity.Info,
          'text-red-500': log.type === LogSeverity.Error,
          'text-orange-500': log.type === LogSeverity.Warning,
        })}
      >
        {message}
      </span>
    </div>
  );
};

export const LogsComponent = () => {
  const logs = useAtomValue(logsAtom);

  return (
    <GridBlock title={<div className="font-bold">Terminal logs</div>}>
      <div className="bg-muted/30 w-full h-full p-2">
        <Virtuoso
          data={logs}
          totalCount={logs.length}
          className="h-full"
          increaseViewportBy={{ top: 200, bottom: 200 }}
          itemContent={(_index, item) => <LogMessageComponent log={item} />}
        />
      </div>
    </GridBlock>
  );
};

