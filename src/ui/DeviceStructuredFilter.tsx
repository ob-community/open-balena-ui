import { Box, Button } from '@mui/material';
import { ManageSearch } from '@mui/icons-material';
import * as React from 'react';
import { useListContext } from 'react-admin';
import DeviceFilterModal, { DeviceFilterState, devicePendingKinds, PendingKind } from './DeviceFilterModal';
import { DEVICE_PENDING_FILTER } from '../dataProvider/odataDataProvider';
import ActiveFilterChips from './ActiveFilterChips';
import { deviceOnlineStatusField, getDeviceOnlineFilterValue, parseDeviceOnlineFilterValue } from '../lib/deviceStatus';

const onlineStatusFilter = `${deviceOnlineStatusField}@eq`;
const tagFilter = 'device tag@any';
const overallStatusFilter = 'overall status@in';

const stringList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === 'string' && value ? value.split(',') : [])
    .map((item) => String(item).trim())
    .filter(Boolean);

// Custom filter button component
const DeviceFilterButton: React.FC<{
  onClick: () => void;
  hasActiveFilters: boolean;
}> = ({ onClick, hasActiveFilters }) => {
  return (
    <Button
      variant='outlined'
      size='small'
      startIcon={<ManageSearch />}
      onClick={onClick}
      color={hasActiveFilters ? 'primary' : 'inherit'}
      sx={{ ml: 1 }}
    >
      Filter
    </Button>
  );
};

const OnlineOnlyButton: React.FC = () => {
  const { filterValues, setFilters } = useListContext();
  const onlineValue = getDeviceOnlineFilterValue(true);
  const onlineOnly = parseDeviceOnlineFilterValue(filterValues?.[onlineStatusFilter]) === true;

  const toggleOnlineOnly = () => {
    const nextFilters = { ...filterValues };

    if (onlineOnly) {
      delete nextFilters[onlineStatusFilter];
    } else {
      nextFilters[onlineStatusFilter] = onlineValue;
    }

    setFilters(nextFilters);
  };

  return (
    <Button variant={onlineOnly ? 'contained' : 'outlined'} size='small' onClick={toggleOnlineOnly}>
      Online only
    </Button>
  );
};

// Helper to safely coerce potentially string IDs into numbers
const toOptionalNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
};

const getNonNullReleaseIds = (ids: Array<number | null>): number[] => ids.filter((id): id is number => id !== null);

// Helper to convert DeviceFilterState to react-admin filter object
export const convertToListFilters = (filters: DeviceFilterState): Record<string, unknown> => {
  const listFilters: Record<string, unknown> = {};

  if (filters.onlineStatus !== 'all') {
    listFilters[onlineStatusFilter] = getDeviceOnlineFilterValue(filters.onlineStatus === 'online');
  }

  if (filters.overallStatuses.length > 0) {
    listFilters[overallStatusFilter] = filters.overallStatuses;
  }

  if (filters.pending.length > 0) {
    listFilters[DEVICE_PENDING_FILTER] = filters.pending;
  }

  if (filters.deviceTypeId !== null) {
    listFilters['is of-device type@eq'] = filters.deviceTypeId;
  }

  if (filters.fleetId !== null) {
    listFilters['belongs to-application@eq'] = filters.fleetId;
  }

  const releaseIds = getNonNullReleaseIds(filters.releaseIds);
  if (releaseIds.length > 0) {
    listFilters['is running-release@in'] = releaseIds;
  }

  if (filters.osVersion !== '') {
    listFilters['os version@ilike'] = filters.osVersion;
  }

  if (filters.tagKey !== '') {
    listFilters[tagFilter] = {
      'tag key@eq': filters.tagKey,
      ...(filters.tagValue !== '' ? { 'value@ilike': filters.tagValue } : {}),
    };
  }

  return listFilters;
};

// Check if there are any active structured filters
export const hasActiveStructuredFilters = (filters: DeviceFilterState): boolean => {
  const releaseIds = getNonNullReleaseIds(filters.releaseIds);
  return (
    filters.onlineStatus !== 'all' ||
    filters.overallStatuses.length > 0 ||
    filters.pending.length > 0 ||
    filters.deviceTypeId !== null ||
    filters.fleetId !== null ||
    releaseIds.length > 0 ||
    filters.osVersion !== '' ||
    filters.tagKey !== ''
  );
};

