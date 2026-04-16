import { atom } from 'jotai';
import { nanoid } from 'nanoid';

export enum LogSeverity {
  Info = 'info',
  Warning = 'warning',
  Error = 'error',
}

export interface Log {
  id: string;
  message: string;
  timestamp: number;
  type: LogSeverity;
}

const genId = () => nanoid().replace(/-|_/g, '');

export const logsStorageAtom = atom<Log[]>([]);

export const logsAtom = atom(
  (get) => get(logsStorageAtom).slice().reverse(),
  (_get, set, message: string, type: LogSeverity = LogSeverity.Info) =>
    set(logsStorageAtom, (logs) =>
      logs.concat({ id: genId(), message, timestamp: Date.now(), type })
    )
);

export const clearLogsAtom = atom(null, (_get, set) =>
  set(logsStorageAtom, [])
);

