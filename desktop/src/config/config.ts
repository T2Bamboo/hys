import {invoke, isTauri} from '@tauri-apps/api/core';
import mergeWith from 'lodash/mergeWith';
import defaults from './defaults.json';
import darwin from './keymaps/darwin.json';
import linux from './keymaps/linux.json';
import win32 from './keymaps/win32.json';
import {getColorMap} from './colors';
import mapKeys from './map-keys';
import type {configOptions, rawConfig} from '../types/config';
import {activate, appOrder, appModules, modules, type Plugin} from '../plugins/hooks';
import {loadPlugin, type Package} from '../plugins/loader';
import notify from '../app/notify';
import {preparePlugins} from '../plugins/api';
import {useExtensions, type Installed, type LegacyItem} from '../plugins/manager';
import {host, win, lifecycle, resetHost, initializeWindow} from '../plugins/host';

type Snapshot = {
  path: string;
  settings: rawConfig;
  packages: Package[];
  extensions?: Installed[];
  legacy?: LegacyItem[];
  migrationAvailable?: boolean;
  compatibility?: boolean;
  revision?: string;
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

export function decorateValue<T>(name: string, input: T, plugins = appModules, strict = false): T {
  for (const plugin of plugins) {
    const hook = plugin.hooks[name];
    if (!hook) continue;
    try {
      const result = hook(structuredClone(input));
      if (!result || typeof result !== 'object' || Array.isArray(result) || 'then' in result) {
        throw new Error('Expected an object');
      }
      if (name === 'decorateConfig' && (!('profiles' in result) || !Array.isArray(result.profiles))) {
        throw new Error('Expected the complete configuration, including profiles');
      }
      if (strict && name === 'decorateKeymaps') mapKeys(result as NonNullable<rawConfig['keymaps']>);
      input = result as T;
    } catch (error) {
      if (strict) throw new Error(plugin.name + ' · ' + name + ': ' + error, {cause: error});
      notify(plugin.name, name + ': ' + error);
    }
  }
  return input;
}

// Hyper treats arrays such as shellArgs and profiles as complete replacements.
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

function translateLegacyCSS(css: string) {
  if (typeof css !== 'string') return '';
  return css
    .replace(/x-screen x-row(?=[ .{[])/g, '.xterm-rows > div')
    .replace(/\.cursor-node(?=[ .{[])/g, '.terminal-cursor')
    .replace(/::selection(?=[ .{[])/g, '.terminal .xterm-selection div')
    .replace(/x-screen a(?=[ .{[])/g, '.terminal a')
    .replace(/x-row a(?=[ .{[])/g, '.terminal a');
}

export function resolveProfile(raw: rawConfig, profile: string, plugins: Plugin[], strict = false): configOptions {
  const base = baseConfig(raw);
  const profileConfig = base.profiles.find(item => item.name === profile)?.config;
  const config = decorateValue('decorateConfig', mergeWith({}, base, profileConfig, replaceArrays), plugins, strict);
  return {
    ...config,
    css: translateLegacyCSS(config.css),
    termCSS: translateLegacyCSS(config.termCSS),
    colors: {...defaults.settings.colors, ...getColorMap(config.colors)}
  };
}

export function getConfig(profile = window.profileName) {
  return resolveProfile(settings, profile, appModules);
}

// Serialize activation across polling, manual reloads and npm validation.
// The network request itself does not hold up configuration changes.
function serialize<T>(change: () => Promise<T>) {
  const result = pending.then(change);
  pending = result.catch(() => {});
  return result;
}

function prepare(next: Snapshot, force: boolean, installing = false) {
  const raw = next.theme
    ? {...next.settings, config: mergeWith({}, next.theme, next.settings.config, replaceArrays) as configOptions}
    : next.settings;
  const base = baseConfig(raw);
  const pluginChange = force || JSON.stringify(next.packages) !== JSON.stringify(snapshot?.packages);
  const loaded = pluginChange ? next.packages.flatMap(pkg => {
    try {
      return [loadPlugin(pkg, host, platform)];
    } catch (error) {
      if (installing || pkg.native) throw new Error(pkg.name + ' · load: ' + error, {cause: error});
      notify(pkg.name, String(error));
      return modules.filter(old => old.name === pkg.name && old.local === pkg.local);
    }
  }) : modules;
  const ordered = appOrder(loaded);
  const inputKeys = mapKeys({...keys, ...next.settings.keymaps});
  const newKeys = mapKeys(decorateValue('decorateKeymaps', inputKeys, ordered, installing));
  if (installing) {
    for (const profile of base.profiles) resolveProfile(raw, profile.name, ordered, true);
  }
  return {next, raw, loaded, pluginChange, newKeys, defaultProfile: base.defaultProfile};
}

async function apply({next, raw, loaded, pluginChange, newKeys, defaultProfile}: ReturnType<typeof prepare>) {
  const firstLoad = !snapshot;
  const themeChanged = JSON.stringify(next.theme) !== JSON.stringify(snapshot?.theme);
  const oldMaterial = snapshot?.theme?.vibrancy;
  if (pluginChange) {
    preparePlugins(loaded).publish();
    lifecycle('onRendererUnload', modules);
    lifecycle('onUnload', appModules);
    resetHost();
    activate(loaded);
  }
  settings = raw;
  const migrationAvailable = Boolean(next.migrationAvailable);
  useExtensions.setState({
    migrationAvailable, installed: next.extensions ?? [], legacy: next.legacy ?? [], compatibility: Boolean(next.compatibility),
    ...(firstLoad && migrationAvailable ? {section: 'general' as const} : {})
  });
  for (const item of next.extensions ?? []) {
    if (item.error) notify(item.id, item.error);
  }
  lastFailure = '';
  window.profileName = new URLSearchParams(location.search).get('profile') || defaultProfile;
  keymaps = newKeys;
  // Window decorators can read app.config, including values supplied by other plugins.
  if (firstLoad && await initializeWindow(appModules) === 'redirected') return 'redirected' as const;
  snapshot = next;
  if (pluginChange) {
    lifecycle('onWindow', appModules);
    lifecycle('onApp', appModules);
    lifecycle('onRendererWindow', modules);
  }
  if ((themeChanged || pluginChange) && (next.theme?.vibrancy || (oldMaterial && !pluginChange))) {
    win.setVibrancy(next.theme?.vibrancy ?? null);
  }
  onChange();
}

export function reload(force = false) {
  return serialize(async () => {
    try {
      const next = isTauri() ? await invoke<Snapshot>('hys_config') :
        {path: '', settings: {}, packages: []} as Snapshot;
      // Do not repeatedly execute a broken local plugin on every polling tick.
      if (!force && JSON.stringify(next) === JSON.stringify(failedSnapshot ?? snapshot)) return;
      failedSnapshot = undefined;
      try {
        return await apply(prepare(next, force));
      } catch (error) {
        if (next.revision && next.packages.some(pkg => pkg.native)) {
          if (snapshot?.revision !== next.revision) {
            const result = await invoke<boolean>('recover_extensions', {revision: next.revision});
            if (result) {
              const recovered = await invoke<Snapshot>('hys_config');
              await apply(prepare(recovered, true));
              notify('Rolled back plugins', String(error));
              return;
            }
          }
          failedSnapshot = next;
          useExtensions.setState({installed: next.extensions ?? []});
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

export async function install() {
  const {id, config} = await invoke<{id: string; config: Snapshot}>('install_plugins');
  return serialize(async () => {
    let candidate;
    try {
      candidate = prepare(config, true, true);
    } catch (error) {
      await invoke('finish_plugin_install', {id, commit: false});
      throw error;
    }
    await invoke('finish_plugin_install', {id, commit: true});
    await apply(candidate);
    const active = modules.filter(plugin => !plugin.local).map(plugin => plugin.name + '@' + plugin.version);
    notify('Plugins updated', active.join(', ') || 'No active npm plugins');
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
