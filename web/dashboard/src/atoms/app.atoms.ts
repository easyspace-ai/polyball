import { atom } from 'jotai';
import { focusAtom } from 'jotai-optics';
import { appSettingsAtom } from '../app-settings';

export const layoutsAtom = focusAtom(appSettingsAtom, (o) =>
  o.prop('layouts')
);

export const privacyAtom = focusAtom(appSettingsAtom, (o) =>
  o.prop('global').prop('privacy')
);

export const soundAtom = focusAtom(appSettingsAtom, (o) =>
  o.prop('global').prop('sound')
);

export const previewAtom = focusAtom(appSettingsAtom, (o) =>
  o.prop('global').prop('preview')
);

export const utcAtom = focusAtom(appSettingsAtom, (o) =>
  o.prop('global').prop('utc')
);

export const hiddenBlocksAtom = focusAtom(appSettingsAtom, (o) =>
  o.prop('global').prop('hiddenBlocks')
);

export const isMutedAtom = atom(false);

