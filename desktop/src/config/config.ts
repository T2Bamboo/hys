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
import {parseHyperConfig} from './import-hyper';
import {host, lifecycle, resetHost, initializeWindow} from '../plugins/host';

type Snapshot = {path: string; settings: rawConfig; packages: Package[]};
const platform = /Mac/.test(navigator.platform) ? 'darwin' : /Win/.test(navigator.platform) ? 'win32' : 'linux';
const keys = {darwin, linux, win32}[platform];
let settings: rawConfig = {};
let snapshot: Snapshot | undefined;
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
  const base = mergeWith({}, defaults.config, raw.config, replaceArrays) as configOptions;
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
    colors: {...defaults.config.colors, ...getColorMap(config.colors)}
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
  const base = baseConfig(next.settings);
  const pluginChange = force || JSON.stringify(next.packages) !== JSON.stringify(snapshot?.packages);
  const loaded = pluginChange ? next.packages.flatMap(pkg => {
    try {
      return [loadPlugin(pkg, host, platform)];
    } catch (error) {
      if (installing) throw new Error(pkg.name + ' · load: ' + error, {cause: error});
      notify(pkg.name, String(error));
      return modules.filter(old => old.name === pkg.name && old.local === pkg.local);
    }
  }) : modules;
  const ordered = appOrder(loaded);
  const inputKeys = mapKeys({...keys, ...next.settings.keymaps});
  const newKeys = mapKeys(decorateValue('decorateKeymaps', inputKeys, ordered, installing));
  if (installing) {
    for (const profile of base.profiles) resolveProfile(next.settings, profile.name, ordered, true);
  }
  return {next, loaded, pluginChange, newKeys, defaultProfile: base.defaultProfile};
}

async function apply({next, loaded, pluginChange, newKeys, defaultProfile}: ReturnType<typeof prepare>) {
  const firstLoad = !snapshot;
  if (pluginChange) {
    lifecycle('onRendererUnload', modules);
    lifecycle('onUnload', appModules);
    resetHost();
    activate(loaded);
  }
  settings = next.settings;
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
  onChange();
}

export function reload(force = false) {
  return serialize(async () => {
    try {
      const next = isTauri() ? await invoke<Snapshot>('hyper_config') :
        {path: '', settings: {}, packages: []} as Snapshot;
      if (!force && JSON.stringify(next) === JSON.stringify(snapshot)) return;
      return await apply(prepare(next, force));
    } catch (error) {
      if (lastFailure !== String(error)) notify('Hyper configuration', String(error));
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

export async function importHyper() {
  try {
    const source = await invoke<string>('legacy_config');
    const config = parseHyperConfig(source);
    await invoke('save_import', {config});
    await reload(true);
    notify('Hyper', 'Imported configuration and plugin list');
  } catch (error) {
    notify('Import failed', String(error));
  }
}
