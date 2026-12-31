import {useEffect, useRef, useState, type ReactNode} from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import {LuKeyboard, LuPalette, LuPuzzle, LuSettings2, LuSquareTerminal, LuTerminal, LuX} from 'react-icons/lu';
import {useExtensions, type SettingsSection} from '../../plugins/manager';
import {AppearanceSettings, GeneralSettings, ProfileSettings, Shortcuts} from './terminal-settings';
import {PluginSettings} from './plugin-settings';
import './settings-dialog.css';

const sections = [
  {id: 'general', label: 'General', icon: LuSettings2},
  {id: 'appearance', label: 'Appearance', icon: LuPalette},
  {id: 'profiles', label: 'Profiles', icon: LuSquareTerminal},
  {id: 'plugins', label: 'Plugins', icon: LuPuzzle},
  {id: 'shortcuts', label: 'Shortcuts', icon: LuKeyboard}
] as const;

export type SettingsTask = (task: () => Promise<void | string>) => Promise<void>;

export default function SettingsDialog() {
  const section = useExtensions(state => state.section);
  return section ? <SettingsContent section={section} /> : null;
}

function SettingsContent({section}: {section: SettingsSection}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    modal?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus();
    return () => window.focusActiveTerm?.();
  }, []);

  const perform: SettingsTask = async task => {
    setBusy(true);
    setMessage('');
    try {
      setMessage(await task() || '');
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  };

  function select(id: string) {
    const next = sections.find(item => item.id === id);
    if (next && !busy) {
      setMessage('');
      useExtensions.setState({section: next.id});
    }
  }

  const close = () => dialog.current?.close();
  const panels: Record<SettingsSection, ReactNode> = {
    general: <GeneralSettings perform={perform} />,
    appearance: <AppearanceSettings />,
    profiles: <ProfileSettings close={close} />,
    plugins: <PluginSettings busy={busy} perform={perform} />,
    shortcuts: <Shortcuts />
  };

  return (
    <dialog className="settings-dialog" ref={dialog} aria-labelledby="settings-title"
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => useExtensions.setState({section: null})}>
      <header>
        <LuTerminal aria-hidden />
        <h1 id="settings-title">Settings</h1>
        <span className="settings-current">{sections.find(item => item.id === section)?.label}</span>
        <button type="button" aria-label="Close settings" title="Close (Esc)" disabled={busy} onClick={close}>
          <LuX aria-hidden />
        </button>
      </header>
      <Tabs.Root className="settings-body" orientation="vertical" value={section} onValueChange={select}>
        <Tabs.List aria-label="Settings categories">
          {sections.map(({id, label, icon: Icon}) => (
            <Tabs.Trigger key={id} value={id} title={label} aria-label={label} disabled={busy}>
              <Icon aria-hidden /><span>{label}</span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {sections.map(({id}) => (
          <Tabs.Content key={id} value={id} forceMount={id === 'plugins' || undefined}>
            {section === id && <div role="status">{busy ? 'Working…' : message}</div>}
            <fieldset disabled={busy}>{panels[id]}</fieldset>
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </dialog>
  );
}
