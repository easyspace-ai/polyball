// Hook to sync app settings with localStorage
import { useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { appSettingsAtom } from '@/app-settings';
import { saveAppSettings } from '@/services/storage-service';

/**
 * Hook to automatically save app settings to localStorage when they change
 * This should be called once at the root of the app
 */
export function useAppSettingsSync(): void {
  const settings = useAtomValue(appSettingsAtom);

  useEffect(() => {
    // Save settings to localStorage whenever they change
    saveAppSettings(settings);
  }, [settings]);
}

