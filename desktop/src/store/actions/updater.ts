import {UPDATE_INSTALL, UPDATE_AVAILABLE} from '../constants/updater';
import type {HysActions} from '../../types/hys';
import rpc from '../../runtime/rpc';

export function installUpdate(): HysActions {
  return {
    type: UPDATE_INSTALL,
    effect: () => {
      rpc.emit('quit and install');
    }
  };
}

export function updateAvailable(version: string, notes: string, releaseUrl: string, canInstall: boolean): HysActions {
  return {
    type: UPDATE_AVAILABLE,
    version,
    notes,
    releaseUrl,
    canInstall
  };
}
