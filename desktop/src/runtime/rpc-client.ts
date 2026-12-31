import {EventEmitter} from 'events';
import {Channel, invoke, isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {openUrl} from '@tauri-apps/plugin-opener';
import {flushSync} from 'react-dom';
import {HYS_RELEASES} from '../store/constants/updater';
import {popupContextMenu, popupMenu} from '../app/menu';
import type {MainEvents, RendererEvents, sessionExtraOptions} from '../types/common';
import {runCommand} from '../plugins/api';
import {showExtensions, showSettings} from '../plugins/manager';
import {getConfig, decorateValue, reload} from '../config/config';
import {appModules, transform} from '../plugins/hooks';
import {commands, createWindow, sessions} from '../plugins/host';
import notify from '../app/notify';
import {parseSSHUrl} from './ssh-url';

type Message = {[K in keyof MainEvents]: [K, MainEvents[K] extends never ? undefined : MainEvents[K]]}[keyof MainEvents];
type SessionContext = {uid: string; cwd: string; env: Record<string, string>};
type SessionOptions = sessionExtraOptions & {uid: string; profile: string; shell: string; cwd: string};
type Output = {type: 'ready'; uid: string; pid: number; shell: string} | {type: 'data'; data: number[]} | {type: 'exit'};
const shortcuts: Record<string, keyof RendererEvents> = {
  'tab:new': 'termgroup add req',
  'tab:next': 'move right req',
  'tab:prev': 'move left req',
  'pane:splitRight': 'split request vertical',
  'pane:splitDown': 'split request horizontal',
  'pane:close': 'termgroup close req',
  'pane:next': 'next pane req',
  'pane:prev': 'prev pane req',
  'zoom:reset': 'reset fontSize req',
  'zoom:in': 'increase fontSize req',
  'zoom:out': 'decrease fontSize req',
  'editor:search': 'session search',
  'editor:search-close': 'session search close',
  'editor:clearBuffer': 'session clear req',
  'editor:selectAll': 'term selectAll',
  'editor:movePreviousWord': 'session move word left req',
  'editor:moveNextWord': 'session move word right req',
  'editor:moveBeginningLine': 'session move line beginning req',
  'editor:moveEndLine': 'session move line end req',
  'editor:deletePreviousWord': 'session del word left req',
  'editor:deleteNextWord': 'session del word right req',
  'editor:deleteBeginningLine': 'session del line beginning req',
  'editor:deleteEndLine': 'session del line end req',
  'editor:break': 'session break req',
  'editor:stop': 'session stop req',
  'editor:quit': 'session quit req',
  'editor:tmux': 'session tmux req'
};

class Session extends EventEmitter {
  private pending = Promise.resolve();
  readonly uid: string;
  readonly options: SessionOptions;
  readonly profile: string;
  shell: string;
  pty: {pid: number} | null = null;
  ended = false;

  constructor(options: SessionOptions) {
    super();
    this.options = options;
    this.uid = options.uid;
    this.profile = options.profile;
    this.shell = options.shell;
  }
  write(data: string) {
    // Preserve key order when separate asynchronous IPC writes complete at different speeds.
    if (this.ended) return;
    this.pending = this.pending.then(() => invoke<void>('terminal_write', {uid: this.uid, data}))
      .catch(error => {
        if (!this.ended) notify('Terminal input', String(error));
      });
  }
  resize({cols, rows}: {cols: number; rows: number}) {
    return invoke('terminal_resize', {uid: this.uid, cols, rows});
  }
  finish() {
    if (this.ended) return;
    this.ended = true;
    this.emit('exit');
  }
  exit() {
    return this.destroy();
  }
  async destroy() {
    if (this.ended) return;
    await invoke('terminal_close', {uid: this.uid});
    this.finish();
  }
}

export default class Client {
  emitter = new EventEmitter();
  on<K extends keyof RendererEvents>(name: K, listener: (data: RendererEvents[K]) => void) {
    this.emitter.on(name, listener);
    return this;
  }
  once<K extends keyof RendererEvents>(name: K, listener: (data: RendererEvents[K]) => void) {
    this.emitter.once(name, listener);
    return this;
  }
  removeListener<K extends keyof RendererEvents>(name: K, listener: (data: RendererEvents[K]) => void) {
    this.emitter.removeListener(name, listener);
    return this;
  }
  emit<K extends keyof MainEvents>(name: K, payload?: MainEvents[K]) {
    void this.send(...[name, payload] as Message).catch(error => notify('Hys', String(error)));
    return true;
  }

  private async openRequests() {
    const requests = await invoke<string[]>('terminal_take_requests');
    let opened = false;
    for (const target of requests) {
      if (/^ssh:/i.test(target)) {
        const destination = parseSSHUrl(target);
        if (!destination) {
          notify('SSH', 'Invalid SSH URL');
          continue;
        }
        this.emitter.emit('open ssh', destination);
      } else {
        this.emitter.emit('open file', {path: target});
      }
      opened = true;
    }
    return opened;
  }

  private async init() {
    if (isTauri()) {
      let starting = true;
      try {
        // Subscribe before draining requests queued while the WebView was loading.
        await getCurrentWindow().listen('terminal-open-request', () => {
          if (starting) return;
          void this.openRequests().catch(error => notify('Open terminal', String(error)));
        });
        starting = false;
        if (await this.openRequests()) return;
      } catch (error) {
        notify('Open terminal', String(error));
      }
    }
    this.emitter.emit('termgroup add req', {});
  }

  private async open({onFirstData, ...extra}: MainEvents['new']) {
    if (!isTauri()) {
      notify('Hys', 'Open the desktop app with bun run dev to start a shell.');
      return;
    }
    const profile = extra.profile || window.profileName;
    const cfg = getConfig(profile);
    const active = extra.activeUid ? sessions.get(extra.activeUid) as Session : undefined;
    if (extra.splitDirection && !active) return;
    const inherit = !extra.cwd && cfg.preserveCWD !== false && active?.profile === profile;
    const context = await invoke<SessionContext>('terminal_context', {
      inheritFrom: inherit ? active.uid : null,
      cwd: extra.cwd || cfg.workingDirectory || ''
    });
    const options = decorateValue('decorateSessionOptions', {
      ...extra, uid: context.uid, profile, shell: extra.shell || cfg.shell,
      shellArgs: extra.shellArgs || cfg.shellArgs,
      cwd: context.cwd, cols: extra.cols || 80, rows: extra.rows || 24
    });
    const HostSession = transform('decorateSessionClass', Session, [], appModules);
    const session = new HostSession({...options, uid: context.uid});
    const decoder = new TextDecoder();
    const handleOutput = (message: Output) => {
      if (message.type === 'ready') {
        session.shell = message.shell;
        session.pty = {pid: message.pid};
        // The user may close the pane while Rust is spawning its child.
        if (extra.splitDirection && extra.activeUid && !sessions.has(extra.activeUid)) {
          void session.destroy().catch(error => notify('Terminal exit', String(error)));
          return;
        }
        sessions.set(session.uid, session);
        session.prependListener('data', data => this.emitter.emit('session data', data));
        // A different tab can start or produce output while this PTY is opening.
        if (onFirstData) session.once('data', () => onFirstData(session.uid));
        session.prependOnceListener('exit', () => {
          if (sessions.delete(session.uid)) this.emitter.emit('session exit', {uid: session.uid});
        });
        flushSync(() => this.emitter.emit('session add', {...session.options, ...message}));
      } else if (message.type === 'exit') {
        const tail = decoder.decode();
        if (tail && sessions.has(session.uid)) session.emit('data', session.uid + tail);
        session.finish();
      } else if (sessions.has(session.uid)) {
        // Hyper prefixes each decoded chunk with the session UUID.
        const text = decoder.decode(new Uint8Array(message.data), {stream: true});
        if (text) session.emit('data', session.uid + text);
      }
    };
    const env = decorateValue('decorateEnv', {...context.env, ...cfg.env});
    const launch = {...session.options, uid: context.uid, env};
    try {
      await invoke('terminal_open', {options: launch, events: new Channel(handleOutput)});
    } catch (error) {
      if (session.pty || (!launch.shell && !launch.shellArgs?.length)) throw error;
      notify('Using default shell', String(error));
      // Tauri releases a failed invocation's channel when Rust drops its sender.
      const fallback = {uid: context.uid, cols: launch.cols, rows: launch.rows, cwd: launch.cwd, env};
      await invoke('terminal_open', {options: fallback, events: new Channel(handleOutput)});
    }
  }

  private async command(command: string) {
    if (runCommand(command)) return;
    const [group, action, ...suffix] = command.split(':');
    const profile = suffix.length ? suffix.join(':') : undefined;
    const key = group + ':' + action;
    if (key === 'tab:jump') {
      this.emitter.emit('move jump req', profile === 'last' ? 'last' : Number(profile) - 1);
    } else if (key === 'tab:moveLeft' || key === 'tab:moveRight') {
      this.emitter.emit('move tab req', action === 'moveLeft' ? -1 : 1);
    } else if (shortcuts[key]) {
      this.emitter.emit(shortcuts[key], {profile});
    } else if (key === 'window:new') {
      await createWindow(appModules, profile);
    } else if (key === 'window:close') {
      await getCurrentWindow().close();
    } else if (key === 'window:preferences') {
      showSettings();
    } else if (key === 'window:minimize') {
      await getCurrentWindow().minimize();
    } else if (key === 'window:zoom') {
      await getCurrentWindow().toggleMaximize();
    } else if (key === 'window:toggleFullScreen') {
      const win = getCurrentWindow();
      await win.setFullscreen(!await win.isFullscreen());
    } else if (key === 'window:reload') {
      await reload(true);
    } else if (key === 'window:reloadFull') {
      location.reload();
    } else if (key === 'plugins:update') {
      showExtensions();
    } else if (key === 'window:hamburgerMenu') {
      await popupMenu();
    } else {
      commands.emit('command ' + command);
    }
  }

  private async send(...[name, payload]: Message) {
    const session = payload && typeof payload === 'object' && 'uid' in payload && payload.uid ? sessions.get(payload.uid) as Session | undefined : undefined;
    switch (name) {
      // Hyper routes the first tab through the same middleware as a new tab.
      case 'init': return this.init();
      case 'new': return this.open(payload);
      case 'command': return this.command(payload);
      case 'data': return session?.write(payload.data);
      case 'resize': return session?.resize(payload);
      case 'exit':
        sessions.delete(payload.uid);
        return session?.exit();
      case 'close': return getCurrentWindow().close();
      case 'maximize': return getCurrentWindow().maximize();
      case 'unmaximize': return getCurrentWindow().unmaximize();
      case 'minimize': return getCurrentWindow().minimize();
      // Hys uses manual releases. Keep the legacy plugin event functional.
      case 'quit and install': return openUrl(HYS_RELEASES);
      case 'open external': return openUrl(payload.url);
      case 'open hamburger menu': return popupMenu(payload);
      case 'open context menu': return popupContextMenu(payload);
    }
  }
}
