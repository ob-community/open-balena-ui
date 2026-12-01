// Public device URLs (https://devices.<domain>/<uuid>/), served by the deployment's device proxy.
// The switch is a tag (default key "public-url"): the device tag wins over the fleet tag, so a
// device can be switched on or off independently of its fleet.

export const DEFAULT_PUBLIC_URL_TAG = 'public-url';

export const isTruthyTagValue = (value: unknown): boolean => /^(1|true|yes|on)$/i.test(String(value ?? '').trim());

export interface PublicUrlState {
  enabled: boolean;
  /** where the effective value comes from */
  source: 'device' | 'fleet' | 'default';
}

export const publicUrlState = (deviceTagValue?: string | null, fleetTagValue?: string | null): PublicUrlState => {
  if (deviceTagValue != null) return { enabled: isTruthyTagValue(deviceTagValue), source: 'device' };
  if (fleetTagValue != null) return { enabled: isTruthyTagValue(fleetTagValue), source: 'fleet' };
  return { enabled: false, source: 'default' };
};

/** https://devices.example.com + uuid -> https://devices.example.com/<uuid>/ */
export const devicePublicUrl = (base: string | undefined, uuid: string | undefined): string | undefined => {
  if (!base || !uuid) return undefined;
  return `${base.replace(/\/+$/, '')}/${uuid}/`;
};
