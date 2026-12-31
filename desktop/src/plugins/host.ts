/// <reference types="node" />
import React from 'react';
import {invoke, isTauri} from '@tauri-apps/api/core';
import * as ReactDOM from 'react-dom';
import {EventEmitter} from 'events';
import {v4 as uuid} from 'uuid';
import {create} from 'zustand';
import {openUrl} from '@tauri-apps/plugin-opener';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {clearCommands} from '../app/command-registry';
import Notification from '../components/notifications/notification';
import {decorate} from './decorators';
import {transform, type Plugin} from './hooks';
import {getConfig, getKeymaps} from '../config/config';
import notify from '../app/notify';

export const commands = new EventEmitter();
export const sessions = new Map<string, unknown>();
const rpc = {
  on: commands.on.bind(commands),
  once: commands.once.bind(commands),
  removeListener: commands.removeListener.bind(commands),
  emit: (name: string, payload: unknown) => window.rpc.emitter.emit(name, payload)
};
export const useVibrancy = create(() => false);
let vibrancyRequested = false;
let pendingVibrancy = Promise.resolve();
export const win = {
  uid: '',
  setTitle: (title: string) => getCurrentWindow().setTitle(title),
  setAlwaysOnTop: (enabled: boolean) => getCurrentWindow().setAlwaysOnTop(enabled),
  setVibrancy(style: string | null) {
    vibrancyRequested = Boolean(style);
    // An unload and the next onWindow can run in the same turn.
    pendingVibrancy = pendingVibrancy
      .then(() => invoke<boolean>('vibrancy', {style}))
      .then(active => useVibrancy.setState(active))
      .catch(error => notify('Vibrancy', String(error)));
  },
  rpc, sessions,
  get profileName() { return window.profileName; },
  focus: () => getCurrentWindow().setFocus(),
  hide: () => getCurrentWindow().hide(),
  show: () => getCurrentWindow().show(),
  close: () => getCurrentWindow().close()
};

type WindowOptions = {
  title: string;
  width: number;
  height: number;
  alwaysOnTop: boolean;
  resizable: boolean;
};

export async function createWindow(plugins: Plugin[], profile?: string, replaceLauncher = false) {
  const defaults = await invoke<WindowOptions>('terminal_window_defaults');
  const warnings: string[] = [];
  const report = (name: string, message: string) => warnings.push(name + ' · ' + message);
  const identity = {uid: uuid()};
  // Hyper reads the original, mutated class options even when a hook returns a copy.
  transform('decorateWindowClass', identity, [], plugins, report);
  const options = transform('decorateBrowserOptions', {...defaults}, [], plugins, report);
  const unsupported = Object.keys(options).filter(key => !Object.hasOwn(defaults, key));
  if (unsupported.length) report('Unsupported window options', unsupported.join(', '));

  // Send only recognized, valid native settings. A broken decorator must still
  // allow opening a window with the original settings.
  const validated = {...defaults};
  for (const key of Object.keys(defaults) as (keyof WindowOptions)[]) {
    const value = options[key];
    if (typeof value !== typeof defaults[key] ||
        (typeof value === 'number' && (!Number.isFinite(value) || value <= 0))) {
      report('Invalid window option', key);
    } else {
      Object.assign(validated, {[key]: value});
    }
  }
  const uid = typeof identity.uid === 'string' && identity.uid ? identity.uid : uuid();
  await invoke('terminal_window', {uid, profile, options: validated, replaceLauncher, warnings});
}

export async function initializeWindow(plugins: Plugin[]) {
  const needsWindow = plugins.some(plugin => plugin.hooks.decorateWindowClass || plugin.hooks.decorateBrowserOptions);
  if (needsWindow && isTauri() && getCurrentWindow().label === 'main') {
    try {
      if (!await getCurrentWindow().isVisible()) {
        await createWindow(plugins, undefined, true);
        return 'redirected' as const;
      }
    } catch (error) {
      // A failed native build can still use the launcher as a terminal.
      notify('Window', String(error));
    }
  }

  const params = new URLSearchParams(location.search);
  for (const warning of params.getAll('windowWarning')) notify('Window', warning);
  const uid = params.get('uid') || uuid();
  win.uid = uid;
  lifecycle('onWindowClass', plugins);
  win.uid = uid;
}

const app = Object.assign(new EventEmitter(), {
  getWindows: () => new Set([win]),
  getLastFocusedWindow: () => win,
  config: {getConfig: () => getConfig(), getKeymaps: () => getKeymaps()}
});
export const host = {
  react: React,
  'react-dom': ReactDOM,
  'hyper/component': React.PureComponent,
  'hyper/Notification': Notification,
  'hyper/notify': notify,
  'hyper/decorate': decorate,
  events: EventEmitter,
  electron: {app, shell: {openExternal: openUrl}, clipboard: navigator.clipboard},
  '@electron/remote': {getCurrentWindow: () => win, app, require: requireHost}
};

// Global requires have no package directory. Only the CommonJS loader resolves
// relative paths and dependencies belonging to a particular plugin.
export function requireHost(request: string): unknown {
  if (!Object.hasOwn(host, request)) throw new Error('Unsupported host module: ' + request);
  return host[request as keyof typeof host];
}

export function resetHost() {
  if (vibrancyRequested || useVibrancy.getState()) win.setVibrancy(null);
  clearCommands();
  commands.removeAllListeners();
  app.removeAllListeners();
}

export function lifecycle(hook: string, plugins: Plugin[]) {
  const target = hook.startsWith('onRenderer') ? window : hook === 'onApp' || hook === 'onUnload' ? app : win;
  for (const plugin of plugins) {
    try {
      plugin.hooks[hook]?.(target);
    } catch (error) {
      notify(plugin.name, hook + ': ' + error);
    }
  }
}
