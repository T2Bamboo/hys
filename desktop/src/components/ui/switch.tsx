import type {ComponentProps} from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import {clsx as cn} from 'clsx';
import './switch.css';

// shadcn/ui Switch (New York) with the desktop app's CSS theme tokens.
function Switch({
  className,
  size = 'default',
  ...props
}: ComponentProps<typeof SwitchPrimitive.Root> & {size?: 'sm' | 'default'}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn('hys-switch', className)}
      {...props}
    >
      <SwitchPrimitive.Thumb data-slot="switch-thumb" />
    </SwitchPrimitive.Root>
  );
}

export {Switch};
