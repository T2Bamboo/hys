import {useRef, useState} from 'react';

import {VscChevronDown} from 'react-icons/vsc';
import {useClickAway} from 'react-use';

import {invoke} from '@tauri-apps/api/core';
import {useTerminal} from '../../store/configure-store';
import {importHyper} from '../../config/config';
import {modules} from '../../plugins/hooks';
import type {configOptions} from '../../types/config';

interface Props {
  defaultProfile: string;
  profiles: configOptions['profiles'];
  openNewTab: (name: string) => void;
  borderColor: string;
  tabsVisible: boolean;
}
const isMac = /Mac/.test(navigator.userAgent);

// Reveal the same window background under the menu, including native vibrancy.
// Mask only terminal content so text and pane dividers cannot show through.
function shareTerminalBackground(menu: HTMLUListElement | null) {
  const main = menu?.closest<HTMLElement>('.hyper_main');
  if (!menu || !main) return;

  const update = () => {
    const left = `calc(100% - ${menu.offsetWidth}px)`;
    const bottom = `${menu.offsetHeight}px`;
    main.style.setProperty('--hys-terminal-clip',
      `polygon(0 0, ${left} 0, ${left} ${bottom}, 100% ${bottom}, 100% 100%, 0 100%)`);
  };
  const observer = new ResizeObserver(update);
  observer.observe(menu);
  update();
  return () => {
    observer.disconnect();
    main.style.removeProperty('--hys-terminal-clip');
  };
}

const DropdownButton = ({defaultProfile, profiles, openNewTab, borderColor, tabsVisible}: Props) => {
  const foregroundColor = useTerminal(state => state.ui.foregroundColor);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const ref = useRef(null);

  const toggleDropdown = () => {
    setDropdownOpen(!dropdownOpen);
  };

  useClickAway(ref, () => {
    setDropdownOpen(false);
  });

  return (
    <div
      ref={ref}
      title="New tab, panes and plugins"
      style={{color: foregroundColor}}
      className={`new_tab ${tabsVisible ? 'tabs_visible' : 'tabs_hidden'}`}
      onClick={toggleDropdown}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => setDropdownOpen(false)}
    >
      <VscChevronDown style={{verticalAlign: 'middle'}} />

      {dropdownOpen && (
        <ul
          ref={shareTerminalBackground}
          className="profile_dropdown"
        >
          {profiles.map((profile) => (
            <li
              key={profile.name}
              onClick={() => {
                openNewTab(profile.name);
                setDropdownOpen(false);
              }}
              className={`profile_dropdown_item ${
                profile.name === defaultProfile && profiles.length > 1 ? 'profile_dropdown_item_default' : ''
              }`}
            >
              {profile.name}
            </li>
          ))}
          <li className="profile_dropdown_item" onClick={() => window.rpc.emit('command', 'pane:splitRight')}>Split right</li>
          <li className="profile_dropdown_item" onClick={() => window.rpc.emit('command', 'pane:splitDown')}>Split down</li>
          <li className="profile_dropdown_item" onClick={() => window.rpc.emit('command', 'window:preferences')}>Open hyper.json</li>
          <li className="profile_dropdown_item" onClick={() => void importHyper()}>Import Hyper settings &amp; plugins</li>
          <li className="profile_dropdown_item" onClick={() => void invoke('open_config', {folder: true})}>Local plugins</li>
          <li className="profile_dropdown_item" onClick={() => window.rpc.emit('command', 'plugins:update')}>Install / update plugins</li>
          <li className="profile_dropdown_item" onClick={() => window.rpc.emit('command', 'window:reload')}>Reload plugins</li>
          {modules.map(pkg => <li key={(pkg.local ? 'local:' : 'npm:') + pkg.name} className="profile_dropdown_item">{pkg.name} · {pkg.version}</li>)}
        </ul>
      )}

      <style>{`
        .profile_dropdown {
          --menu-divider: color-mix(in srgb, currentColor 15%, transparent);
          border-color: var(--menu-divider);
          border-width: 1px;
          border-style: solid;
          border-bottom-width: 0px;
          border-right-width: 0px;
          position: absolute;
          top: 33px;
          right: 0px;
          z-index: 1000;
          padding: 0px;
          margin: 0px;
          list-style-type: none;
          white-space: nowrap;
          min-width: 120px;
        }

        .profile_dropdown_item {
          padding: 0px 20px;
          height: 34px;
          line-height: 34px;
          cursor: pointer;
          font-size: 12px;
          border-bottom: 1px solid var(--menu-divider);
          text-align: start;
        }

        .profile_dropdown_item:hover {
          background-color: color-mix(in srgb, currentColor 12%, transparent);
        }

        .profile_dropdown_item_default {
          font-weight: bold;
        }

        .new_tab {
          background: transparent;
          border-left: 1px;
          border-bottom: 1px;
          border-left-style: solid;
          border-bottom-style: solid;
          border-left-width: 1px;
          border-bottom-width: 1px;
          cursor: pointer;
          font-size: 12px;
          height: 34px;
          line-height: 34px;
          padding: 0 16px;
          position: relative;
          text-align: center;
          -webkit-user-select: none;
          ${isMac ? '-webkit-app-region: drag;' : ''}
          top: '0px';
        }

        .tabs_visible {
          border-color: ${borderColor};
        }

        .tabs_hidden {
          border-color: transparent;
          position: absolute;
          right: 0px;
        }

        .tabs_hidden:hover {
          border-color: ${borderColor};
        }
      `}</style>
    </div>
  );
};

export default DropdownButton;
