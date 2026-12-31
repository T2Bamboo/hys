import {afterEach, beforeEach, expect, spyOn, test} from 'bun:test';
import {clearMocks, mockIPC, mockWindows} from '@tauri-apps/api/mocks';
import type {Channel} from '@tauri-apps/api/core';
import {getConfig, install, reload} from '../config/config';
import {activate, appModules, modules, transform} from '../plugins/hooks';
import {commands, host, requireHost, resetHost, sessions, useVibrancy, win} from '../plugins/host';
import {loadPlugin} from '../plugins/loader';
import {getCommands, runCommand, stopPlugins} from '../plugins/api';
import {parseHyperConfig} from '../config/import-hyper';
import {bindTextReplacement} from '../runtime/ime';
import Client from '../runtime/rpc-client';
import {parseSSHUrl, validDestination} from '../runtime/ssh-url';
import {openFile, openSSH} from '../store/actions/ui';
import {dispatch, store} from '../store/configure-store';
import {loadConfig} from '../store/actions/config';
import rpc from '../runtime/rpc';
import {popupContextMenu} from '../app/menu';

function packageSource(name: string, source: string, local = true) {
  return {name, local, files: {'index.js': source}};
}

beforeEach(() => {
  Object.assign(globalThis, {window: {crypto, profileName: 'default'}, location: {search: ''}, isTauri: true});
  mockWindows('main');
});

afterEach(() => {
  stopPlugins();
  clearMocks();
  activate([]);
  store.setState(store.getInitialState(), true);
  sessions.clear();
  resetHost();
  for (const name of ['window', 'location', 'isTauri']) Reflect.deleteProperty(globalThis, name);
});

test('window creation runs once while each plugin reload replaces app and renderer listeners', async () => {
  const pkg = packageSource('probe', `
    exports.decorateWindowClass = options => {
      window.events.push('class');
      options.uid = 'window-1';
      return {uid: 'ignored-copy'};
    };
    exports.decorateBrowserOptions = options => {
      window.events.push('options');
      const config = require('electron').app.config.getConfig();
      return {...options, title: 'Decorated', width: config.fontSize * 50, alwaysOnTop: true};
    };
    exports.onWindowClass = win => {
      window.events.push(win.uid);
      win.uid = 'temporary';
    };
    exports.onWindow = win => {
      window.events.push('window');
      win.rpc.on('command test', () => window.events.push('hit'));
    };
    exports.onApp = app => window.events.push(app.getLastFocusedWindow().uid + '-app');
    exports.onRendererWindow = w => w.events.push('renderer');
    exports.onRendererUnload = w => w.events.push('unmount');
    exports.onUnload = () => window.events.push('unload');
  `);
  const events: string[] = [];
  Object.assign(window, {events});
  const defaults = {title: 'Hys', width: 1020, height: 680, alwaysOnTop: false, resizable: true};
  const requests: unknown[] = [];
  mockIPC((cmd, payload) => {
    if (cmd === 'hys_config') return {settings: {config: {fontSize: 17}}, packages: [pkg]};
    if (cmd === 'terminal_window_defaults') return defaults;
    if (cmd === 'terminal_window') {
      events.push('native');
      requests.push(payload);
    }
    if (cmd === 'plugin:window|is_visible') return false;
  });
  expect(await reload()).toBe('redirected');
  expect(events).toEqual(['class', 'options', 'native']);
  expect(requests).toMatchObject([{
    uid: 'window-1', replaceLauncher: true,
    options: {...defaults, title: 'Decorated', width: 850, alwaysOnTop: true}
  }]);
  events.length = 0;
  activate([]);
  mockWindows('terminal-1');
  location.search = '?uid=window-1';
  await reload();
  expect(events).toEqual(['window-1', 'window', 'window-1-app', 'renderer']);
  await reload();
  expect(events).toHaveLength(4);
  for (let i = 0; i < 10; i++) {
    events.length = 0;
    await reload(true);
    commands.emit('command test');
    expect(events).toEqual(['unmount', 'unload', 'window', 'window-1-app', 'renderer', 'hit']);
  }

  const settings = parseHyperConfig(JSON.stringify({
    config: {
      defaultProfile: 'work',
      profiles: [{name: 'work', config: {fontSize: 14}}],
      fontSize: 12
    },
    keymaps: {'tab:new': 'ctrl+t'},
    plugins: ['theme'],
    localPlugins: ['probe']
  }));
  const theme = packageSource('theme', 'exports.decorateConfig = c => ({...c, fontSize: c.fontSize + 1});', false);
  const updated = packageSource('probe', 'exports.decorateConfig = c => ({...c, fontSize: c.fontSize * 2});');
  mockIPC(() => ({settings, packages: [theme, updated]}));
  await reload();
  expect(window.profileName).toBe('work');
  expect(getConfig().fontSize).toBe(30);
  expect(commands.listenerCount('command test')).toBe(0);
  const warning = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const broken = packageSource('probe', 'throw new Error("invalid update")');
    mockIPC(() => ({settings, packages: [theme, broken]}));
    await reload();
    expect(getConfig().fontSize).toBe(30);
    expect(warning).toHaveBeenCalledWith('probe', 'Error: invalid update', '');
    const unreadable = {...updated, files: {}, error: 'invalid package.json'};
    mockIPC(() => ({settings: {...settings, disabledPlugins: ['theme']}, packages: [unreadable]}));
    await reload();
    expect(getConfig().fontSize).toBe(28);
    expect(warning).toHaveBeenCalledWith('probe', 'Error: invalid package.json', '');
  } finally {
    warning.mockRestore();
  }
  mockIPC(() => ({settings: {}, packages: []}));
  await reload();
  expect(modules).toHaveLength(0);
  expect(getConfig().fontSize).toBe(12);
});

