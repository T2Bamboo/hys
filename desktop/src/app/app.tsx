import {forwardRef, useEffect, useRef, type CSSProperties} from 'react';

import Mousetrap from 'mousetrap';
import stylis from 'stylis';

import type {HyperState, HyperProps, HyperDispatch} from '../types/hyper';
import defaults from '../config/defaults.json';
import * as uiActions from '../store/actions/ui';
import {getRegisteredKeys, getCommandHandler, shouldPreventDefault} from './command-registry';
import type Terms from '../components/terminal/terms';
import {connect} from '../plugins/decorators';
import {useVibrancy} from '../plugins/host';

import SettingsDialog from '../components/settings/settings-dialog';
import {HeaderContainer} from '../components/title-bar/header-container';
import NotificationsContainer from '../components/notifications/notifications-container';
import TermsContainer from '../components/terminal/terms-container';

const isMac = /Mac/.test(navigator.userAgent);

const Hyper = forwardRef<HTMLDivElement, HyperProps>((props, ref) => {
  const {execCommand, lastConfigUpdate} = props;
  // Hyper lets the native material draw the backdrop. Painting the theme here
  // as well would tint the entire window a second time.
  const vibrant = useVibrancy();
  const backgroundColor = vibrant ? 'transparent' : props.backgroundColor;
  const terms = useRef<Terms | null>(null);

  useEffect(() => {
    const listeners = new AbortController();
    // Capture shortcuts before xterm handles control characters.
    const captureTarget = {
      addEventListener: (name: string, handler: EventListener) => {
        window.addEventListener(name, handler, {capture: true, signal: listeners.signal});
      }
    };
    const mousetrap = new Mousetrap(captureTarget as unknown as HTMLElement);
    mousetrap.stopCallback = event => event.target instanceof Element && Boolean(event.target.closest('dialog')) || event.isComposing || event.keyCode === 229;
    for (const [shortcut, command] of Object.entries(getRegisteredKeys())) {
      mousetrap.bind(shortcut, event => {
        Object.assign(event, {catched: true});
        execCommand(command, getCommandHandler(command), event);
        if (shouldPreventDefault(command)) event.preventDefault();
      }, 'keydown');
    }
    return () => {
      mousetrap.reset();
      listeners.abort();
    };
  }, [execCommand, lastConfigUpdate]);

  useEffect(() => {
    handleFocusActive(props.activeSession);
  }, [props.activeSession]);

  const handleFocusActive = (uid?: string | null) => {
    const term = uid && terms.current?.getTermByUid(uid);
    if (term) {
      term.focus();
    }
  };

  const handleSelectAll = () => {
    const term = terms.current?.getActiveTerm();
    if (term) {
      term.selectAll();
    }
  };

  useEffect(() => {
    window.rpc.on('term selectAll', handleSelectAll);
    return () => { window.rpc.removeListener('term selectAll', handleSelectAll); };
  }, []);

  const onTermsRef = (_terms: Terms | null) => {
    terms.current = _terms;
    window.focusActiveTerm = (uid?: string) => {
      if (uid) {
        handleFocusActive(uid);
      } else {
        terms.current?.getActiveTerm()?.focus();
      }
    };
  };

  const {isMac: isMac_, customCSS, uiFontFamily, borderColor, maximized, fullScreen} = props;
  const palette = {
    '--hys-background': props.backgroundColor,
    '--hys-foreground': props.foregroundColor,
    '--hys-border': borderColor,
    '--hys-primary': props.cursorColor,
    '--hys-primary-foreground': props.cursorAccentColor
  } as CSSProperties;
  const customBackground = props.backgroundColor !== defaults.settings.backgroundColor;
  const borderWidth = isMac_ ? '' : `${maximized ? '0' : '1'}px`;
  stylis.set({prefix: false});
  return (
    <div id="hyper" ref={ref} style={palette} data-custom-background={customBackground || undefined}>
      <div
        style={{fontFamily: uiFontFamily, borderColor, borderWidth, backgroundColor}}
        className={`hyper_main ${isMac_ && 'hyper_mainRounded'} ${fullScreen ? 'fullScreen' : ''}`}
      >
        <HeaderContainer />
        <TermsContainer ref_={onTermsRef} vibrant={vibrant} />
        {props.customInnerChildren}
      </div>

      <SettingsDialog />
      <NotificationsContainer />

      {props.customChildren}

      <style>
        {`
          .hyper_main {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            border: 1px solid var(--hys-border);
          }

          .hyper_mainRounded {
            border-radius: 10.5px;
            overflow: hidden;
          }
        `}
      </style>

      {/*
        Add custom CSS to Hyper.
        We add a scope to the customCSS so that it can get around the weighting applied by styled-jsx
      */}
      <style dangerouslySetInnerHTML={{__html: stylis('#hyper', customCSS)}} />
    </div>
  );
});

Hyper.displayName = 'Hyper';

const mapStateToProps = (state: HyperState) => {
  return {
    isMac,
    customCSS: state.ui.css,
    uiFontFamily: state.ui.uiFontFamily,
    borderColor: state.ui.borderColor,
    activeSession: state.sessions.activeUid,
    backgroundColor: state.ui.backgroundColor,
    foregroundColor: state.ui.foregroundColor,
    cursorColor: state.ui.cursorColor,
    cursorAccentColor: state.ui.cursorAccentColor,
    maximized: state.ui.maximized,
    fullScreen: state.ui.fullScreen,
    lastConfigUpdate: state.ui._lastUpdate
  };
};

const mapDispatchToProps = (dispatch: HyperDispatch) => {
  return {
    execCommand: (command: string, fn: (e: KeyboardEvent, dispatch: HyperDispatch) => void, e: KeyboardEvent) => {
      dispatch(uiActions.execCommand(command, fn, e));
    }
  };
};

const App = connect(mapStateToProps, mapDispatchToProps)(Hyper, 'Hyper');

export default App;

export type HyperConnectedProps = ReturnType<typeof mapStateToProps> & ReturnType<typeof mapDispatchToProps>;
