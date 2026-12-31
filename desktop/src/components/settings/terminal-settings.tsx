import {invoke} from '@tauri-apps/api/core';
import type {ReactNode} from 'react';
import {LuColumns2, LuPlus, LuRows2} from 'react-icons/lu';
import {changeExtensions, getKeymaps, reload} from '../../config/config';
import {showExtensions, useExtensions} from '../../plugins/manager';
import {dispatch, useTerminal} from '../../store/configure-store';
import {resetFontSize} from '../../store/actions/ui';
import {UI_FONT_SIZE_SET} from '../../store/constants/ui';
import type {SettingsTask} from './settings-dialog';

function SettingsRow({title, description, children}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="settings-row">
      <div>
        <strong>{title}</strong>
        {description && <p>{description}</p>}
      </div>
      <div className="settings-actions">{children}</div>
    </div>
  );
}

export function GeneralSettings({perform}: {perform: SettingsTask}) {
  const migrationAvailable = useExtensions(state => state.migrationAvailable);

  function migrate(action: 'migrate' | 'fresh') {
    void perform(async () => {
      const warnings = await changeExtensions([action]);
      return warnings.join(' · ') || 'Saved';
    });
  }

  return (
    <section>
      <SettingsRow title="Configuration" description="Shell, profiles and key bindings">
        <button onClick={() => void perform(() => invoke<void>('open_config', {folder: false}))}>Open hys.json</button>
      </SettingsRow>
      <SettingsRow title="Reload settings" description="Restart plugins in this window">
        <button onClick={() => void perform(async () => { await reload(true); })}>Reload</button>
      </SettingsRow>
      {migrationAvailable && (
        <SettingsRow title="Previous Hys settings" description="Import the profile and enable its local plugins.">
          <button onClick={() => migrate('fresh')}>Start fresh</button>
          <button className="primary" onClick={() => migrate('migrate')}>Import</button>
        </SettingsRow>
      )}
    </section>
  );
}

export function AppearanceSettings() {
  const {fontSize, fontSizeOverride, fontFamily, colors} = useTerminal(state => state.ui);
  const theme = useExtensions(state => state.installed.find(item => item.kind === 'theme' && item.active));
  const size = fontSizeOverride ?? fontSize;
  return (
    <>
      <section>
        <SettingsRow title="Font size" description="Zoom for this window">
          <input type="range" min={5} max={Math.max(36, fontSize, size)} value={size}
            aria-label="Font size" aria-valuetext={size + ' px'}
            onChange={event => dispatch({type: UI_FONT_SIZE_SET, value: event.target.valueAsNumber})} />
          <output>{size} px</output>
          <button disabled={fontSizeOverride === null} onClick={() => dispatch(resetFontSize())}>Reset</button>
        </SettingsRow>
        <SettingsRow title="Theme" description={theme?.displayName || theme?.name || theme?.repo || 'Default'}>
          <button onClick={showExtensions}>Manage themes</button>
        </SettingsRow>
      </section>
      <pre className="settings-preview" aria-label="Terminal preview" style={{fontSize: size, fontFamily}}>
        <span style={{color: colors.green}}>➜ </span><span style={{color: colors.cyan}}>hys </span>echo "Hello, Hys!"{'\n'}Hello, Hys!
      </pre>
    </>
  );
}

export function ProfileSettings({close}: {close: () => void}) {
  const {profiles, defaultProfile} = useTerminal(state => state.ui);
  function launch(command: string, name: string) {
    close();
    window.rpc.emit('command', command + ':' + name);
  }
  return (
    <section>
      {profiles.map(({name}) => (
        <SettingsRow key={name} title={name} description={name === defaultProfile ? 'Default profile' : undefined}>
          <button onClick={() => launch('tab:new', name)}><LuPlus aria-hidden />New tab</button>
          <button onClick={() => launch('pane:splitRight', name)}><LuColumns2 aria-hidden />Split right</button>
          <button onClick={() => launch('pane:splitDown', name)}><LuRows2 aria-hidden />Split down</button>
        </SettingsRow>
      ))}
    </section>
  );
}

export function Shortcuts() {
  useTerminal(state => state.ui._lastUpdate);
  const bindings = Object.entries(getKeymaps()).filter(([, keys]) => keys.length);
  return (
    <section aria-label="Key bindings">
      {bindings.map(([command, keys]) => (
        <div className="settings-row" key={command}>
          <code>{command}</code>
          <div className="settings-actions">{keys.map(key => <kbd key={key}>{key}</kbd>)}</div>
        </div>
      ))}
    </section>
  );
}