test('failed updates preserve the current theme and command across a reload', async () => {
  const settings = {config: {profiles: [
    {name: 'default', config: {}}, {name: 'work', config: {fontSize: 22}}
  ]}};
  const current = packageSource('theme', `
    exports.decorateConfig = c => ({...c, fontSize: 17});
    exports.onWindow = win => win.rpc.on('command test', () => window.hits++);
    exports.onUnload = () => window.unloads++;
  `, false);
  Object.assign(window, {hits: 0, unloads: 0});
  const active = {settings, packages: [current]};
  const decisions: unknown[] = [];
  let source = '';
  mockIPC((command, payload) => {
    if (command === 'hys_config') return active;
    if (command === 'install_plugins') {
      return {id: 'pending', config: {...active, packages: [packageSource('theme', source, false)]}};
    }
    if (command === 'finish_plugin_install') decisions.push(payload);
  });
  await reload(true);
  for (const [hook, code] of [
    ['load', "require('missing-module')"],
    ['decorateConfig', 'exports.decorateConfig = c => c.fontSize === 22 ? null : c'],
    ['decorateKeymaps', 'exports.decorateKeymaps = () => ({broken: 42})']
  ]) {
    source = code;
    await expect(install()).rejects.toThrow('theme · ' + hook);
    expect(decisions.pop()).toEqual({id: 'pending', commit: false});
    await reload();
    expect(getConfig('work').fontSize).toBe(17);
  }
  commands.emit('command test');
  expect(window).toMatchObject({hits: 1, unloads: 0});
  mockIPC(() => ({settings: {}, packages: []}));
  await reload(true);
});

test('an update publishes before activation, runs package code once and rejects a stale commit', async () => {
  const events: string[] = [];
  Object.assign(window, {events});
  const next = packageSource('theme', `
    window.events.push('load');
    exports.onApp = () => window.events.push('activate');
    exports.decorateConfig = c => ({...c, fontSize: 19});
  `, false);
  const config = {settings: {}, packages: [next]};
  let stale = true;
  mockIPC((command, payload) => {
    if (command === 'install_plugins') return {id: 'next', config};
    if (command === 'finish_plugin_install') {
      expect(payload).toEqual({id: 'next', commit: true});
      if (stale) throw new Error('hys.json changed');
      events.push('commit');
    } else if (command === 'hys_config') return config;
  });
  await expect(install()).rejects.toThrow('hys.json changed');
  expect(events).toEqual(['load']);
  expect(modules).toHaveLength(0);
  stale = false;
  events.length = 0;
  const warning = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await install();
    await reload();
    expect(events).toEqual(['load', 'commit', 'activate']);
    expect(getConfig().fontSize).toBe(19);
  } finally {
    warning.mockRestore();
  }
  mockIPC(() => ({settings: {}, packages: []}));
  await reload(true);
});

