import {loadNative} from './api';
import {availableExtensions} from './extensions';
import type {Plugin} from './hooks';

export type Package = {native?: boolean; name: string; local: boolean; error?: string; files: Record<string, string>};

// Resolve only files shipped with this configured package and explicit host modules.
export function loadPlugin(pkg: Package, host: Record<string, unknown>, platform: string): Plugin {
  if (pkg.error) throw new Error(pkg.error);
  if (pkg.native) return loadNative(pkg);
  const {files, name, local} = pkg;
  const metadata = JSON.parse(files['package.json'] || '{}');
  const cache = new Map<string, {exports: unknown}>();
  function load(id: string): unknown {
    if (id.endsWith('.node')) throw new Error('Unsupported native Node addon: ' + id);
    const path = [id, id + '.js', id + '.cjs', id + '.json', id + '/index.js']
      .find(file => Object.hasOwn(files, file));
    if (!path) throw new Error('Missing module ' + id);
    if (cache.has(path)) return cache.get(path)!.exports;
    const module: {exports: unknown} = {exports: {}};
    cache.set(path, module);
    if (path.endsWith('.json')) return module.exports = JSON.parse(files[path]);
    if (path.endsWith('.css')) return module.exports = files[path];
    const directory = path.split('/').slice(0, -1);
    function requireModule(request: string) {
      if (Object.hasOwn(host, request)) return host[request];
      if (!request.startsWith('.')) {
        const search = [...directory];
        while (true) {
          const folder = [...search, 'node_modules', request].join('/');
          const manifest = files[folder + '/package.json'];
          if (manifest) {
            const main = JSON.parse(manifest).main || 'index.js';
            return load(folder + '/' + main.replace(/^\.\//, ''));
          }
          if (Object.hasOwn(files, folder + '.js')) return load(folder);
          if (!search.length) throw new Error('Unsupported dependency: ' + request);
          search.pop();
        }
      }
      const parts = [...directory];
      for (const part of request.split('/')) {
        if (!part || part === '.') continue;
        if (part === '..') {
          if (!parts.length) throw new Error('Outside plugin directory');
          parts.pop();
        } else {
          parts.push(part);
        }
      }
      return load(parts.join('/'));
    }
    const run = new Function('module', 'exports', 'require', 'process', '__dirname', '__filename', files[path]);
    run(module, module.exports, requireModule, {platform, env: {}}, directory.join('/'), path);
    return module.exports;
  }
  const entry = typeof metadata.browser === 'string' ? metadata.browser : metadata.main || 'index.js';
  const raw = load(entry.replace(/^\.\//, ''));
  if (!raw || typeof raw !== 'object') throw new Error('Invalid module exports');
  const hooks: Plugin['hooks'] = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'function') hooks[key] = value.bind(raw);
  }
  if (!Object.keys(hooks).some(key => availableExtensions.has(key))) {
    throw new Error('No Hyper plugin hooks exported');
  }
  if (hooks.mapHyperTermState) hooks.mapHyperState = hooks.mapHyperTermState;
  if (hooks.mapHyperTermDispatch) hooks.mapHyperDispatch = hooks.mapHyperTermDispatch;
  // Hyper recognizes this historical export but calls decorateHyper when both exist.
  if (!hooks.decorateHyper && hooks.decorateHyperTerm) hooks.decorateHyper = hooks.decorateHyperTerm;
  return {name, version: metadata.version ?? 'local', local, hooks};
}
