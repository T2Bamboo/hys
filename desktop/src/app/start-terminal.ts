import {stopPlugins} from '../plugins/api';
import {MOVE_TAB} from '../store/constants/tabs';
import {isTauri} from '@tauri-apps/api/core';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {dispatch, pluginStore} from '../store/configure-store';
import {lifecycle, requireHost} from '../plugins/host';
import {appModules, modules} from '../plugins/hooks';
import {updateMenu} from './menu';
import notify from './notify';
import {loadConfig, reloadConfig} from '../store/actions/config';
import init from '../store/actions/init';
import {addNotificationMessage} from '../store/actions/notifications';
import * as sessionActions from '../store/actions/sessions';
import * as termGroupActions from '../store/actions/term-groups';
import * as uiActions from '../store/actions/ui';
import * as updaterActions from '../store/actions/updater';
import rpc from '../runtime/rpc';
import * as config from '../config/config';
import * as plugins from '../plugins/decorators';

Object.assign(window, {store: pluginStore, rpc, config, plugins});

rpc.on('ready', () => {
  dispatch(init());
  dispatch(uiActions.setFontSmoothing());
});

rpc.on('session add', (data) => {
  dispatch(sessionActions.addSession(data));
});

rpc.on('session data', (d: string) => {
  // the uid is a uuid v4 so it's 36 chars long
  const uid = d.slice(0, 36);
  const data = d.slice(36);
  dispatch(sessionActions.addSessionData(uid, data));
});

rpc.on('session data send', ({uid, data, escaped}) => {
  dispatch(sessionActions.sendSessionData(uid, data, escaped));
});

rpc.on('session exit', ({uid}) => {
  dispatch(termGroupActions.ptyExitTermGroup(uid));
});

rpc.on('termgroup close req', () => {
  dispatch(termGroupActions.exitActiveTermGroup());
});

rpc.on('session clear req', () => {
  dispatch(sessionActions.clearActiveSession());
});

rpc.on('session move word left req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1bb'));
});

rpc.on('session move word right req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1bf'));
});

rpc.on('session move line beginning req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1bOH'));
});

rpc.on('session move line end req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1bOF'));
});

rpc.on('session del word left req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1b\x7f'));
});

rpc.on('session del word right req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1bd'));
});

rpc.on('session del line beginning req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1bw'));
});

rpc.on('session del line end req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x10B'));
});

rpc.on('session break req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x03'));
});

rpc.on('session stop req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1a'));
});

rpc.on('session quit req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x1c'));
});

rpc.on('session tmux req', () => {
  dispatch(sessionActions.sendSessionData(null, '\x02'));
});

rpc.on('session search', () => {
  dispatch(sessionActions.openSearch());
});

rpc.on('session search close', () => {
  dispatch(sessionActions.closeSearch());
});

rpc.on('termgroup add req', ({activeUid, profile}) => {
  dispatch(termGroupActions.requestTermGroup(activeUid, profile));
});

rpc.on('split request horizontal', ({activeUid, profile}) => {
  dispatch(termGroupActions.requestHorizontalSplit(activeUid, profile));
});

rpc.on('split request vertical', ({activeUid, profile}) => {
  dispatch(termGroupActions.requestVerticalSplit(activeUid, profile));
});

rpc.on('reset fontSize req', () => {
  dispatch(uiActions.resetFontSize());
});

rpc.on('increase fontSize req', () => {
  dispatch(uiActions.increaseFontSize());
});

rpc.on('decrease fontSize req', () => {
  dispatch(uiActions.decreaseFontSize());
});

rpc.on('move left req', () => {
  dispatch(uiActions.moveLeft());
});

rpc.on('move right req', () => {
  dispatch(uiActions.moveRight());
});

rpc.on('move jump req', (index) => {
  dispatch(uiActions.moveTo(index));
});

rpc.on('move tab req', direction => dispatch({type: MOVE_TAB, direction}));

rpc.on('next pane req', () => {
  dispatch(uiActions.moveToNextPane());
});

rpc.on('prev pane req', () => {
  dispatch(uiActions.moveToPreviousPane());
});

rpc.on('open file', ({path}) => {
  dispatch(uiActions.openFile(path));
});

rpc.on('open ssh', (parsedUrl) => {
  dispatch(uiActions.openSSH(parsedUrl));
});

rpc.on('update available', ({releaseName, releaseNotes, releaseUrl, canInstall}) => {
  dispatch(updaterActions.updateAvailable(releaseName, releaseNotes, releaseUrl, canInstall));
});

rpc.on('move', (window) => {
  dispatch(uiActions.windowMove(window));
});

rpc.on('windowGeometry change', (data) => {
  dispatch(uiActions.windowGeometryUpdated(data));
});

rpc.on('add notification', ({text, url, dismissable}) => {
  dispatch(addNotificationMessage(text, url, dismissable));
});

rpc.on('enter full screen', () => {
  dispatch(uiActions.enterFullScreen());
});

rpc.on('leave full screen', () => {
  dispatch(uiActions.leaveFullScreen());
});


export async function startTerminal(mount: () => void) {
  Object.assign(window, {require: requireHost});
  if (await config.reload() === 'redirected') return;
  if (isTauri() && getCurrentWindow().label === 'main') {
    const current = getCurrentWindow();
    await current.show();
    await current.setFocus();
  }
  dispatch(loadConfig(config.getConfig()));
  const refreshMenu = () => void updateMenu().catch(error => notify('Menu', String(error)));
  config.subscribe(() => {
    dispatch(reloadConfig(config.getConfig()));
    refreshMenu();
  });
  rpc.on('reload', () => void config.reload(true));
  rpc.emitter.on('preferences', () => rpc.emit('command', 'window:preferences'));
  mount();
  rpc.emitter.emit('ready');
  if (isTauri()) {
    refreshMenu();
    void getCurrentWindow().onFocusChanged(({payload}) => {
      if (payload && /Mac/.test(navigator.platform)) refreshMenu();
    });
    setInterval(() => void config.reload(), 2500);
    document.addEventListener('mousedown', event => {
      if (event.button === 0 && event.target instanceof Element &&
          event.target.closest('.header_header') && !event.target.closest('.tab_tab, button, svg')) {
        void getCurrentWindow().startDragging();
      }
    });
    window.addEventListener('pagehide', () => {
      stopPlugins();
      lifecycle('onRendererUnload', modules);
      lifecycle('onUnload', appModules);
    });
  }
}
