import {createSelector} from 'reselect';

import type {HysState} from '../types/hys';

const getTermGroups = ({termGroups}: Pick<HysState, 'termGroups'>) => termGroups.termGroups;
export const getRootGroups = createSelector(getTermGroups, (termGroups) =>
  Object.keys(termGroups)
    .map((uid) => termGroups[uid])
    .filter(({parentUid}) => !parentUid)
);
