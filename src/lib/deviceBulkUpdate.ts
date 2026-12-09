import semver from 'semver';

// Bulk device actions (device list toolbar): which selected devices a target applies to.

type DeviceRecord = Record<string, unknown>;

export const relationId = (value: unknown): number | undefined => {
  const candidate = value && typeof value === 'object' && '__id' in value ? (value as { __id: unknown }).__id : value;
  const id = Number(candidate);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

/** The value all devices share (e.g. their fleet), or undefined if they differ or none is set. */
export const commonRelation = (devices: DeviceRecord[], field: string): number | undefined => {
  const ids = new Set(devices.map((device) => relationId(device[field])));
  if (ids.size !== 1) return undefined;
  const [id] = ids;
  return id;
};

/** "balenaOS 7.4.0" / "v18.2.2" -> "7.4.0" / "18.2.2" */
export const normalizeVersion = (value: unknown): string =>
  typeof value === 'string'
    ? value
        .trim()
        .replace(/^balenaOS\s+/i, '')
        .replace(/^v(?=\d)/i, '')
    : '';

const parse = (value: string): semver.SemVer | undefined => {
  const normalized = normalizeVersion(value);
  return semver.parse(normalized) ?? semver.coerce(normalized) ?? undefined;
};

const revision = (version: semver.SemVer): number => {
  const match = version.build.map((part) => /^rev(\d+)$/.exec(part)?.[1]).find((part) => part != null);
  return match == null ? 0 : Number(match);
};

/** Compares balena versions including the "+revN" build revision. Unparseable versions sort first. */
export const compareVersions = (left: string, right: string): number => {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  return semver.compare(a, b) || revision(a) - revision(b);
};

export const lowestVersion = (values: unknown[]): string | undefined =>
  values
    .map(normalizeVersion)
    .filter((value) => parse(value))
    .sort(compareVersions)[0];

export interface BulkPlan {
  apply: Array<string | number>;
  skip: Array<{ id: string | number; name: string; reason: string }>;
}

const deviceName = (device: DeviceRecord): string => String(device['device name'] ?? device.uuid ?? device.id);

/**
 * OS / Supervisor targets only move devices forward: devices already on the target version or a
 * newer one are skipped (balenaOS and the Supervisor do not support downgrades).
 */
export const planVersionTarget = (devices: DeviceRecord[], reportedField: string, target: string): BulkPlan =>
  devices.reduce<BulkPlan>(
    (plan, device) => {
      const current = normalizeVersion(device[reportedField]);
      if (current && parse(current) && compareVersions(current, target) >= 0) {
        plan.skip.push({
          id: device.id as string | number,
          name: deviceName(device),
          reason: compareVersions(current, target) === 0 ? `already runs ${current}` : `runs newer ${current}`,
        });
      } else {
        plan.apply.push(device.id as string | number);
      }
      return plan;
    },
    { apply: [], skip: [] },
  );

export const allDevices = (devices: DeviceRecord[]): BulkPlan => ({
  apply: devices.map((device) => device.id as string | number),
  skip: [],
});
