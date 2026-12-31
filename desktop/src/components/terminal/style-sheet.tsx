import {forwardRef} from 'react';

import type {StyleSheetProps} from '../../types/hyper';

const StyleSheet = forwardRef<HTMLStyleElement, StyleSheetProps>((props, ref) => {
  const {borderColor} = props;

  return (
    <style ref={ref}>{`
      ::-webkit-scrollbar {
        width: 5px;
      }
      ::-webkit-scrollbar-thumb {
        -webkit-border-radius: 10px;
        border-radius: 10px;
        background: var(--hys-scrollbar-thumb, ${borderColor});
      }
      ::-webkit-scrollbar-thumb:window-inactive {
        background: var(--hys-scrollbar-thumb, ${borderColor});
      }
    `}</style>
  );
});

StyleSheet.displayName = 'StyleSheet';

export default StyleSheet;
