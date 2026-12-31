import {createStore} from 'zustand/vanilla';
import {useStore} from 'zustand';
import {useShallow} from 'zustand/react/shallow';
import type {HyperState, HyperDispatch} from '../types/hyper';
import transition from './reducers';
import terms from '../runtime/term-registry';
import {applyMiddleware} from '../plugins/hooks';

export const store = createStore<HyperState>(() => transition(undefined, {type: 'INIT'}));

export function useTerminal<T>(selector: (state: HyperState) => T) {
  return useStore(store, useShallow(selector));
}

// The old plugin API expects actions, including thunk and effect callbacks.
const commit: HyperDispatch = action => {
  if (typeof action === 'function') return action(dispatch, store.getState);
  if (action.type === 'SESSION_PTY_DATA') {
    // Keep xterm for remounts, but let plugins such as hyper-pane handle detached panes.
    const term = terms[action.uid];
    if (term?.termWrapperRef) term.write(action.data);
  }
  store.setState(state => transition(state, action), true);
  action.effect?.();
  return action;
};

export const dispatch: HyperDispatch = action => {
  if (typeof action === 'function') return action(dispatch, store.getState);
  return applyMiddleware({dispatch, getState: store.getState}, commit, action);
};

export const pluginStore = {dispatch, getState: store.getState, subscribe: store.subscribe};
