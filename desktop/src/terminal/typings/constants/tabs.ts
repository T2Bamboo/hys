export const CLOSE_TAB = 'CLOSE_TAB';
export const CHANGE_TAB = 'CHANGE_TAB';
export const MOVE_TAB = 'MOVE_TAB';

export interface CloseTabAction {
  type: typeof CLOSE_TAB;
  uid: string;
}
export interface ChangeTabAction {
  type: typeof CHANGE_TAB;
  uid: string;
}

export interface MoveTabAction {
  type: typeof MOVE_TAB;
  direction: -1 | 1;
}

export type TabActions = CloseTabAction | ChangeTabAction | MoveTabAction;