test('renderer and remote imports share Hyper modules and the current Tauri window', () => {
  Object.assign(window, {require: requireHost});
  const probe = packageSource('legacy', `
    const remote = window.require('@electron/remote');
    const Component = require('hyper/component');
    class Header extends Component { render() { return null; } }
    exports.inspect = () => [
      remote.getCurrentWindow(),
      remote.require('electron').app === require('electron').app,
      window.require('react').PureComponent === Component,
      Header.prototype instanceof Component
    ];
    exports.decorateHeader = () => Header;
  `);
  expect(loadPlugin(probe, host, 'darwin').hooks.inspect()).toEqual([win, true, true, true]);
  for (const name of ['fs', '/absolute/path.js', '__proto__']) {
    expect(() => window.require(name)).toThrow('Unsupported host module');
  }
  const native = packageSource('native', "require('./binding.node')");
  expect(() => loadPlugin(native, host, 'darwin')).toThrow('Unsupported native Node addon: binding.node');
});

test('migrated config runs first for app hooks and keeps its local position in React', () => {
  const pkgs = ['installed', 'local', 'migrated-hyper3-config'].map(name =>
    packageSource(name, `
      exports.decorateConfig = c => ({...c, css: c.css + '${name} '});
      exports.getTabsProps = (parent, props) => ({order: [...props.order, '${name}']});
    `, name !== 'installed')
  );
  activate(pkgs.map(pkg => loadPlugin(pkg, host, 'darwin')));
  expect(getConfig().css).toBe('migrated-hyper3-config installed local ');
  expect(transform('getTabsProps', {order: []}, [{}]).order).toEqual(pkgs.map(pkg => pkg.name));
  expect(appModules[0]).toBe(modules[2]);
});

test('legacy exports respect the primary Hyper decorator and the extension registry', () => {
  for (const name of ['onRendererUnload', 'decorateStyleSheet', 'decorateSearchBox', 'mapHyperState', 'mapHyperDispatch']) {
    const source = 'exports.' + name + ' = () => true;';
    expect(() => loadPlugin(packageSource(name, source), host, 'darwin')).toThrow('No Hyper plugin');
    const pkg = packageSource(name, source + 'exports.onWindow = () => {};');
    expect(loadPlugin(pkg, host, 'darwin').hooks[name]()).toBe(true);
  }
  const old = 'exports.decorateHyperTerm = () => "old";';
  expect(loadPlugin(packageSource('legacy', old), host, 'darwin').hooks.decorateHyper()).toBe('old');
  const both = packageSource('both', old + 'exports.decorateHyper = () => "current";');
  expect(loadPlugin(both, host, 'darwin').hooks.decorateHyper()).toBe('current');
});

test('session hooks see resolved options and receive one exit even if PTY and pane close together', async () => {
  const plugin = loadPlugin(packageSource('shell', `
    const exits = [];
    exports.exits = () => exits;
    exports.decorateSessionOptions = o => ({...o, cwd: o.cwd + '/work', shell: '/bin/sh', shellArgs: []});
    exports.decorateSessionClass = Base => class extends Base {
      constructor(options) {
        super(options);
        this.on('exit', () => exits.push(options.uid));
      }
      write(text) { super.write('prefix-' + text); }
    };
    exports.decorateEnv = env => ({...env, TEST: env.TERM_PROGRAM + '-ok'});
  `), host, 'darwin');
  activate([plugin]);
  const client = new Client();
  const requests: unknown[] = [];
  const writes: unknown[] = [];
  const environments: unknown[] = [];
  const output: string[] = [];
  const channels: Channel<unknown>[] = [];
  const ids = Array.from({length: 3}, () => crypto.randomUUID());
  mockIPC((cmd, payload) => {
    if (cmd === 'terminal_context') {
      requests.push(payload?.inheritFrom);
      return {uid: ids[channels.length], cwd: '/test', env: {TERM_PROGRAM: 'Hys'}};
    }
    if (cmd === 'terminal_open') {
      const events = payload?.events as Channel<unknown>;
      const options = payload?.options as {uid: string; shell: string; env: Record<string, string>};
      environments.push(options.env.TEST);
      channels.push(events);
      events.onmessage({type: 'ready', uid: options.uid, pid: 123, shell: options.shell});
    }
    if (cmd === 'terminal_write') writes.push(payload);
  });
  client.on('session data', chunk => output.push(chunk));
  for (const profile of ['default', 'default', 'other']) {
    const ready = new Promise(resolve => client.once('session add', resolve));
    client.emit('new', {profile, activeUid: channels.length ? ids[0] : undefined});
    expect(await ready).toMatchObject({profile, shell: '/bin/sh', cwd: '/test/work', shellArgs: []});
  }
  expect(requests).toEqual([null, ids[0], null]);
  expect(environments).toEqual(['Hys-ok', 'Hys-ok', 'Hys-ok']);
  const text = '\x1b[32mTiếng Việt 🌿\x1b[0m\r\n' + 'x'.repeat(65536);
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += 3) {
    channels[0].onmessage({type: 'data', data: bytes.slice(i, i + 3)});
  }
  expect(output.every(chunk => chunk.startsWith(ids[0]))).toBe(true);
  expect(output.map(chunk => chunk.slice(36)).join('')).toBe(text);
  client.emit('data', {uid: ids[0], data: 'hello'});
  await Promise.resolve();
  expect(writes).toEqual([{uid: ids[0], data: 'prefix-hello'}]);
  client.emit('exit', {uid: ids[0]});
  for (const events of channels) events.onmessage({type: 'exit'});
  await Promise.resolve();
  expect(plugin.hooks.exits()).toEqual(ids);
  expect(sessions.size).toBe(0);
});

