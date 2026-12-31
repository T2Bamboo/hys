import notify from '../app/notify';
import type {Plugin} from './hooks';
import type {Package} from './loader';

type Command = () => void | Promise<void>;
type Dispose = () => void;
export type HysApi = {
  commands: {register: (id: string, callback: Command) => Dispose};
  notify: typeof notify;
};

export function loadNative(pkg: Package): Plugin {
  const metadata = JSON.parse(pkg.files['package.json']);
  const module = {exports: {} as {activate?: (api: HysApi) => void | Dispose}};
  const run = new Function('module', 'exports', pkg.files['dist/index.cjs']);
  run(module, module.exports);
  const start = module.exports.activate;
  if (typeof start !== 'function') throw new Error('Expected exports.activate(hys)');
  return {name: pkg.name, local: pkg.local, version: metadata.version, hooks: {}, start};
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
export function preparePlugins(plugins: Plugin[]) {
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
  for (const plugin of plugins) {
    if (!plugin.start) continue;
    try {
      const cleanup = plugin.start({commands: {register}, notify});
      if (cleanup !== undefined && typeof cleanup !== 'function') throw new Error('activate must return a cleanup function or nothing');
      if (cleanup) cleanups.push(cleanup);
    } catch (error) {
      dispose();
      throw new Error(plugin.name + ' · activate: ' + error, {cause: error});
    }
  }
  return {
    dispose,
    publish() {
      stopPlugins();
      current = {commands, dispose};
    }
  };
}
