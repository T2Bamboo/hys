import {useState} from 'react';
import {Switch} from '../ui/switch';
import {invoke} from '@tauri-apps/api/core';
import {changeExtensions, install, reload} from '../../config/config';
import {listCatalog, preview, useExtensions, type Catalog, type Preview} from '../../plugins/manager';
import type {SettingsTask} from './settings-dialog';

function PluginSwitch({label, checked, disabled, toggle}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  toggle: (action: 'enable' | 'disable') => void;
}) {
  return (
    <Switch
      aria-label={label}
      title={checked ? 'Disable ' + label : 'Enable ' + label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={enabled => toggle(enabled ? 'enable' : 'disable')}
    />
  );
}

export function PluginSettings({busy, perform}: {busy: boolean; perform: SettingsTask}) {
  const {installed, legacy, compatibility} = useExtensions();
  const [repo, setRepo] = useState('');
  const [name, setName] = useState('');
  const [store, setStore] = useState<Catalog>();
  const [ref, setRef] = useState('');
  const [candidate, setCandidate] = useState<Preview & {update?: boolean}>();

  function change(...args: string[]) {
    void perform(async () => {
      const warnings = await changeExtensions(args);
      setCandidate(undefined);
      return warnings.join(' · ') || 'Saved';
    });
  }

  function review(id: string, reference: string, update = false, pluginName = '') {
    setCandidate(undefined);
    void perform(async () => {
      const result = await preview(id, reference, pluginName);
      setCandidate({...result, update});
    });
  }

  function browse(source: string, reference: string) {
    void perform(async () => {
      setCandidate(undefined);
      setStore(undefined);
      setName('');
      setStore(await listCatalog(source, reference));
    });
  }

  return (
    <div className="plugin-settings">
      {installed.length === 0 && legacy.length === 0 && <section className="ext-row">
        <div>
          <strong>No plugins installed</strong>
        </div>
        <button className="primary" onClick={() => {
          setRepo('2noScript/hys-plugins');
          setRef('');
          browse('2noScript/hys-plugins', '');
        }}>Browse Hys plugins</button>
      </section>}
      {(['script', 'theme'] as const).map(kind => {
        const items = installed.filter(item => item.kind === kind);
        if (!items.length) return null;
        return (
          <section key={kind}>
            <h2>{kind === 'theme' ? 'Themes' : 'Scripts'}</h2>
            {items.map(item => {
              const label = item.displayName || item.name || item.repo;
              const checked = item.enabled;
              return (
                <div className="ext-row ext-installed" key={item.id}>
                  <div title={item.commit ?? 'Local'}>
                    <strong>{label}</strong>
                    <span className="ext-meta"> · {item.version ?? 'missing'}</span>
                    <p className="ext-meta">{item.id}</p>
                    {item.error && <p>{item.error}</p>}
                  </div>
                  <div className="ext-controls">
                    <button onClick={() => review(item.id, item.ref ?? '', true)}>Update</button>
                    <button onClick={() => change(kind, 'remove', item.id)}>Remove</button>
                    <PluginSwitch
                      label={label}
                      checked={checked}
                      disabled={busy || (!checked && Boolean(item.error))}
                      toggle={action => change(kind, action, item.id)}
                    />
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
      {legacy.length > 0 && <section>
        <h2>Legacy plugins</h2>
        {legacy.map(item => (
          <div className="ext-row ext-installed" key={item.name}>
            <div>
              <strong>{item.name}</strong>
              {item.enabled && item.suspended && <p className="ext-meta">Paused while a Hys theme is active</p>}
            </div>
            <PluginSwitch label={item.name} checked={item.enabled} disabled={busy}
              toggle={action => change('legacy', action, item.name)} />
          </div>
        ))}
      </section>}
      <h2>Install from GitHub or a local folder</h2>
      <form onSubmit={event => {
        event.preventDefault();
        review(repo.trim(), ref.trim(), false, name.trim());
      }}>
        <div className="ext-row">
          <input required aria-label="Repository or local plugin" placeholder="owner/repo or local:name" value={repo}
            onChange={event => { setRepo(event.target.value); setStore(undefined); setCandidate(undefined); }} />
          <input aria-label="GitHub ref" placeholder="Ref (optional)" value={ref}
            onChange={event => { setRef(event.target.value); setStore(undefined); setCandidate(undefined); }} />
          <button type="button" disabled={!repo.trim() || repo.startsWith('local:')}
            onClick={() => browse(repo.trim(), ref.trim())}>Browse repo</button>
        </div>
        <div className="ext-row">
          <input aria-label="Plugin ID" placeholder="Plugin ID (optional)" value={name}
            onChange={event => { setName(event.target.value); setCandidate(undefined); }} />
          <button>Preview</button>
        </div>
      </form>
      {store && !candidate && <section>
        <h2>{store.catalog.name}</h2>
        {store.catalog.items.map(item => (
          <div className="ext-row" key={item.id}>
            <div>
              <strong>{item.name}</strong> · {item.kind} {item.version}
              <p>{item.id}</p>
              {item.description && <p>{item.description}</p>}
            </div>
            <button onClick={() => {
              setName(item.id);
              review(repo.trim(), store.commit, false, item.id);
            }}>Preview</button>
          </div>
        ))}
      </section>}
      {candidate && <section>
        <strong>{candidate.manifest.name} · {candidate.manifest.kind} {candidate.manifest.version}</strong>
        <p>{candidate.id} · {candidate.commit}</p>
        {candidate.palette ? (
          <pre style={{backgroundColor: candidate.palette.backgroundColor, color: candidate.palette.foregroundColor}}>
            $ echo Hys <span style={{color: candidate.palette.cursorColor}}>▌</span>
          </pre>
        ) : <p>Only install trusted JavaScript. Plugins can access shell input and output.</p>}
        <button className="primary" onClick={() => change(candidate.manifest.kind, candidate.update ? 'update' : 'add', candidate.id,
          ...(!candidate.update && ref.trim() ? ['--ref', ref.trim()] : []), '--expect', candidate.commit)}>
          {candidate.update ? 'Confirm update' : 'Install'}
        </button>
        <button onClick={() => setCandidate(undefined)}>Cancel</button>
      </section>}
      <footer>
        <button onClick={() => change('sync')}>Sync</button>
        <button onClick={() => change('rollback')}>Undo last change</button>
        <button onClick={() => void perform(async () => { await reload(true); })}>Reload</button>
        <button onClick={() => void perform(() => invoke<void>('open_config', {folder: true}))}>Local folder</button>
        {compatibility && <button onClick={() => void perform(install)}>Sync legacy npm</button>}
      </footer>
    </div>
  );
}