test('WebKit Telex edits replace the changed suffix once, including after a pane remount', () => {
  const textarea = Object.assign(new EventTarget(), {
    value: 'xin t', selectionStart: 4, selectionEnd: 5
  }) as HTMLTextAreaElement;
  const sent: string[] = [];
  const send = (keys: string) => sent.push(keys);
  const edit = (data: string, inputType = 'insertReplacementText', isComposing = false) => {
    const fields = {data, inputType, isComposing};
    textarea.selectionStart = 4;
    textarea.dispatchEvent(Object.assign(new Event('beforeinput'), fields));
    textarea.value = 'xin ' + data;
    textarea.selectionStart = textarea.selectionEnd = textarea.value.length;
    textarea.dispatchEvent(Object.assign(new Event('input'), fields));
  };
  const first = bindTextReplacement(textarea, send);
  edit('ti');
  edit('tie');
  edit('tiê');
  first.dispose();
  const second = bindTextReplacement(textarea, send);
  edit('tiên');
  edit('tiêng');
  edit('tiếng');
  edit('tiếng');
  edit('việt', 'insertCompositionText', true);
  edit(' ', 'insertText');
  second.dispose();
  expect(sent).toEqual(['i', 'e', '\x7fê', 'n', 'g', '\x7f\x7f\x7fếng']);
});

test('a slow window effect cannot overwrite the next theme after reload', async () => {
  const first = Promise.withResolvers<void>();
  const cleared = Promise.withResolvers<void>();
  const requests: unknown[] = [];
  const backdrops: boolean[] = [];
  const unsubscribe = useVibrancy.subscribe(active => {
    backdrops.push(active);
    if (backdrops.length === 4) cleared.resolve();
  });
  mockIPC(async (command, args) => {
    if (command !== 'vibrancy') return;
    requests.push(args?.style);
    if (args?.style === 'dark') await first.promise;
    return Boolean(args?.style);
  });
  try {
    win.setVibrancy('dark');
    resetHost();
    win.setVibrancy('sidebar');
    win.setVibrancy('');
    await Promise.resolve();
    expect(requests).toEqual(['dark']);
    expect(useVibrancy.getState()).toBe(false);
    first.resolve();
    await cleared.promise;
    expect(requests).toEqual(['dark', null, 'sidebar', '']);
    expect(backdrops).toEqual([true, false, true, false]);
  } finally {
    unsubscribe();
  }
});

test('the native context menu shows Copy only with a selection and releases each popup', async () => {
  dispatch(loadConfig({...getConfig(), profiles: [{name: 'dev:VN', config: {}}]}));
  const menus: {item?: string; text?: string}[][] = [];
  const events: string[] = [];
  mockIPC((command, args) => {
    events.push(command);
    if (command === 'plugin:menu|new') {
      const options = args?.options as {items: {item?: string; text?: string}[]};
      menus.push(options.items);
      return [menus.length, 'context'];
    }
  });
  await popupContextMenu('');
  await popupContextMenu('Tiếng Việt');
  expect(menus[0].some(item => item.item === 'Copy')).toBe(false);
  expect(menus[1].some(item => item.item === 'Copy')).toBe(true);
  for (const menu of menus) {
    expect(menu.some(item => item.item === 'Paste')).toBe(true);
    expect(menu.some(item => item.text === 'Split Right')).toBe(true);
    expect(menu.some(item => item.text === 'dev:VN')).toBe(true);
  }
  const lifecycle = ['plugin:menu|new', 'plugin:menu|popup', 'plugin:resources|close'];
  expect(events).toEqual([...lifecycle, ...lifecycle]);
});

