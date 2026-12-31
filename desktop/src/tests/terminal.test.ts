import {afterEach, expect, spyOn, test} from 'bun:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {updateAvailable} from '../store/actions/updater';
import {addSession, addSessionData, setSessionXtermTitle} from '../store/actions/sessions';
import {changeTab, closeTab} from '../store/actions/header';
import {ptyExitTermGroup, userExitTermGroup} from '../store/actions/term-groups';
import {getRootGroups} from '../store/selectors';
import {moveTo} from '../store/actions/ui';
import {HeaderContainer} from '../components/title-bar/header-container';
import Notifications from '../components/notifications/notifications-container';
import rpc from '../runtime/rpc';
import terms from '../runtime/term-registry';
import {resolveProfile} from '../config/config';
import {dispatch, store} from '../store/configure-store';
import mapKeys from '../config/map-keys';

afterEach(() => {
  store.setState(store.getInitialState(), true);
});

function renderCurrentState(Component: typeof HeaderContainer | typeof Notifications) {
  // Server rendering asks Zustand for its initial snapshot instead of the live one.
  const snapshot = spyOn(store, 'getInitialState').mockImplementation(store.getState);
  try {
    return renderToStaticMarkup(createElement(Component));
  } finally {
    snapshot.mockRestore();
  }
}

test('profiles override defaults and inherit the workspace', () => {
  const raw = {config: {
    workingDirectory: '/work', fontSize: 12, shellArgs: ['--login'], env: {BASE: 'yes'},
    profiles: [{name: 'work', config: {fontSize: 14, shellArgs: [], env: {PROFILE: 'work'}}}]
  }};
  const config = resolveProfile(raw, 'work');
  expect(config.workingDirectory).toBe('/work');
  expect(config.fontSize).toBe(14);
  expect(config.shellArgs).toEqual([]);
  expect(config.env).toEqual({BASE: 'yes', PROFILE: 'work'});
  expect(resolveProfile(raw, 'default').shellArgs).toEqual(['--login']);
  expect(mapKeys({'tab:jump:prefix': 'command'})['tab:jump:last']).toEqual(['command+9']);
});

test('writes PTY data once', () => {
  const events: string[] = [];
  Object.assign(terms, {probe: {termWrapperRef: {}, write: (data: string) => events.push(data)}});
  try {
    dispatch(addSessionData('probe', 'Tiếng Việt'));
    expect(events).toEqual(['Tiếng Việt']);
  } finally {
    delete terms.probe;
  }
});

test('background PTY exit preserves foreground focus and leaves a selectable tab', () => {
  const shell = {shell: '/bin/sh', pid: 1, profile: 'default'};
  dispatch(addSession({...shell, uid: 'left'}));
  dispatch(addSession({...shell, uid: 'right', splitDirection: 'VERTICAL'}));
  dispatch(setSessionXtermTitle('right', ' split shell '));
  expect(store.getState().sessions.sessions.right.title).toBe('split shell');
  dispatch(addSession({...shell, uid: 'foreground'}));
  const focused = store.getState().termGroups.activeRootGroup;
  dispatch(ptyExitTermGroup('right'));
  const {sessions, termGroups} = store.getState();
  expect(sessions.activeUid).toBe('foreground');
  expect(termGroups.activeRootGroup).toBe(focused);
  expect(Object.values(termGroups.activeSessions).sort()).toEqual(['foreground', 'left']);
  expect(Object.keys(sessions.sessions).sort()).toEqual(['foreground', 'left']);
});

test('moving a split tab keeps the active shell and preserves the tab position after merging panes', () => {
  const shell = {shell: '/bin/sh', pid: 1, profile: 'default'};
  for (const uid of ['a', 'b', 'c']) dispatch(addSession({...shell, uid}));
  dispatch(addSession({...shell, uid: 'd', splitDirection: 'VERTICAL'}));
  const order = () => getRootGroups(store.getState()).map(group => store.getState().termGroups.activeSessions[group.uid]);
  dispatch({type: 'MOVE_TAB', direction: -1});
  expect(order()).toEqual(['a', 'd', 'b']);
  expect(store.getState().sessions.activeUid).toBe('d');
  dispatch(ptyExitTermGroup('d'));
  expect(order()).toEqual(['a', 'c', 'b']);
  dispatch({type: 'MOVE_TAB', direction: 1});
  expect(order()).toEqual(['a', 'b', 'c']);
  dispatch(moveTo(0));
  dispatch({type: 'MOVE_TAB', direction: -1});
  expect(order()).toEqual(['a', 'b', 'c']);
  dispatch(moveTo('last'));
  expect(store.getState().sessions.activeUid).toBe('c');
});

test('closing the last tab with nested splits exits each PTY and closes once', () => {
  const emit = spyOn(rpc, 'emit').mockReturnValue(true);
  try {
    const shell = {shell: '/bin/sh', pid: 1, profile: 'default'};
    dispatch(addSession({...shell, uid: 'left'}));
    dispatch(addSession({...shell, uid: 'top', splitDirection: 'VERTICAL'}));
    dispatch(addSession({...shell, uid: 'bottom', splitDirection: 'HORIZONTAL'}));
    const root = store.getState().termGroups.activeRootGroup!;
    dispatch(userExitTermGroup(root));
    dispatch(userExitTermGroup(root));
    expect(emit.mock.calls).toEqual([
      ['exit', {uid: 'left'}], ['exit', {uid: 'top'}], ['exit', {uid: 'bottom'}], ['close']
    ]);
    expect(Object.keys(store.getState().termGroups.termGroups)).toHaveLength(0);
    expect(Object.keys(store.getState().sessions.sessions)).toHaveLength(0);
  } finally {
    emit.mockRestore();
  }
});

test('tabs select the active shell and close it once', () => {
  const shell = {shell: '/bin/sh', pid: 1, profile: 'default'};
  dispatch(addSession({...shell, uid: 'a'}));
  const first = store.getState().termGroups.activeRootGroup;
  dispatch(addSession({...shell, uid: 'b'}));
  dispatch(setSessionXtermTitle('a', 'alpha'));
  dispatch(setSessionXtermTitle('b', 'beta'));
  const markup = renderCurrentState(HeaderContainer);
  expect(markup).toContain('alpha');
  expect(markup).toContain('beta');
  dispatch(changeTab(first!));
  expect(store.getState().sessions.activeUid).toBe('a');
  dispatch(closeTab(first!));
  expect(store.getState().sessions.activeUid).toBe('b');
  expect(Object.keys(store.getState().sessions.sessions)).toEqual(['b']);
});

test('update notifications link to the Hys release page', () => {
  dispatch(updateAvailable('0.2.0', 'New release', '', true));
  const markup = renderCurrentState(Notifications);
  expect(markup).toContain('https://github.com/2noScript/hys/releases');
  expect(markup).not.toContain('Restart');
  expect(store.getState().ui.updateVersion).toBe('0.2.0');
});
