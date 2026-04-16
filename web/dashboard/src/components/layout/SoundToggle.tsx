import React from 'react';
import { useAtom } from 'jotai';
import { Volume2, VolumeX } from 'lucide-react';
import { soundAtom } from '@/atoms/app.atoms';
import { Button } from '@/components/ui/button';

export const SoundToggle: React.FC = () => {
  const [sound, setSound] = useAtom(soundAtom);

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setSound(!sound)}
      aria-label={sound ? '静音' : '开启声音'}
    >
      {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
    </Button>
  );
};