test('SSH destinations support Hyper host formats and validate plugin input too', () => {
  expect(parseSSHUrl('ssh://example.com/directory?x=y#fragment')).toEqual({host: 'example.com'});
  expect(parseSSHUrl('ssh://user%2D1@[2001:db8::1]:2222')).toEqual({user: 'user-1', host: '2001:db8::1', port: 2222});
  expect(parseSSHUrl('ssh://192.168.0.1')).toEqual({host: '192.168.0.1'});
  for (const url of ['https://example.com', 'ssh://bad_host', 'ssh://host:0', 'ssh://host:65536',
    'ssh://-user@host', 'ssh://user%20name@host', 'ssh://user:secret@host', 'ssh://host\n']) {
    expect(parseSSHUrl(url)).toBeNull();
  }
  expect(validDestination({host: 'host name'})).toBe(false);
  expect(validDestination({host: 'example.com', user: '-option'})).toBe(false);
  expect(validDestination({host: 'example.com', port: 1.5})).toBe(false);
});

test('launch requests use the selected directory and replace the default tab', async () => {
  const client = new Client();
  const path = '/tmp/Thư mục & 100%';
  const events: string[] = [];
  const uid = crypto.randomUUID();
  mockIPC((cmd, payload) => {
    if (cmd === 'terminal_take_requests') return [path, 'ssh://dev@example.com:2222'];
    if (cmd === 'terminal_directory') return payload?.path;
    if (cmd === 'terminal_context') return {uid, cwd: payload?.cwd, env: {}};
    if (cmd === 'terminal_open') {
      const channel = payload?.events as Channel<unknown>;
      channel.onmessage({type: 'ready', uid, pid: 1, shell: '/bin/sh'});
    }
  }, {shouldMockEvents: true});
  client.on('termgroup add req', () => events.push('default'));
  client.on('open file', target => {
    events.push(target.path);
    dispatch(openFile(target.path));
  });
  client.on('open ssh', target => events.push(target.host));
  const ready = new Promise(resolve => rpc.once('session add', resolve));
  client.emit('init', null);
  expect(await ready).toMatchObject({uid, cwd: path});
  expect(events).toEqual([path, 'example.com']);
});

test('two SSH requests wait for their own first PTY output even with another tab opening', async () => {
  const channels: Channel<unknown>[] = [];
  const opened = Promise.withResolvers<void>();
  const writes: unknown[] = [];
  const ids = Array.from({length: 3}, () => crypto.randomUUID());
  let nextId = 0;
  mockIPC((cmd, payload) => {
    if (cmd === 'terminal_context') return {uid: ids[nextId++], cwd: '/tmp', env: {}};
    if (cmd === 'terminal_open') {
      channels.push(payload?.events as Channel<unknown>);
      if (channels.length === ids.length) opened.resolve();
    }
    if (cmd === 'terminal_write') writes.push(payload);
  });
  dispatch(openSSH({user: 'dev', host: 'one.example', port: 2222}));
  rpc.emit('new', {});
  dispatch(openSSH({host: 'two.example'}));
  await opened.promise;
  expect(channels).toHaveLength(3);
  for (const i of [1, 2, 0]) {
    channels[i].onmessage({type: 'ready', uid: ids[i], shell: '/bin/sh', pid: i + 1});
  }
  const prompt = {type: 'data', data: [36, 32]};
  channels[1].onmessage(prompt);
  await Promise.resolve();
  expect(writes).toEqual([]);
  for (const i of [2, 2, 0]) channels[i].onmessage(prompt);
  await Promise.resolve();
  expect(writes).toEqual([
    {uid: ids[2], data: 'ssh two.example\n'},
    {uid: ids[0], data: 'ssh dev@one.example -p 2222\n'}
  ]);
});

