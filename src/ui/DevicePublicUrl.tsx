import * as React from 'react';
import { useCreate, useGetList, useNotify, useUpdate } from 'react-admin';
import { Box, IconButton, Switch, Tooltip } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import environment from '../lib/reactAppEnv';
import { DEFAULT_PUBLIC_URL_TAG, devicePublicUrl, publicUrlState } from '../lib/devicePublicUrl';
import type { ResourceRecord } from '../types/resource';

// Device summary "Public Device URL": a switch that sets the device's public-url tag (like
// balenaCloud's public device URL toggle) and a link to the URL while it is enabled. Hidden when
// the deployment has no public device URLs (REACT_APP_DEVICE_PUBLIC_URL unset).

const relationId = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return relationId(value[0]);
  if (value && typeof value === 'object') return relationId((value as ResourceRecord).id ?? (value as any).__id);
  return undefined;
};

export const DevicePublicUrl: React.FC<{ device: ResourceRecord; label: React.ReactNode }> = ({ device, label }) => {
  const base = environment.REACT_APP_DEVICE_PUBLIC_URL;
  const tagKey = environment.REACT_APP_DEVICE_PUBLIC_URL_TAG || DEFAULT_PUBLIC_URL_TAG;
  const deviceId = relationId(device.id);
  const fleetId = relationId(device['belongs to-application']);
  const notify = useNotify();
  const [create, { isPending: creating }] = useCreate();
  const [update, { isPending: updating }] = useUpdate();

  const page = { pagination: { page: 1, perPage: 1 }, sort: { field: 'id', order: 'ASC' as const } };
  const deviceTags = useGetList(
    'device tag',
    { ...page, filter: { 'device': deviceId, 'tag key': tagKey } },
    { enabled: Boolean(base) && deviceId != null },
  );
  const fleetTags = useGetList(
    'application tag',
    { ...page, filter: { 'application': fleetId, 'tag key': tagKey } },
    { enabled: Boolean(base) && fleetId != null },
  );

  if (!base || deviceId == null) return null;

  const deviceTag = deviceTags.data?.[0];
  const state = publicUrlState(
    deviceTag?.value as string | undefined,
    fleetTags.data?.[0]?.value as string | undefined,
  );
  const url = devicePublicUrl(base, device.uuid as string | undefined);
  const busy = creating || updating || deviceTags.isPending || fleetTags.isPending;

  const toggle = (enabled: boolean) => {
    const value = enabled ? 'true' : 'false';
    const options = {
      onSuccess: () => {
        void deviceTags.refetch();
        notify(`Public device URL ${enabled ? 'enabled' : 'disabled'}`, { type: 'info' });
      },
      onError: (error: unknown) =>
        notify(`Could not change the public device URL: ${error instanceof Error ? error.message : error}`, {
          type: 'error',
        }),
    };
    if (deviceTag) {
      update('device tag', { id: deviceTag.id, data: { value }, previousData: deviceTag }, options);
    } else {
      create('device tag', { data: { 'device': deviceId, 'tag key': tagKey, value } }, options);
    }
  };

  const hint =
    state.source === 'fleet'
      ? `Inherited from the fleet tag ${tagKey}; switching sets a device tag`
      : `Sets the device tag ${tagKey}`;

  return (
    <Box sx={{ mb: 2 }}>
      {label}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Tooltip title={hint}>
          <Switch
            size='small'
            checked={state.enabled}
            disabled={busy}
            onChange={(event) => toggle(event.target.checked)}
            inputProps={{ 'aria-label': 'Public device URL' }}
          />
        </Tooltip>
        {state.enabled && url ? (
          <Tooltip title={url}>
            <IconButton
              size='small'
              color='primary'
              component='a'
              href={url}
              target='_blank'
              rel='noopener noreferrer'
              aria-label='Open public device URL'
            >
              <OpenInNewIcon fontSize='small' />
            </IconButton>
          </Tooltip>
        ) : null}
      </Box>
    </Box>
  );
};

export default DevicePublicUrl;
