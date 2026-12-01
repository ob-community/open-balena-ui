// Links into the device list with pre-filled filters (react-admin keeps list filters in the
// `filter` query parameter as JSON). The keys match DeviceStructuredFilter, so the filter shows up
// there as a removable chip.

export const FLEET_FILTER = 'belongs to-application@eq';

export const deviceListPath = (filter: Record<string, unknown>): string =>
  `/device?filter=${encodeURIComponent(JSON.stringify(filter))}`;

export const deviceListPathForFleet = (fleetId: number | string): string =>
  deviceListPath({ [FLEET_FILTER]: Number(fleetId) });
