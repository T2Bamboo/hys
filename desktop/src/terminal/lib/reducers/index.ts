import type {HyperActions, HyperState} from '../../typings/hyper';
import sessions from './sessions';
import termGroups from './term-groups';
import ui from './ui';

export default function transition(state: HyperState | undefined, action: HyperActions): HyperState {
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
