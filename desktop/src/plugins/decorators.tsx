import React, {useMemo} from 'react';
import {defaultMemoize} from 'reselect';
import type {HyperDispatch, HyperState} from '../types/hyper';
import {dispatch, useTerminal} from '../store/configure-store';
import Notification from '../components/notifications/notification';
import {modules, transform} from './hooks';
import notify from '../app/notify';

export const getTabProps = <T,>(tab: unknown, parent: unknown, props: T) => transform('getTabProps', props, [tab, parent]);
export const getTabsProps = <T,>(parent: unknown, props: T) => transform('getTabsProps', props, [parent]);
export const getTermProps = <T,>(uid: string, parent: unknown, props: T) => transform('getTermProps', props, [uid, parent]);
export const getTermGroupProps = <T,>(uid: string, parent: unknown, props: T) => transform('getTermGroupProps', props, [uid, parent]);

export function decorate<P extends object>(Base: React.ComponentType<P>, name: string) {
  const cache = new WeakMap<typeof modules, React.ComponentType<P>>();
  // Hyper decorators can subclass this wrapper and expect onDecorated(null) on unmount.
  class Expose extends React.Component<P & {onDecorated?: React.Ref<unknown>}> {
    onRef = (instance: unknown) => {
      const ref = this.props.onDecorated;
      try {
        // React 19 treats a function returned by a ref as cleanup. Hyper ignores it.
        if (typeof ref === 'function') ref(instance);
        else if (ref) ref.current = instance;
      } catch (error) {
        notify('Plugin error in ' + name, 'onDecorated: ' + error);
      }
    };

    render() {
      return <Base {...this.props} ref={this.onRef} />;
    }
  }

  function wrapped() {
    const cached = cache.get(modules);
    if (cached) return cached;
    let Component: React.ComponentType<P> = Base;
    for (const plugin of modules) {
      const fn = plugin.hooks['decorate' + name];
      if (!fn) continue;
      try {
        if (Component === Base) Component = Expose;
        const Next = fn(Component, {React, PureComponent: React.PureComponent, Notification, notify});
        if (typeof Next !== 'function' && !(Next && typeof Next === 'object' && '$$typeof' in Next)) {
          throw new Error('Expected a React component');
        }
        Component = Next as React.ComponentType<P>;
      } catch (error) {
        notify(plugin.name, 'decorate' + name + ': ' + error);
      }
    }
    cache.set(modules, Component);
    return Component;
  }
  return class Decorated extends React.Component<P> {
    state: {failed: typeof modules | null} = {failed: null};
    static getDerivedStateFromError() {
      return {failed: modules};
    }
    componentDidCatch(error: Error) {
      notify('Plugin error in ' + name, error.message);
    }
    render() {
      const Component = this.state.failed === modules ? Base : wrapped();
      return <Component {...this.props} />;
    }
  };
}

export function connect<S extends object, D extends object>(
  select: (state: HyperState) => S,
  handlers: (dispatch: HyperDispatch) => D
) {
  return function bind<P extends S & D>(Base: React.ComponentType<P>, name: string) {
    const Wrapped = decorate(Base, name);
    return function Connected(props: Omit<P, keyof S | keyof D>) {
      // CONFIG_RELOAD notifies subscribers even when a plugin only changes dispatch props.
      const plugins = useTerminal(() => modules);
      // A plugin may create functions or nested props. React needs a stable snapshot
      // when it asks Zustand for the same state twice.
      const selectProps = useMemo(
        () => defaultMemoize((state: HyperState) => transform('map' + name + 'State', select(state), [state], plugins)),
        [plugins]
      );
      const stateProps = useTerminal(selectProps);
      const dispatchProps = useMemo(
        () => transform('map' + name + 'Dispatch', handlers(dispatch), [dispatch], plugins),
        [plugins]
      );
      return <Wrapped {...({...props, ...stateProps, ...dispatchProps} as P)} />;
    };
  };
}
