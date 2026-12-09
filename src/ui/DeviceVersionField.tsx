import * as React from 'react';
import { FunctionField, useGetManyAggregate, type FunctionFieldProps } from 'react-admin';
import { Box, Tooltip } from '@mui/material';
import DeviceUpdateStatusIcon from './DeviceUpdateStatusIcon';
import { getDeviceOsUpdateProgress } from '../lib/deviceUpdateProgress';
import { compareVersions, normalizeVersion, relationId } from '../lib/deviceBulkUpdate';
import { isDeviceOnline } from '../lib/deviceStatus';

// Device list: reported OS / Supervisor version and, while a target is set and not reached yet,
// "current → target" with the updating / outdated icon (same icons as the release column).

type Kind = 'os' | 'supervisor';

const fields: Record<Kind, { reported: string; target: string; label: string }> = {
  os: { reported: 'os version', target: 'should be operated by-release', label: 'Host OS' },
  supervisor: { reported: 'supervisor version', target: 'should be managed by-release', label: 'Supervisor' },
};

const VersionCell: React.FC<{ record: Record<string, any>; kind: Kind }> = ({ record, kind }) => {
  const { reported, target, label } = fields[kind];
  const targetId = relationId(record[target]);
  const { data } = useGetManyAggregate('release', { ids: targetId ? [targetId] : [] }, { enabled: Boolean(targetId) });
  const current = normalizeVersion(record[reported]);
  const targetVersion = normalizeVersion(data?.[0]?.['raw version']);
  const pending = Boolean(targetVersion) && (!current || compareVersions(current, targetVersion) < 0);
  const progress = kind === 'os' ? getDeviceOsUpdateProgress(record) : undefined;
  const variant = kind === 'os' && record['os variant'] ? `-${record['os variant']}` : '';

  if (!pending) return <>{current ? `${current}${variant}` : ''}</>;

  const updating = progress?.status === 'active';
  const status = updating ? 'updating' : 'outdated';
  const detail = updating
    ? `${label} update running: ${progress?.stage ?? ''}${progress?.progress !== undefined ? ` (${progress.progress}%)` : ''}`
    : progress?.status === 'failed'
      ? `${label} update failed: ${progress.stage}`
      : isDeviceOnline(record)
        ? `${label} ${targetVersion} pending`
        : `${label} ${targetVersion} pending (device offline)`;
  return (
    <Tooltip title={detail}>
      <Box component='span' sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, whiteSpace: 'nowrap' }}>
        <DeviceUpdateStatusIcon status={status} fontSize='small' color={updating ? 'info' : 'warning'} />
        {current || '?'} → {targetVersion}
        {updating && progress?.progress !== undefined ? ` (${progress.progress}%)` : ''}
      </Box>
    </Tooltip>
  );
};

export const DeviceVersionField: React.FC<Omit<FunctionFieldProps<any>, 'render'> & { kind: Kind }> = ({
  kind,
  ...props
}) => <FunctionField {...props} render={(record) => <VersionCell record={record} kind={kind} />} />;

export default DeviceVersionField;
