import {afterEach, expect, spyOn, test} from 'bun:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import init from '../store/actions/init';
import {updateAvailable} from '../store/actions/updater';
import {addSession, addSessionData, setSessionXtermTitle} from '../store/actions/sessions';
import {addNotificationMessage} from '../store/actions/notifications';
import {ptyExitTermGroup, requestTermGroup, userExitTermGroup} from '../store/actions/term-groups';
import {getRootGroups} from '../store/selectors';
import {moveTo} from '../store/actions/ui';
import {HeaderContainer} from '../components/title-bar/header-container';
import Notifications from '../components/notifications/notifications-container';
import rpc from '../runtime/rpc';
import terms from '../runtime/term-registry';
import {decorateValue, resolveProfile} from '../config/config';
import {connect} from '../plugins/decorators';
import {activate, transform} from '../plugins/hooks';
import {host} from '../plugins/host';
import {loadPlugin} from '../plugins/loader';
import {parseHyperConfig} from '../config/import-hyper';
import {dispatch, store} from '../store/configure-store';
import mapKeys from '../config/map-keys';
import {getColorMap} from '../config/colors';

afterEach(() => {
  activate([]);
  store.setState(store.getInitialState(), true);
});

function plugin(source: string, dependencies: Record<string, unknown> = {}) {
  return loadPlugin({name: 'example', local: true, files: {'index.js': source}}, dependencies, 'darwin');
}

