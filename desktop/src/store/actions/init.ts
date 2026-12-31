import {INIT} from '../constants';
import type {HyperDispatch} from '../../types/hyper';
import rpc from '../../runtime/rpc';

export default function init() {
  return (dispatch: HyperDispatch) => {
    dispatch({
      type: INIT,
      effect: () => {
        rpc.emit('init', null);
      }
    });
  };
}
