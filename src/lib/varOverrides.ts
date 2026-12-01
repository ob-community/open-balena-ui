// Device-level overrides of fleet variables and tags, like balenaCloud's "Overrides of <NAME>" view.
//
// A fleet environment variable can be overridden per device (device environment variable) and
// per device + service (device service environment variable); a fleet configuration variable per
// device (device config variable); a fleet tag by a device tag with the same key. These helpers
// count and load such overrides for one fleet.

export type FleetVarKind = 'env' | 'config' | 'tag';

/** Fleet-level resource and its name field for each kind. */
export const fleetResource = (kind: FleetVarKind): { resource: string; nameField: string } =>
  kind === 'tag'
    ? { resource: 'application tag', nameField: 'tag key' }
    : kind === 'config'
      ? { resource: 'application config variable', nameField: 'name' }
      : { resource: 'application environment variable', nameField: 'name' };

export interface VarOverride {
  /** `${resource}:${id}` - unique across the merged resources */
  key: string;
  resource: string;
  id: number;
  deviceId: number;
  deviceName: string;
  deviceUuid: string;
  /** null = all services (device-wide override) */
  serviceName: string | null;
  name: string;
  value: string;
}

interface Source {
  resource: string;
  /** field holding the variable name / tag key */
  nameField: string;
  /** filter for overrides of `name` (or of every name) in fleet `fleetId` */
  filter: (fleetId: number, name?: string) => Record<string, unknown>;
  perService: boolean;
}

const deviceInFleet = (fleetId: number) => ({ 'device@any': { 'belongs to-application': fleetId } });

const perDevice = (resource: string, nameField = 'name'): Source => ({
  resource,
  nameField,
  filter: (fleetId, name) => ({ ...(name ? { [nameField]: name } : {}), ...deviceInFleet(fleetId) }),
  perService: false,
});

export const overrideSources = (kind: FleetVarKind): Source[] =>
  kind === 'tag'
    ? [perDevice('device tag', 'tag key')]
    : kind === 'config'
      ? [perDevice('device config variable')]
      : [
          perDevice('device environment variable'),
          {
            resource: 'device service environment variable',
            nameField: 'name',
            filter: (fleetId, name) => ({
              ...(name ? { name } : {}),
              'service install@any': { 'device/belongs to-application': fleetId },
            }),
            perService: true,
          },
        ];

/** Minimal data provider surface used here (react-admin's DataProvider fits). */
export interface OverridesDataProvider {
  getList: (
    resource: string,
    params: {
      pagination: { page: number; perPage: number };
      sort: { field: string; order: 'ASC' | 'DESC' };
      filter: Record<string, unknown>;
    },
  ) => Promise<{ data: any[]; total?: number }>;
  getMany: (resource: string, params: { ids: any[] }) => Promise<{ data: any[] }>;
}

const PAGE = 1000;
const ID_CHUNK = 200; // keep getMany URLs short (thousands of devices per fleet)

const chunks = <T>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

const refId = (value: unknown): number | undefined => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return refId(value[0]);
  if (value && typeof value === 'object' && 'id' in (value as any)) return refId((value as any).id);
  if (value && typeof value === 'object' && '__id' in (value as any)) return refId((value as any).__id);
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== '' ? n : undefined;
};

const getAll = async (dp: OverridesDataProvider, resource: string, filter: Record<string, unknown>) => {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const { data } = await dp.getList(resource, {
      pagination: { page, perPage: PAGE },
      sort: { field: 'id', order: 'ASC' },
      filter,
    });
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
};

const getManyById = async (dp: OverridesDataProvider, resource: string, ids: number[]) => {
  const byId = new Map<number, any>();
  for (const part of chunks([...new Set(ids)], ID_CHUNK)) {
    const { data } = await dp.getMany(resource, { ids: part });
    for (const row of data) byId.set(Number(row.id), row);
  }
  return byId;
};

/** Number of device overrides of fleet variable `name` in fleet `fleetId`. */
export const countOverrides = async (
  dp: OverridesDataProvider,
  kind: FleetVarKind,
  fleetId: number,
  name: string,
): Promise<number> => {
  const totals = await Promise.all(
    overrideSources(kind).map(async (source) => {
      const { total } = await dp.getList(source.resource, {
        pagination: { page: 1, perPage: 1 },
        sort: { field: 'id', order: 'ASC' },
        filter: source.filter(fleetId, name),
      });
      return total ?? 0;
    }),
  );
  return totals.reduce((sum, n) => sum + n, 0);
};

/** All device overrides of `name` (or of every variable) in fleet `fleetId`, with device and service names. */
export const loadOverrides = async (
  dp: OverridesDataProvider,
  kind: FleetVarKind,
  fleetId: number,
  name?: string,
): Promise<VarOverride[]> => {
  const result: VarOverride[] = [];
  for (const source of overrideSources(kind)) {
    const rows = await getAll(dp, source.resource, source.filter(fleetId, name));
    if (!rows.length) continue;

    let deviceOf: (row: any) => number | undefined = (row) => refId(row.device);
    let serviceOf: (row: any) => string | null = () => null;
    if (source.perService) {
      const installs = await getManyById(
        dp,
        'service install',
        rows.map((row) => refId(row['service install'])).filter((id): id is number => id != null),
      );
      const services = await getManyById(
        dp,
        'service',
        [...installs.values()].map((si) => refId(si['installs-service'])).filter((id): id is number => id != null),
      );
      deviceOf = (row) => refId(installs.get(refId(row['service install']) ?? -1)?.device);
      serviceOf = (row) => {
        const si = installs.get(refId(row['service install']) ?? -1);
        return services.get(refId(si?.['installs-service']) ?? -1)?.['service name'] ?? null;
      };
    }

    const devices = await getManyById(
      dp,
      'device',
      rows.map(deviceOf).filter((id): id is number => id != null),
    );
    for (const row of rows) {
      const deviceId = deviceOf(row);
      const device = deviceId != null ? devices.get(deviceId) : undefined;
      result.push({
        key: `${source.resource}:${row.id}`,
        resource: source.resource,
        id: Number(row.id),
        deviceId: deviceId ?? -1,
        deviceName: device?.['device name'] ?? '',
        deviceUuid: device?.uuid ?? '',
        serviceName: serviceOf(row),
        name: row[source.nameField],
        value: row.value ?? '',
      });
    }
  }
  return result.sort(
    (a, b) =>
      a.deviceName.localeCompare(b.deviceName) ||
      a.name.localeCompare(b.name) ||
      (a.serviceName ?? '').localeCompare(b.serviceName ?? ''),
  );
};

/**
 * Variables that exist only as device overrides in the fleet (no fleet variable of that name):
 * balenaCloud lists them with the value "UNSET". Returns name -> number of overrides.
 */
export const deviceOnlyVariables = (overrides: VarOverride[], fleetVarNames: Iterable<string>): Map<string, number> => {
  const fleetNames = new Set(fleetVarNames);
  const counts = new Map<string, number>();
  for (const o of overrides) {
    if (!fleetNames.has(o.name)) counts.set(o.name, (counts.get(o.name) ?? 0) + 1);
  }
  return new Map([...counts.entries()].sort(([a], [b]) => a.localeCompare(b)));
};