test('middleware can intercept the first tab before a shell is created', () => {
  const observer = plugin(`
    const seen = [];
    exports.events = () => seen;
    exports.middleware = () => next => action => {
      seen.push(action.type);
      if (action.type !== 'TERM_GROUP_REQUEST') return next(action);
    };
  `);
  activate([observer]);
  const openTab = () => dispatch(requestTermGroup(undefined, undefined));
  rpc.on('termgroup add req', openTab);
  try {
    dispatch(init());
    expect(observer.hooks.events()).toEqual(['INIT', 'TERM_GROUP_REQUEST']);
  } finally {
    rpc.removeListener('termgroup add req', openTab);
  }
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

test('loads CommonJS themes in order, including nested dependencies and legacy colors', () => {
  const first = loadPlugin({
    name: 'theme', local: false, files: {
      'package.json': '{"main":"./lib/index.js"}',
      'lib/index.js': "exports.decorateConfig = config => ({...config, colors: require('palette')});",
      'node_modules/palette/package.json': '{"main":"index.js"}',
      'node_modules/palette/index.js': "module.exports = require('./colors.json');",
      'node_modules/palette/colors.json': '["#000", "#f00"]'
    }
  }, {}, 'darwin');
  const last = plugin('exports.decorateConfig = config => ({...config, cursorColor: config.colors[1]});');
  activate([first, last]);
  const config = transform('decorateConfig', {colors: [], cursorColor: ''});
  expect(config.cursorColor).toBe('#f00');
  expect(getColorMap(config.colors)).toEqual({black: '#000', red: '#f00'});
});

test('Hyper middleware and reduceUI see Zustand actions, including dispatch from a thunk', () => {
  activate([plugin(`
    exports.middleware = store => next => action => {
      if (action.value === 15) return;
      return next({...action, value: action.value + 1});
    };
    exports.reduceUI = (state, action) => state.set('fontSizeOverride', state.fontSizeOverride * 2);
  `)]);
  dispatch(send => send({type: 'UI_FONT_SIZE_SET', value: 12}));
  expect(store.getState().ui.fontSizeOverride).toBe(26);
  dispatch({type: 'UI_FONT_SIZE_SET', value: 15});
  expect(store.getState().ui.fontSizeOverride).toBe(26);
  activate([]);
  dispatch({type: 'UI_FONT_SIZE_SET', value: 14});
  expect(store.getState().ui.fontSizeOverride).toBe(14);
});

test('imports static legacy settings and maps the ninth prefixed shortcut to last', () => {
  const config = parseHyperConfig("module.exports = {config:{css: `body {}`}, plugins:['theme'],};");
  expect(config.config?.css).toBe('body {}');
  expect(config.plugins).toEqual(['theme']);
  expect(mapKeys({'tab:jump:prefix': 'command'})['tab:jump:last']).toEqual(['command+9']);
  expect(() => parseHyperConfig('module.exports = {config: doSomething()};')).toThrow();
});

test('profile values override defaults before ordered configuration and keymap hooks', () => {
  const raw = parseHyperConfig(`{
    config: {
      fontSize: 12, shellArgs: ['--login'], env: {BASE: 'yes'},
      profiles: [{name: 'work', config: {fontSize: 14, shellArgs: [], env: {PROFILE: 'work'}}}]
    }
  }`);
  const first = plugin(`
    exports.decorateConfig = c => ({...c, fontSize: c.fontSize + 1, colors: ['#111'], css:'x-screen x-row {}'});
    exports.decorateKeymaps = keys => ({...keys, 'tab:jump:prefix':'command', 'tab:new':['ctrl+t','alt+t']});
  `);
  const second = plugin('exports.decorateConfig = c => ({...c, fontSize: c.fontSize * 2});');
  const config = resolveProfile(raw, 'work', [first, second]);
  expect(config.fontSize).toBe(30);
  expect(config.shellArgs).toEqual([]);
  expect(config.env).toEqual({BASE: 'yes', PROFILE: 'work'});
  expect(config.colors.black).toBe('#111');
  expect(config.colors.red).toBeTruthy();
  expect(config.css).toBe('.xterm-rows > div {}');
  expect(resolveProfile(raw, 'work', [second, first]).fontSize).toBe(29);
  expect(resolveProfile(raw, 'default', []).shellArgs).toEqual(['--login']);
  const keys = mapKeys(decorateValue('decorateKeymaps', {}, [first]));
  expect(keys['tab:jump:last']).toEqual(['command+9']);
  expect(keys['tab:new']).toEqual(['ctrl+t', 'alt+t']);
});

test('writes PTY data once between plugin middleware and reducers, then runs effects', () => {
  const events: string[] = [];
  const probe = plugin('exports.reduceUI = state => state;');
  probe.hooks.middleware = () => (next: (action: unknown) => void) => (action: {type: string}) => {
    events.push(action.type);
    next(action);
  };
  probe.hooks.reduceSessions = state => {
    events.push('reduceSessions');
    return state;
  };
  activate([probe]);
  Object.assign(terms, {probe: {termWrapperRef: {}, write: (data: string) => events.push(data)}});
  try {
    dispatch(addSessionData('probe', 'Tiếng Việt'));
    expect(events).toEqual(['SESSION_ADD_DATA', 'reduceSessions', 'SESSION_PTY_DATA', 'Tiếng Việt', 'reduceSessions']);
  } finally {
    delete terms.probe;
  }
});

test('pane middleware writes hidden output once and yields to xterm after restore', () => {
  const output: string[] = [];
  const pane = {
    termWrapperRef: null as object | null,
    write: (data: string) => output.push(data)
  };
  const navigation = plugin(`
    const pane = require('pane');
    exports.middleware = () => next => action => {
      if (action.type === 'SESSION_PTY_DATA' && !pane.termWrapperRef) pane.write(action.data);
      return next(action);
    };
  `, {pane});
  activate([navigation]);
  Object.assign(terms, {pane});
  try {
    dispatch(addSessionData('pane', 'hidden'));
    pane.termWrapperRef = {};
    dispatch(addSessionData('pane', 'restored'));
    expect(output).toEqual(['hidden', 'restored']);
  } finally {
    delete terms.pane;
  }
});

test('legacy plugins can extend the decorated component and use the host React modules', () => {
  const extension = plugin(`
    const React = require('react');
    const Component = require('hyper/component');
    const Notification = require('hyper/Notification');
    const notify = require('hyper/notify');
    const decorate = require('hyper/decorate');
    exports.decorateTerms = (Base, api) => class extends Base {
      render() {
        const shared = React === api.React && Component === api.PureComponent &&
          Notification === api.Notification && notify === api.notify &&
          require('react-dom').version === React.version;
        return React.createElement('section', {'data-shared': shared}, super.render());
      }
    };
    exports.view = () => React.createElement(decorate(class extends Component {
      render() { return React.createElement('span', null, 'pane'); }
    }, 'Terms'));
  `, host);
  activate([extension]);
  const view = extension.hooks.view() as React.ReactElement;
  expect(renderToStaticMarkup(view)).toBe('<section data-shared="true"><span>pane</span></section>');
});

test('background PTY exit preserves foreground focus and leaves a selectable tab', () => {
  const observer = plugin(`
    const sessions = [], panes = [], titles = [];
    exports.counts = () => ({sessions, panes, titles});
    exports.reduceSessions = (state, action) => {
      if (action.type === 'SESSION_SET_XTERM_TITLE') titles.push(state.sessions[action.uid].title);
      if (action.type === 'SESSION_ADD' || action.type === 'SESSION_PTY_EXIT') {
        sessions.push(Object.keys(state.sessions).length);
      }
      return state;
    };
    exports.reduceTermGroups = (state, action) => {
      if (action.type === 'SESSION_ADD' || action.type === 'TERM_GROUP_EXIT') {
        panes.push(Object.values(state.termGroups).filter(group => group.sessionUid).length);
      }
      return state;
    };
  `);
  activate([observer]);
  const shell = {shell: '/bin/sh', pid: 1, profile: 'default'};
  dispatch(addSession({...shell, uid: 'left'}));
  dispatch(addSession({...shell, uid: 'right', splitDirection: 'VERTICAL'}));
  dispatch(setSessionXtermTitle('right', ' split shell '));
  dispatch(addSession({...shell, uid: 'foreground'}));
  const focused = store.getState().termGroups.activeRootGroup;
  dispatch(ptyExitTermGroup('right'));
  const {sessions, termGroups} = store.getState();
  expect(sessions.activeUid).toBe('foreground');
  expect(termGroups.activeRootGroup).toBe(focused);
  expect(Object.values(termGroups.activeSessions).sort()).toEqual(['foreground', 'left']);
  expect(Object.keys(sessions.sessions).sort()).toEqual(['foreground', 'left']);
  expect(observer.hooks.counts()).toEqual({sessions: [1, 2, 3, 2], panes: [1, 2, 3, 2], titles: ['split shell']});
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

test('legacy Hyper mapping hooks feed two React wrappers in load order', () => {
  const Hyper = connect(
    () => ({title: 'terminal'}),
    () => ({label: () => 'unbound'})
  )(({title, label}) => createElement('span', null, title, label()), 'Hyper');
  const mapping = plugin(`
    exports.mapHyperTermState = (state, props) => ({...props, title: props.title + (state.sessions.activeUid || '-idle')});
    exports.mapHyperTermDispatch = (dispatch, props) => {
      exports.update = value => dispatch({type: 'UI_FONT_SIZE_SET', value});
      return {...props, label: () => '-connected'};
    };
    exports.setFont = value => exports.update(value);
    exports.decorateHyper = (Base, {React}) => props => React.createElement('i', null, React.createElement(Base, props));
  `);
  activate([mapping, plugin(`
    exports.decorateHyper = (Base, {React}) => props => React.createElement('b', null, React.createElement(Base, props));
  `)]);
  expect(renderToStaticMarkup(createElement(Hyper))).toBe('<b><i><span>terminal-idle-connected</span></i></b>');
  mapping.hooks.setFont(16);
  expect(store.getState().ui.fontSizeOverride).toBe(16);
  activate([]);
  expect(renderToStaticMarkup(createElement(Hyper))).toBe('<span>terminalunbound</span>');
});

test('decorated tabs track the active shell and call the original change and close handlers once', () => {
  const observer = plugin(`
    const actions = [];
    exports.middleware = () => next => action => {
      actions.push(action.type);
      return next(action);
    };
    exports.mapHeaderState = (state, props) => ({
      ...props, tabs: props.tabs.map(tab => ({...tab, title: tab.title + (tab.isActive ? '*' : '')}))
    });
    exports.mapHeaderDispatch = (dispatch, props) => {
      exports.select = props.onChangeTab;
      return props;
    };
    exports.decorateTabs = (Tabs, {React}) => props => React.createElement('section', null, React.createElement(Tabs, props));
    exports.getTabsProps = (parent, props) => ({...props, customChildrenBefore: 'tabs=' + parent.tabs.length});
    exports.getTabProps = (tab, parent, props) => ({...props, text: props.text + '/' + parent.tabs.length});
    exports.decorateTab = (Tab, {React}) => props => {
      if (props.isFirst) exports.close = props.onClose;
      return React.createElement(Tab, {...props, text: 'shell-' + props.text});
    };
    exports.selectTab = uid => exports.select(uid);
    exports.closeFirst = () => exports.close();
    exports.actions = () => actions.filter(type => type === 'CHANGE_TAB' || type === 'CLOSE_TAB');
  `);
  activate([observer]);
  const shell = {shell: '/bin/sh', pid: 1, profile: 'default'};
  dispatch(addSession({...shell, uid: 'a'}));
  const first = store.getState().termGroups.activeRootGroup;
  dispatch(addSession({...shell, uid: 'b'}));
  dispatch(setSessionXtermTitle('a', 'alpha'));
  dispatch(setSessionXtermTitle('b', 'beta'));
  const markup = renderCurrentState(HeaderContainer);
  expect(markup).toContain('<section><nav');
  expect(markup).toContain('tabs=2');
  expect(markup).toContain('shell-beta*/2');
  observer.hooks.selectTab(first);
  expect(renderCurrentState(HeaderContainer)).toContain('shell-alpha*/2');
  observer.hooks.closeFirst();
  expect(observer.hooks.actions()).toEqual(['CHANGE_TAB', 'CLOSE_TAB']);
  expect(store.getState().sessions.activeUid).toBe('b');
  expect(Object.keys(store.getState().sessions.sessions)).toEqual(['b']);
});

test('notification decorators and dispatch hooks share the same message state', () => {
  const observer = plugin(`
    exports.mapNotificationsState = (state, props) => ({...props, messageText: 'plugin ' + state.ui.messageText});
    exports.mapNotificationsDispatch = (dispatch, props) => {
      exports.dismiss = props.onDismissMessage;
      return props;
    };
    exports.dismissMessage = () => exports.dismiss();
    exports.decorateNotifications = (List, {React}) => props => React.createElement('aside', null, React.createElement(List, props));
    exports.decorateNotification = (Item, {React}) => props => React.createElement(Item, {...props, text: props.text.toUpperCase()});
  `);
  activate([observer]);
  dispatch(addNotificationMessage('ready'));
  const markup = renderCurrentState(Notifications);
  expect(markup).toContain('<aside>');
  expect(markup).toContain('PLUGIN READY');
  observer.hooks.dismissMessage();
  expect(renderCurrentState(Notifications)).not.toContain('PLUGIN READY');
  expect(store.getState().ui.notifications.message).toBe(false);
});

test('legacy update messages offer the Hys release page and preserve the plugin action', () => {
  dispatch(updateAvailable('0.2.0', 'New release', 'https://github.com/vercel/hyper/releases', true));
  const markup = renderCurrentState(Notifications);
  expect(markup).toContain('https://github.com/2noScript/hys/releases');
  expect(markup).not.toContain('vercel/hyper');
  expect(markup).not.toContain('Restart');
  expect(store.getState().ui.updateVersion).toBe('0.2.0');
});
