import type {HyperActions, HyperDispatch, HyperState, Middleware, Reducer} from '../types/hyper';
import notify from '../app/notify';

export type Plugin = {
  name: string;
  version: string;
  local: boolean;
  start?: (api: import('./api').HysApi) => void | (() => void);
  // Hyper packages export arbitrary JavaScript functions. Check results at the boundary.
  hooks: Record<string, (...args: unknown[]) => unknown>;
};

export let modules: Plugin[] = [];
export let appModules: Plugin[] = [];
let middleware: Plugin[] = [];

export function appOrder(plugins: Plugin[]) {
  const migrated = (plugin: Plugin) => plugin.local && plugin.name === 'migrated-hyper3-config';
  return [...plugins.filter(migrated), ...plugins.filter(plugin => !migrated(plugin))];
}

export function activate(plugins: Plugin[]) {
  modules = plugins;
  appModules = appOrder(plugins);
  middleware = plugins.filter(plugin => plugin.hooks.middleware);
}

export function applyMiddleware(api: {dispatch: HyperDispatch; getState: () => HyperState}, next: HyperDispatch, action: HyperActions) {
  const chain = middleware.reduceRight<HyperDispatch>((forward, plugin) => current => {
    let forwarded = false;
    try {
      const middleware = plugin.hooks.middleware as Middleware;
      return middleware(api)(updated => {
        forwarded = true;
        return forward(updated);
      })(current);
    } catch (error) {
      // A plugin throwing after next() must never cause a second PTY write.
      notify(plugin.name, 'middleware: ' + error);
      if (!forwarded) return forward(current);
    }
  }, next);
  return chain(action);
}

export function transform<T>(
  hook: string, value: T, args: unknown[] = [], list = modules, report: (name: string, message: string) => void = notify
): T {
  for (const plugin of list) {
    const fn = plugin.hooks[hook];
    if (!fn) continue;
    try {
      const next = fn(...args, value);
      if (!next || typeof next !== typeof value || Array.isArray(next) !== Array.isArray(value)) {
        throw new Error('Invalid return value');
      }
      value = next as T;
    } catch (error) {
      report(plugin.name, hook + ': ' + error);
    }
  }
  return value;
}

function decorateReducer<S>(hook: string, reduce: Reducer<S, HyperActions>): Reducer<S, HyperActions> {
  return (state, action) => {
    let result = reduce(state, action);
    for (const plugin of modules) {
      const fn = plugin.hooks[hook];
      if (!fn) continue;
      try {
        const next = fn(result, action);
        if (!next || typeof next !== 'object') throw new Error('Invalid state');
        result = next as S;
      } catch (error) {
        notify(plugin.name, hook + ': ' + error);
      }
    }
    return result;
  };
}

export const decorateUIReducer = (fn: import('../types/hyper').IUiReducer) => decorateReducer('reduceUI', fn);
export const decorateSessionsReducer = (fn: import('../types/hyper').ISessionReducer) => decorateReducer('reduceSessions', fn);
export const decorateTermGroupsReducer = (fn: import('../types/hyper').ITermGroupReducer) => decorateReducer('reduceTermGroups', fn);
