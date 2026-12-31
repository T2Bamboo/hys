import type {HyperDispatch} from '../types/hyper';

import {closeSearch} from '../store/actions/sessions';
import {getKeymaps} from '../config/config';

const defaults: Record<string, (event: KeyboardEvent, dispatch: HyperDispatch) => void> = {
  'editor:search-close': (e, dispatch) => {
    dispatch(closeSearch(undefined, e));
    window.focusActiveTerm();
  }
};

let commands = {...defaults};
export function clearCommands() {
  commands = {...defaults};
}

export const getRegisteredKeys = () => {
  const keymaps = getKeymaps();

  return Object.keys(keymaps).reduce((result: Record<string, string>, actionName) => {
    const commandKeys = keymaps[actionName];
    commandKeys.forEach((shortcut) => {
      result[shortcut] = actionName;
    });
    return result;
  }, {});
};

export const registerCommandHandlers = (cmds: typeof commands) => {
  if (!cmds) {
    return;
  }

  commands = Object.assign(commands, cmds);
};

export const getCommandHandler = (command: string) => {
  return commands[command];
};

// Let the native menu handle clipboard shortcuts.
const roleCommands = [
  'window:close',
  'editor:undo',
  'editor:redo',
  'editor:cut',
  'editor:copy',
  'editor:paste',
  'editor:selectAll',
  'window:minimize',
  'window:zoom',
  'window:toggleFullScreen'
];

export const shouldPreventDefault = (command: string) => !roleCommands.includes(command);
