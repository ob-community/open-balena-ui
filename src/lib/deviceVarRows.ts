// Rows of a device's variables view: the device's own variables plus the fleet variables it
// inherits (like balenaCloud's device variables page). A device variable overrides the fleet
// variable of the same name, so inherited rows are only fleet variables without a device value.

export interface DeviceVarRow {
  /** unique row id for the list (device and fleet records have independent ids) */
  id: string;
  name: string;
  value: string;
  /** 'device' = own value (editable), 'fleet' = inherited from the fleet (can be overridden) */
  source: 'device' | 'fleet';
  /** id of the underlying device or fleet variable record */
  recordId: number;
}

interface VarRecord {
  id: number | string;
  name: string;
  value?: string | null;
}

export const mergeDeviceAndFleetVars = (deviceVars: VarRecord[], fleetVars: VarRecord[]): DeviceVarRow[] => {
  const own = new Set(deviceVars.map((v) => v.name));
  const rows: DeviceVarRow[] = [
    ...deviceVars.map((v) => ({
      id: `device:${v.id}`,
      name: v.name,
      value: v.value ?? '',
      source: 'device' as const,
      recordId: Number(v.id),
    })),
    ...fleetVars
      .filter((v) => !own.has(v.name))
      .map((v) => ({
        id: `fleet:${v.id}`,
        name: v.name,
        value: v.value ?? '',
        source: 'fleet' as const,
        recordId: Number(v.id),
      })),
  ];
  return rows.sort((a, b) => a.name.localeCompare(b.name));
};
