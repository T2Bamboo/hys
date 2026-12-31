import {afterEach, beforeEach, expect, spyOn, test} from 'bun:test';
import {clearMocks, mockIPC, mockWindows} from '@tauri-apps/api/mocks';
import type {Channel} from '@tauri-apps/api/core';
import {getConfig, reload} from '../config/config';
import {setVibrancy, useVibrancy} from '../config/vibrancy';
import {getCommands, runCommand, stopPlugins} from '../plugins/api';
import {bindTextReplacement} from '../runtime/ime';
import Client from '../runtime/rpc-client';
import {parseSSHUrl, validDestination} from '../runtime/ssh-url';
import {openFile, openSSH} from '../store/actions/ui';
import {dispatch, store} from '../store/configure-store';
import {loadConfig} from '../store/actions/config';
import rpc from '../runtime/rpc';
import {popupContextMenu} from '../app/menu';

beforeEach(() => {
  Object.assign(globalThis, {window: {crypto, profileName: 'default'}, location: {search: ''}, isTauri: true});
  mockWindows('main');
});

afterEach(() => {
  stopPlugins();
  clearMocks();
  store.setState(store.getInitialState(), true);
  for (const name of ['window', 'location', 'isTauri']) Reflect.deleteProperty(globalThis, name);
});

test('the workspace starts a shell and matching profiles inherit the active directory', async () => {
  const workspace = '/tmp/Dự án Hys';
  const settings = {config: {workingDirectory: workspace, shell: '/bin/sh', shellArgs: [], env: {TEST: 'ok'}}};
  mockIPC(cmd => cmd === 'hys_config' ? {settings, scripts: [], extensions: []} : undefined);
  await reload();
  const client = new Client();
  const requests: unknown[] = [];
  const writes: unknown[] = [];
  const environments: unknown[] = [];
  const output: string[] = [];
  const channels: Channel<unknown>[] = [];
  const ids = Array.from({length: 3}, () => crypto.randomUUID());
  mockIPC((cmd, payload) => {
    if (cmd === 'terminal_context') {
      requests.push(payload);
      return {uid: ids[channels.length], cwd: payload?.cwd, env: {TERM_PROGRAM: 'Hys'}};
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
    expect(await ready).toMatchObject({profile, shell: '/bin/sh', cwd: workspace, shellArgs: []});
  }
  expect(requests).toEqual([null, ids[0], null].map(inheritFrom => ({inheritFrom, cwd: workspace})));
  expect(environments).toEqual(['ok', 'ok', 'ok']);
  const text = '\x1b[32mTiếng Việt 🌿\x1b[0m\r\n' + 'x'.repeat(65536);
  const bytes = new TextEncoder().encode(text);
  for (let i = 0; i < bytes.length; i += 3) {
    channels[0].onmessage({type: 'data', data: bytes.slice(i, i + 3)});
  }
  expect(output.every(chunk => chunk.startsWith(ids[0]))).toBe(true);
  expect(output.map(chunk => chunk.slice(36)).join('')).toBe(text);
  client.emit('data', {uid: ids[0], data: 'hello'});
  await Promise.resolve();
  expect(writes).toEqual([{uid: ids[0], data: 'hello'}]);
  const exits: string[] = [];
  client.on('session exit', ({uid}) => exits.push(uid));
  client.emit('exit', {uid: ids[0]});
  for (const events of channels) events.onmessage({type: 'exit'});
  await Promise.resolve();
  expect(exits).toEqual(ids.slice(1));
  mockIPC(cmd => cmd === 'hys_config' ? {settings: {}, scripts: [], extensions: []} : undefined);
  await reload();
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
    setVibrancy('dark');
    setVibrancy(null);
    setVibrancy('sidebar');
    setVibrancy('');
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

test('SSH destinations support host formats and validate structured input', () => {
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
    id: 'test/status',
    source: `
        exports.activate = hys => {
          window.events.push('start');
          hys.commands.register('status.show', () => window.events.push('hit'));
          return () => window.events.push('stop');
        };
    `
  };
  const initial = {
    revision: 'one',
    settings: {config: {cursorColor: '#fff', profiles: [{name: 'default', config: {foregroundColor: '#eee'}}]}},
    theme: {backgroundColor: '#252525', cursorColor: '#000', foregroundColor: '#333', colors: {cyan: '#00eeee'}},
    extensions: [], scripts: [pkg]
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
  next = {...next, revision: 'two', scripts: []};
  await reload();
  expect(runCommand('status.show')).toBeFalse();
  expect(events).toEqual(['start', 'hit', 'start', 'stop', 'stop']);
});

test('a broken Hys activation leaves the working commands intact and rolls back only its revision', async () => {
  const events: string[] = [];
  Object.assign(window, {events});
  const pkg = (source: string) => ({id: 'local:probe', source});
  const good = {revision: 'good', settings: {}, extensions: [], scripts: [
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
    next = {...good, scripts: [broken]};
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
