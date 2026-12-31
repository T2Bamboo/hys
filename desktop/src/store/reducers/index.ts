import type {HysActions, HysState} from '../../types/hys';
import sessions from './sessions';
import termGroups from './term-groups';
import ui from './ui';

export default function transition(state: HysState | undefined, action: HysActions): HysState {
  const next = {
    ui: ui(state?.ui, action),
    sessions: sessions(state?.sessions, action),
    termGroups: termGroups(state?.termGroups, action)
  };
  if (state && state.ui === next.ui && state.sessions === next.sessions && state.termGroups === next.termGroups) {
    return state;
  }
  return next;
}
