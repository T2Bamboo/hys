import type {configOptions} from '../../types/config';
import {CONFIG_LOAD, CONFIG_RELOAD} from '../constants/config';
import type {HysActions} from '../../types/hys';

export function loadConfig(config: configOptions): HysActions {
  return {
    type: CONFIG_LOAD,
    config
  };
}

export function reloadConfig(config: configOptions): HysActions {
  const now = Date.now();
  return {
    type: CONFIG_RELOAD,
    config,
    now
  };
}
