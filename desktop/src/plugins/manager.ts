import {create} from 'zustand';
import {invoke} from '@tauri-apps/api/core';

export type Installed = {
  id: string;
  displayName: string | null;
  repo: string;
  name?: string;
  ref: string | null;
  kind: 'theme' | 'script';
  enabled: boolean;
  active: boolean;
  version: string | null;
  commit: string | null;
  error: string | null;
};
export type Preview = {
  id: string;
  repo: string;
  name?: string;
  commit: string;
  manifest: {kind: Installed['kind']; name: string; version: string};
  palette?: Record<string, string>;
};
export type LegacyItem = {name: string; enabled: boolean; suspended: boolean};

export type SettingsSection = 'general' | 'appearance' | 'profiles' | 'plugins' | 'shortcuts';

type Manager = {
  legacy: LegacyItem[];
  section: SettingsSection | null;
  installed: Installed[];
  migrationAvailable: boolean;
  compatibility: boolean;
};
export const useExtensions = create<Manager>(() => ({
  section: null, installed: [], legacy: [], migrationAvailable: false, compatibility: false
}));
export const showSettings = () => useExtensions.setState({section: 'general'});
export const showExtensions = () => useExtensions.setState({section: 'plugins'});
export type Catalog = {
  commit: string;
  catalog: {
    name: string;
    items: Array<{id: string; name: string; kind: Installed['kind']; version: string; description?: string}>;
  };
};

export const listCatalog = (repo: string, ref: string) =>
  invoke<Catalog>('extension_action', {args: ['plugin', 'list', repo, ...(ref ? ['--ref', ref] : [])]});

export const preview = (repo: string, ref: string, name = '') =>
  invoke<Preview>('extension_action', {
    args: ['preview', repo, ...(name ? ['--name', name] : []), ...(ref ? ['--ref', ref] : [])]
  });
