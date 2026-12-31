import {invoke} from '@tauri-apps/api/core';
import {create} from 'zustand';
import notify from '../app/notify';

export const useVibrancy = create(() => false);
let pending = Promise.resolve();

export function setVibrancy(style: string | null) {
  pending = pending
    .then(() => invoke<boolean>('vibrancy', {style}))
    .then(active => useVibrancy.setState(active))
    .catch(error => notify('Vibrancy', String(error)));
}