// Helper to derive structured filters from react-admin's filterValues
export const deriveStructuredFilters = (filterValues: Record<string, unknown>): DeviceFilterState => {
  const online = parseDeviceOnlineFilterValue(filterValues[onlineStatusFilter]);
  const onlineStatus = online === undefined ? 'all' : online ? 'online' : 'offline';
  const deviceTypeId = toOptionalNumber(filterValues['is of-device type@eq']);
  const fleetId = toOptionalNumber(filterValues['belongs to-application@eq']);

  // Parse release IDs from the "(1,2,3)" format, a simple comma-separated string,
  // or an array of values. This keeps us resilient to backend/react-admin changes.
  let releaseIds: Array<number | null> = [];
  const releaseFilter = filterValues['is running-release@in'];

  if (typeof releaseFilter === 'string') {
    const trimmed = releaseFilter.trim();
    const inner = trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1) : trimmed;

    releaseIds = inner
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => !Number.isNaN(id));
  } else if (Array.isArray(releaseFilter)) {
    releaseIds = releaseFilter.map((id) => Number(id)).filter((id) => !Number.isNaN(id));
  }

  const osVersion = (filterValues['os version@ilike'] as string) || '';
  const tag = (filterValues[tagFilter] ?? {}) as Record<string, unknown>;

  return {
    onlineStatus: onlineStatus as DeviceFilterState['onlineStatus'],
    overallStatuses: stringList(filterValues[overallStatusFilter]),
    pending: stringList(filterValues[DEVICE_PENDING_FILTER]).filter((kind): kind is PendingKind =>
      devicePendingKinds.some((known) => known.value === kind),
    ),
    deviceTypeId,
    fleetId,
    releaseIds,
    osVersion,
    tagKey: (tag['tag key@eq'] as string) || '',
    tagValue: (tag['value@ilike'] as string) || '',
  };
};

// Custom filter component for structured filtering (like ActorFilter pattern)
interface DeviceStructuredFilterProps {
  alwaysOn?: boolean;
}

const STRUCTURED_FILTER_KEYS = [
  onlineStatusFilter,
  overallStatusFilter,
  DEVICE_PENDING_FILTER,
  'is of-device type@eq',
  'belongs to-application@eq',
  'is running-release@in',
  'os version@ilike',
  tagFilter,
] as const;

const DeviceStructuredFilter: React.FC<DeviceStructuredFilterProps> = ({
  // alwaysOn is used by react-admin's List component to determine filter visibility
  alwaysOn: _alwaysOn,
}) => {
  const { filterValues, setFilters } = useListContext();
  const [isFilterModalOpen, setIsFilterModalOpen] = React.useState(false);

  // Derive structured filters directly from react-admin's filterValues (single source of truth)
  const structuredFilters = React.useMemo(() => deriveStructuredFilters(filterValues), [filterValues]);

  const handleApplyFilters = React.useCallback(
    (newFilters: DeviceFilterState) => {
      const convertedFilters = convertToListFilters(newFilters);

      // Start from current filters, remove any existing structured keys,
      // then overlay the new structured filters. This preserves any
      // non-structured filters (e.g. text search, quick filters).
      const nextFilters: Record<string, unknown> = { ...filterValues };
      for (const key of STRUCTURED_FILTER_KEYS) {
        delete nextFilters[key];
      }

      Object.assign(nextFilters, convertedFilters);

      setFilters(nextFilters, undefined, false);
    },
    [filterValues, setFilters],
  );

  const handleRemoveFilter = React.useCallback(
    (filterKey: keyof DeviceFilterState) => {
      // Create updated filters based on current derived state
      const updatedFilters: DeviceFilterState = { ...structuredFilters };

      switch (filterKey) {
        case 'onlineStatus':
          updatedFilters.onlineStatus = 'all';
          break;
        case 'overallStatuses':
          updatedFilters.overallStatuses = [];
          break;
        case 'pending':
          updatedFilters.pending = [];
          break;
        case 'deviceTypeId':
          updatedFilters.deviceTypeId = null;
          break;
        case 'fleetId':
          updatedFilters.fleetId = null;
          break;
        case 'releaseIds':
          updatedFilters.releaseIds = [];
          break;
        case 'osVersion':
          updatedFilters.osVersion = '';
          break;
        case 'tagKey':
          updatedFilters.tagKey = '';
          updatedFilters.tagValue = '';
          break;
      }

      handleApplyFilters(updatedFilters);
    },
    [structuredFilters, handleApplyFilters],
  );

  const hasActiveFilters = hasActiveStructuredFilters(structuredFilters);

  return (
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
      <OnlineOnlyButton />
      <DeviceFilterButton onClick={() => setIsFilterModalOpen(true)} hasActiveFilters={hasActiveFilters} />
      {hasActiveFilters && <ActiveFilterChips filters={structuredFilters} onRemoveFilter={handleRemoveFilter} />}
      <DeviceFilterModal
        open={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        onApply={handleApplyFilters}
        currentFilters={structuredFilters}
      />
    </Box>
  );
};

export default DeviceStructuredFilter;
