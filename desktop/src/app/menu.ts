import {Menu, type MenuOptions, type PredefinedMenuItemOptions} from '@tauri-apps/api/menu';
import {LogicalPosition} from '@tauri-apps/api/dpi';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {invoke} from '@tauri-apps/api/core';
import {HYS_RELEASES} from '../store/constants/updater';
import {getCommands, runCommand} from '../plugins/api';
import {showExtensions} from '../plugins/manager';
import {store} from '../store/configure-store';
import {win} from '../plugins/host';
import {appModules, transform} from '../plugins/hooks';
import notify from './notify';

type Entry = {
  label?: string;
  accelerator?: string;
  type?: string;
  role?: string;
  enabled?: boolean;
  submenu?: Entry[];
  click?: (item: Entry, focused: typeof win) => void;
};

const roles: Record<string, PredefinedMenuItemOptions['item']> = {
  copy: 'Copy', cut: 'Cut', paste: 'Paste', undo: 'Undo', redo: 'Redo',
  quit: 'Quit', hide: 'Hide', minimize: 'Minimize', separator: 'Separator'
};

function items(entries: Entry[]): NonNullable<MenuOptions['items']> {
  return entries.map(entry => {
    const role = entry.role || entry.type;
    if (role && roles[role]) return {item: roles[role]};
    const text = entry.label || '';
    if (entry.submenu) return {text, items: items(entry.submenu)};
    return {
      text, enabled: entry.enabled, accelerator: entry.accelerator,
      action: () => {
        try {
          entry.click?.(entry, win);
        } catch (error) {
          notify(text, String(error));
        }
      }
    };
  });
}

function command(label: string, id: string): Entry {
  return {label, click: () => window.rpc.emit('command', id)};
}

let activeMenu: Menu | undefined;

function launchItems(profile?: string): Entry[] {
  const suffix = profile ? ':' + profile : '';
  return [
    command('New Tab', 'tab:new' + suffix), command('New Window', 'window:new' + suffix),
    {type: 'separator'},
    command('Split Down', 'pane:splitDown' + suffix), command('Split Right', 'pane:splitRight' + suffix)
  ];
}

function shellItems(): Entry[] {
  // Tauri replaces action callbacks with IPC channels, so menu entries must be mutable.
  const profiles = Array.from(store.getState().ui.profiles, ({name}) => ({label: name, submenu: launchItems(name)}));
  return [
    ...launchItems(), {type: 'separator'}, ...profiles, {type: 'separator'},
    command('Close Pane', 'pane:close'), command('Close Window', 'window:close')
  ];
}

function editItems(): Entry[] {
  return [
    {role: 'undo'}, {role: 'redo'}, {type: 'separator'},
    {role: 'cut'}, {role: 'copy'}, {role: 'paste'}, command('Select All', 'editor:selectAll'),
    {type: 'separator'},
    {label: 'Move to…', submenu: [
      command('Previous Word', 'editor:movePreviousWord'), command('Next Word', 'editor:moveNextWord'),
      command('Line Beginning', 'editor:moveBeginningLine'), command('Line End', 'editor:moveEndLine')
    ]},
    {label: 'Delete…', submenu: [
      command('Previous Word', 'editor:deletePreviousWord'), command('Next Word', 'editor:deleteNextWord'),
      command('Line Beginning', 'editor:deleteBeginningLine'), command('Line End', 'editor:deleteEndLine')
    ]},
    {type: 'separator'}, command('Clear Buffer', 'editor:clearBuffer'), command('Find…', 'editor:search')
  ];
}

export async function popupContextMenu(selection: string) {
  const edit = editItems().filter(entry => selection || (entry.role !== 'cut' && entry.role !== 'copy'));
  const menu = await Menu.new({items: items([...edit, {type: 'separator'}, ...shellItems()])});
  try {
    await menu.popup();
  } finally {
    await menu.close();
  }
}

export function popupMenu(position?: {x: number; y: number}) {
  return activeMenu?.popup(position && new LogicalPosition(position.x, position.y));
}

export async function updateMenu() {
  const current = getCurrentWindow();
  const mac = /Mac/.test(navigator.platform);
  if (mac && !await current.isFocused()) return;
  const template: Entry[] = [
    {label: 'Hys', submenu: [
      command('Settings…', 'window:preferences'),
      {label: 'Hys Releases…', click: () => window.rpc.emit('open external', {url: HYS_RELEASES})},
      {role: 'hide'}, {role: 'quit'}
    ]},
    {label: mac ? 'Shell' : 'File', submenu: shellItems()},
    {label: 'Edit', submenu: editItems()},
    {label: 'View', submenu: [
      command('Reload', 'window:reload'), command('Full Reload', 'window:reloadFull'), {type: 'separator'},
      command('Zoom In', 'zoom:in'), command('Zoom Out', 'zoom:out'),
      command('Reset Zoom', 'zoom:reset'), command('Full Screen', 'window:toggleFullScreen')
    ]},
    {label: 'Plugins', submenu: [
      {label: 'Manage Plugins & Themes…', click: showExtensions},
      {label: 'Local Plugins', click: () => void invoke('open_config', {folder: true})},
      command('Reload Plugins', 'window:reload'),
      ...getCommands().map(id => ({label: id, click: () => runCommand(id)}))
    ]},
    {label: 'Window', submenu: [
      {role: 'minimize'}, command('Next Tab', 'tab:next'), command('Previous Tab', 'tab:prev'),
      {label: 'Select Tab', submenu: [...Array.from({length: 8}, (_, i) =>
        command(String(i + 1), 'tab:jump:' + (i + 1))), command('Last', 'tab:jump:last')]},
      {label: 'Select Pane', submenu: [command('Previous', 'pane:prev'), command('Next', 'pane:next')]},
      command('Move Tab Left', 'tab:moveLeft'), command('Move Tab Right', 'tab:moveRight')
    ]}
  ];
  const menu = await Menu.new({items: items(transform('decorateMenu', template, [], appModules))});
  if (mac) await menu.setAsAppMenu();
  else await menu.setAsWindowMenu(current);
  await activeMenu?.close();
  activeMenu = menu;
}