test('a missing shell retries on a fresh IPC channel and retains the configured directory', async () => {
  const warning = spyOn(console, 'warn').mockImplementation(() => {});
  const client = new Client();
  const uid = crypto.randomUUID();
  const attempts: {channel: number; cwd: string; shell?: string}[] = [];
  mockIPC((cmd, payload) => {
    if (cmd === 'terminal_context') return {uid, cwd: '/tmp', env: {}};
    if (cmd !== 'terminal_open') return;
    const channel = payload?.events as Channel<unknown>;
    const options = payload?.options as {shell?: string; cwd: string};
    attempts.push({channel: channel.id, cwd: options.cwd, shell: options.shell});
    if (attempts.length === 1) throw new Error('missing shell');
    channel.onmessage({type: 'ready', uid, pid: 123, shell: '/bin/sh'});
  });
  try {
    const ready = new Promise(resolve => client.once('session add', resolve));
    client.emit('new', {shell: '/missing/hys-shell'});
    expect(await ready).toMatchObject({uid, shell: '/bin/sh', cwd: '/tmp'});
    expect(attempts).toHaveLength(2);
    expect(attempts[0].channel).not.toBe(attempts[1].channel);
    expect(attempts[1].cwd).toBe('/tmp');
    expect(attempts[1].shell).toBeUndefined();
    expect(warning).toHaveBeenCalledTimes(1);
  } finally {
    warning.mockRestore();
  }
});

test('Hys themes update independently of native command activation and cleanup', async () => {
  const events: string[] = [];
  Object.assign(window, {events});
  const pkg = {
    native: true, name: 'test/status', local: false,
    files: {
      'package.json': '{"version":"1.0.0"}',
      'dist/index.cjs': `
        exports.activate = hys => {
          window.events.push('start');
          hys.commands.register('status.show', () => window.events.push('hit'));
          return () => window.events.push('stop');
        };
      `
    }
  };
  const initial = {
    revision: 'one',
    settings: {config: {cursorColor: '#fff', profiles: [{name: 'default', config: {foregroundColor: '#eee'}}]}},
    theme: {backgroundColor: '#252525', cursorColor: '#000', foregroundColor: '#333', colors: {cyan: '#00eeee'}},
    packages: [pkg]
  };
  let next: Partial<typeof initial> = initial;
  mockIPC(cmd => cmd === 'hys_config' ? next : undefined);
  await reload();
  expect(getConfig()).toMatchObject({
    backgroundColor: '#252525', cursorColor: '#fff', foregroundColor: '#eee',
    colors: {cyan: '#00eeee', blue: '#65adff'}
  });
  next = {...next, theme: {...initial.theme, backgroundColor: '#123'}};
  await reload();
  expect(getConfig().backgroundColor).toBe('#123');
  next = {...next, theme: undefined};
  await reload();
  expect(getConfig()).toMatchObject({
    backgroundColor: '#181818', cursorColor: '#fff', foregroundColor: '#eee',
    colors: {cyan: '#36b5ba', blue: '#65adff'}
  });
  expect(getCommands()).toEqual(['status.show']);
  expect(runCommand('status.show')).toBeTrue();
  await Promise.resolve();
  await reload(true);
  next = {...next, revision: 'two', packages: []};
  await reload();
  expect(runCommand('status.show')).toBeFalse();
  expect(events).toEqual(['start', 'hit', 'start', 'stop', 'stop']);
});

test('a broken Hys activation leaves the working commands intact and rolls back only its revision', async () => {
  const events: string[] = [];
  Object.assign(window, {events});
  const pkg = (code: string) => ({
    native: true, local: true, name: 'local:probe',
    files: {'package.json': '{"version":"1.0.0"}', 'dist/index.cjs': code}
  });
  const good = {revision: 'good', settings: {}, packages: [
    pkg("exports.activate = h => h.commands.register('probe.run', () => window.events.push('hit'))")
  ]};
  const broken = pkg("exports.activate = h => {window.events.push('fail'); throw Error('broken')}");
  let next = good;
  const warning = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    mockIPC((cmd, payload) => {
      if (cmd === 'hys_config') return next;
      if (cmd === 'recover_extensions') {
        events.push('recover ' + (payload as {revision: string}).revision);
        next = good;
        return true;
      }
    });
    await reload();
    next = {...good, packages: [broken]};
    await reload();
    await reload();
    expect(runCommand('probe.run')).toBeTrue();
    await Promise.resolve();
    next = {...next, revision: 'bad'};
    await reload();
    expect(runCommand('probe.run')).toBeTrue();
    await Promise.resolve();
    expect(events).toEqual(['fail', 'hit', 'fail', 'recover bad', 'hit']);
    expect(warning).toHaveBeenCalledWith('Rolled back plugins', expect.stringContaining('broken'), '');
  } finally {
    warning.mockRestore();
  }
});
