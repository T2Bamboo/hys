import notify from '../app/notify';

type Command = () => void | Promise<void>;
type Dispose = () => void;
export type HysApi = {
  commands: {register: (id: string, callback: Command) => Dispose};
  notify: typeof notify;
};

export type Script = {id: string; source: string};

function loadScript(source: string) {
  const module = {exports: {} as {activate?: (api: HysApi) => void | Dispose}};
  const run = new Function('module', 'exports', source);
  run(module, module.exports);
  if (typeof module.exports.activate !== 'function') throw new Error('Expected exports.activate(hys)');
  return module.exports.activate;
}

type Registry = {
  commands: Map<string, Command>;
  dispose: () => void;
};

let current: Registry | undefined;
export const getCommands = () => Array.from(current?.commands.keys() ?? []);

export function runCommand(id: string) {
  const command = current?.commands.get(id);
  if (!command) return false;
  void Promise.resolve().then(command).catch(error => notify(id, String(error)));
  return true;
}

export function stopPlugins() {
  current?.dispose();
  current = undefined;
}

// Collect callbacks separately. A failing activation must not displace the
// commands registered by the working version.
export function activateScripts(scripts: Script[]) {
  const commands = new Map<string, Command>();
  const cleanups: Dispose[] = [];
  const dispose = () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      try { cleanup(); } catch (error) { notify('Plugin cleanup', String(error)); }
    }
    commands.clear();
  };
  const register = (id: string, callback: Command) => {
    if (!/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(id) || typeof callback !== 'function') {
      throw new Error('Expected a dotted command name and a function');
    }
    if (commands.has(id)) throw new Error('Duplicate command: ' + id);
    commands.set(id, callback);
    return () => { if (commands.get(id) === callback) commands.delete(id); };
  };
  for (const script of scripts) {
    try {
      const activate = loadScript(script.source);
      const cleanup = activate({commands: {register}, notify});
      if (cleanup !== undefined && typeof cleanup !== 'function') throw new Error('activate must return a cleanup function or nothing');
      if (cleanup) cleanups.push(cleanup);
    } catch (error) {
      dispose();
      throw new Error(script.id + ' · activate: ' + error, {cause: error});
    }
  }
  stopPlugins();
  current = {commands, dispose};
}
