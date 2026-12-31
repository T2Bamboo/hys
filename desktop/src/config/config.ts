import {invoke, isTauri} from '@tauri-apps/api/core';
import mergeWith from 'lodash/mergeWith';
import defaults from './defaults.json';
import darwin from './keymaps/darwin.json';
import linux from './keymaps/linux.json';
import win32 from './keymaps/win32.json';
import {getColorMap} from './colors';
import mapKeys from './map-keys';
import type {configOptions, rawConfig} from '../types/config';
import notify from '../app/notify';
import {activateScripts, type Script} from '../plugins/api';
import {useExtensions, type Installed} from '../plugins/manager';
import {setVibrancy} from './vibrancy';

type Snapshot = {
  settings: rawConfig;
  scripts: Script[];
  extensions: Installed[];
  revision: string;
  theme?: Partial<configOptions> & {vibrancy?: string};
};
const platform = /Mac/.test(navigator.platform) ? 'darwin' : /Win/.test(navigator.platform) ? 'win32' : 'linux';
const keys = {darwin, linux, win32}[platform];
let settings: rawConfig = {};
let snapshot: Snapshot | undefined;
let failedSnapshot: Snapshot | undefined;
let pending: Promise<unknown> = Promise.resolve();
let lastFailure = '';
let keymaps: Record<string, string[]> = {};
let onChange = () => {};
export const subscribe = (fn: () => void) => { onChange = fn; };
export const getKeymaps = () => keymaps;

function replaceArrays(_previous: unknown, next: unknown) {
  return Array.isArray(next) ? structuredClone(next) : undefined;
}

function baseConfig(raw: rawConfig) {
  const base = mergeWith({}, defaults.settings, {
    profiles: defaults.profiles.map(({name, settings}) => ({name, config: settings})),
    defaultProfile: defaults.defaultProfile
  }, raw.config, replaceArrays) as configOptions;
  if (platform === 'win32' && !base.shell && base.shellArgs?.length === 1 && base.shellArgs[0] === '--login') {
    base.shellArgs = [];
  }
  if (!base.profiles.length) base.profiles = [{name: 'default', config: {}}];
  if (!base.profiles.some(profile => profile.name === base.defaultProfile)) base.defaultProfile = base.profiles[0].name;
  return base;
}

export function getWorkspace() {
  return settings.config?.workingDirectory || '';
}

export async function chooseWorkspace(reset: boolean) {
  if (await invoke<boolean>('choose_workspace', {reset})) {
    await reload();
    if (lastFailure) throw new Error(lastFailure);
  }
}

export function resolveProfile(raw: rawConfig, profile: string): configOptions {
  const base = baseConfig(raw);
  const profileConfig = base.profiles.find(item => item.name === profile)?.config;
  const config = mergeWith({}, base, profileConfig, replaceArrays) as configOptions;
  return {...config, colors: {...defaults.settings.colors, ...getColorMap(config.colors)}};
}

export function getConfig(profile = window.profileName) {
  return resolveProfile(settings, profile);
}

// Serialize polling and manual changes so an older read cannot replace a newer one.
function serialize<T>(change: () => Promise<T>) {
  const result = pending.then(change);
  pending = result.catch(() => {});
  return result;
}

function apply(next: Snapshot, force: boolean) {
  const raw = next.theme
    ? {...next.settings, config: mergeWith({}, next.theme, next.settings.config, replaceArrays) as configOptions}
    : next.settings;
  const base = baseConfig(raw);
  const newKeys = mapKeys({...keys, ...raw.keymaps});
  if (force || JSON.stringify(next.scripts) !== JSON.stringify(snapshot?.scripts)) {
    activateScripts(next.scripts);
  }
  if (next.theme?.vibrancy !== snapshot?.theme?.vibrancy) {
    setVibrancy(next.theme?.vibrancy ?? null);
  }
  settings = raw;
  keymaps = newKeys;
  window.profileName = new URLSearchParams(location.search).get('profile') || base.defaultProfile;
  snapshot = next;
  lastFailure = '';
  useExtensions.setState({installed: next.extensions});
  for (const item of next.extensions) {
    if (item.error) notify(item.id, item.error);
  }
  onChange();
}

export function reload(force = false) {
  return serialize(async () => {
    try {
      const next = isTauri() ? await invoke<Snapshot>('hys_config') :
        {settings: {}, scripts: [], extensions: [], revision: ''};
      // Do not repeatedly execute a broken local plugin on every polling tick.
      if (!force && JSON.stringify(next) === JSON.stringify(failedSnapshot ?? snapshot)) return;
      failedSnapshot = undefined;
      try {
        apply(next, force);
      } catch (error) {
        if (next.revision && next.scripts.length) {
          if (snapshot?.revision !== next.revision) {
            const result = await invoke<boolean>('recover_extensions', {revision: next.revision});
            if (result) {
              const recovered = await invoke<Snapshot>('hys_config');
              apply(recovered, true);
              notify('Rolled back plugins', String(error));
              return;
            }
          }
          failedSnapshot = next;
          useExtensions.setState({installed: next.extensions});
        }
        throw error;
      }
    } catch (error) {
      if (lastFailure !== String(error)) notify('Hys configuration', String(error));
      lastFailure = String(error);
      if (!snapshot) {
        window.profileName = 'default';
        keymaps = mapKeys(keys);
      }
    }
  });
}

export async function changeExtensions(args: string[]) {
  const result = await invoke<{warnings: string[]; revision: string}>('extension_action', {args});
  await reload();
  if (failedSnapshot || snapshot?.revision !== result.revision) {
    throw new Error(lastFailure || 'Plugin change failed or was superseded. Check Hys notifications.');
  }
  return result.warnings;
}
