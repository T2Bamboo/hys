import {useMemo, type ComponentType} from 'react';
import type {HysDispatch, HysState} from '../types/hys';
import {dispatch, useTerminal} from './configure-store';

export function connect<S extends object, D extends object>(
  select: (state: HysState) => S,
  handlers: (dispatch: HysDispatch) => D
) {
  return function bind<P extends S & D>(Component: ComponentType<P>) {
    return function Connected(props: Omit<P, keyof S | keyof D>) {
      const state = useTerminal(select);
      const actions = useMemo(() => handlers(dispatch), []);
      return <Component {...({...props, ...state, ...actions} as P)} />;
    };
  };
}
