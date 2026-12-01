import * as React from 'react';
import { IconButton, Tooltip } from '@mui/material';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import CloseFullscreenIcon from '@mui/icons-material/CloseFullscreen';

// Maximize a panel of the device summary (logs, terminal) to the whole content area below the
// device tab bar, like balenaCloud. The layout keeps the panels mounted and only hides the others,
// so terminal sessions and the log buffer survive maximizing and restoring.

export type MaximizablePanel = 'logs' | 'terminal';

interface DeviceViewMaximizeValue {
  maximized: MaximizablePanel | null;
  toggle: (panel: MaximizablePanel) => void;
}

const DeviceViewMaximizeContext = React.createContext<DeviceViewMaximizeValue | null>(null);

export const DeviceViewMaximizeProvider = DeviceViewMaximizeContext.Provider;

/** null outside the device layout (panels then keep their own behaviour) */
export const useDeviceViewMaximize = () => React.useContext(DeviceViewMaximizeContext);

export const MaximizeButton: React.FC<{ panel: MaximizablePanel; name: string }> = ({ panel, name }) => {
  const context = useDeviceViewMaximize();
  if (!context) return null;
  const active = context.maximized === panel;
  const label = active ? `Restore ${name}` : `Maximize ${name}`;
  return (
    <Tooltip title={label}>
      <IconButton size='small' aria-label={label} onClick={() => context.toggle(panel)}>
        {active ? <CloseFullscreenIcon fontSize='small' /> : <OpenInFullIcon fontSize='small' />}
      </IconButton>
    </Tooltip>
  );
};

/** state + Escape to restore + the height that fills the window below `anchor` */
export const useDeviceViewMaximizeState = (anchor: React.RefObject<HTMLElement | null>) => {
  const [maximized, setMaximized] = React.useState<MaximizablePanel | null>(null);
  const [height, setHeight] = React.useState<number>();
  const toggle = React.useCallback(
    (panel: MaximizablePanel) => setMaximized((current) => (current === panel ? null : panel)),
    [],
  );

  React.useLayoutEffect(() => {
    if (!maximized) return;
    window.scrollTo(0, 0);
    const measure = () => {
      const top = anchor.current?.getBoundingClientRect().top ?? 0;
      // 7.5px card margin above and below
      setHeight(Math.max(300, window.innerHeight - top - 15));
    };
    measure();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMaximized(null);
    };
    window.addEventListener('resize', measure);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('keydown', escape);
    };
  }, [maximized, anchor]);

  const value = React.useMemo(() => ({ maximized, toggle }), [maximized, toggle]);
  return { value, maximized, height };
};
