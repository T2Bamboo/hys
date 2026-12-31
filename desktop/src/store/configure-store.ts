import {createStore} from 'zustand/vanilla';
import {useStore} from 'zustand';
import {useShallow} from 'zustand/react/shallow';
import type {HysState, HysDispatch} from '../types/hys';
import transition from './reducers';
import terms from '../runtime/term-registry';

export const store = createStore<HysState>(() => transition(undefined, {type: 'INIT'}));

export function useTerminal<T>(selector: (state: HysState) => T) {
  return useStore(store, useShallow(selector));
}

export const dispatch: HysDispatch = action => {
  if (typeof action === 'function') return action(dispatch, store.getState);
  if (action.type === 'SESSION_PTY_DATA') {
    const term = terms[action.uid];
    if (term?.termWrapperRef) term.write(action.data);
  }
  store.setState(state => transition(state, action), true);
  action.effect?.();
  return action;
};
