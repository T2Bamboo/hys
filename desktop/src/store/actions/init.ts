import {INIT} from '../constants';
import type {HysDispatch} from '../../types/hys';
import rpc from '../../runtime/rpc';

export default function init() {
  return (dispatch: HysDispatch) => {
    dispatch({
      type: INIT,
      effect: () => {
        rpc.emit('init', null);
      }
    });
  };
}
