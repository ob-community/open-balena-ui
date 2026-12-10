import { createWriteStream, promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import * as fatfs from 'fatfs';
import { FileDisk, type Disk } from 'file-disk';
import * as partitioninfo from 'partitioninfo';

// Preconfigured balenaOS images and config.json files for a fleet, like balenaCloud's "Add device"
// dialog. openBalena has no image maker: the unconfigured base image comes from balenaCloud's public
// download endpoint (cached on disk, decompressed), and the fleet's config.json (with a new
// provisioning key) comes from open-balena-api's /download-config. The config is written into the
// image's boot partition in memory only (file-disk records the writes), so every download streams
// the cached base image with the changed sectors overlaid and gzips it on the fly.

export class FleetImageValidationError extends Error {}

export interface FleetConfigOptions {
  applicationId: number;
  deviceType: string;
  version: string;
  network: 'ethernet' | 'wifi';
  wifiSsid?: string;
  wifiKey?: string;
  /** minutes */
  appUpdatePollInterval: number;
  developmentMode: boolean;
  /** ISO date; the provisioning key never expires when omitted */
  provisioningKeyExpiryDate?: string;
  sshKeys: string[];
}

const DEVICE_TYPE_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const VERSION_PATTERN = /^v?\d+\.\d+\.\d+(?:\+rev\d+)?(?:\.(?:dev|prod))?$/;
const SSH_KEY_PATTERN =
  /^(?:ssh-(?:ed25519|rsa|dss)|ecdsa-sha2-nistp(?:256|384|521)|sk-(?:ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com) [A-Za-z0-9+/=]+(?: [^\r\n]*)?$/;

const asTrimmedString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Validates the dialog's options; throws FleetImageValidationError with a user-facing message. */
export const parseFleetConfigOptions = (input: unknown): FleetConfigOptions => {
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const applicationId = Number(body.applicationId);
  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    throw new FleetImageValidationError('A valid fleet is required.');
  }
  const deviceType = asTrimmedString(body.deviceType);
  if (!DEVICE_TYPE_PATTERN.test(deviceType)) {
    throw new FleetImageValidationError('A valid device type is required.');
  }
  const version = asTrimmedString(body.version);
  if (!VERSION_PATTERN.test(version)) {
    throw new FleetImageValidationError('A valid balenaOS version is required.');
  }
  const network = body.network === 'wifi' ? 'wifi' : 'ethernet';
  const wifiSsid = asTrimmedString(body.wifiSsid);
  const wifiKey = typeof body.wifiKey === 'string' ? body.wifiKey : '';
  if (network === 'wifi') {
    if (!wifiSsid || wifiSsid.length > 32) {
      throw new FleetImageValidationError('A Wi-Fi SSID (up to 32 characters) is required.');
    }
    if (wifiKey && (wifiKey.length < 8 || wifiKey.length > 63)) {
      throw new FleetImageValidationError('The Wi-Fi passphrase must have 8 to 63 characters.');
    }
  }
  const appUpdatePollInterval = body.appUpdatePollInterval == null ? 10 : Number(body.appUpdatePollInterval);
  if (!Number.isInteger(appUpdatePollInterval) || appUpdatePollInterval < 1 || appUpdatePollInterval > 1440) {
    throw new FleetImageValidationError('The update poll interval must be 1 to 1440 minutes.');
  }
  let provisioningKeyExpiryDate: string | undefined;
  if (body.provisioningKeyExpiryDate != null && body.provisioningKeyExpiryDate !== '') {
    const expiry = new Date(String(body.provisioningKeyExpiryDate));
    if (Number.isNaN(expiry.getTime()) || expiry.getTime() <= Date.now()) {
      throw new FleetImageValidationError('The provisioning key expiry must be a future date.');
    }
    provisioningKeyExpiryDate = expiry.toISOString();
  }
  const rawKeys = Array.isArray(body.sshKeys)
    ? body.sshKeys.map(asTrimmedString)
    : asTrimmedString(body.sshKeys)
        .split(/\r?\n/)
        .map((line) => line.trim());
  const sshKeys = rawKeys.filter(Boolean);
  if (sshKeys.length > 20 || sshKeys.some((key) => key.length > 8192 || !SSH_KEY_PATTERN.test(key))) {
    throw new FleetImageValidationError('SSH keys must be OpenSSH public keys, one per line.');
  }
  return {
    applicationId,
    deviceType,
    version,
    network,
    ...(network === 'wifi' ? { wifiSsid, ...(wifiKey ? { wifiKey } : {}) } : {}),
    appUpdatePollInterval,
    developmentMode: body.developmentMode === true || body.developmentMode === 'true',
    ...(provisioningKeyExpiryDate ? { provisioningKeyExpiryDate } : {}),
    sshKeys,
  };
};

/** Body for open-balena-api's POST /download-config. */
export const downloadConfigRequest = (options: FleetConfigOptions): Record<string, unknown> => ({
  appId: options.applicationId,
  deviceType: options.deviceType,
  version: options.version.replace(/^v/, ''),
  network: options.network,
  ...(options.network === 'wifi'
    ? { wifiSsid: options.wifiSsid, ...(options.wifiKey ? { wifiKey: options.wifiKey } : {}) }
    : {}),
  appUpdatePollInterval: options.appUpdatePollInterval,
  developmentMode: options.developmentMode,
  provisioningKeyName: 'open-balena-ui device image',
  provisioningKeyDescription: `Generated by the dashboard for balenaOS ${options.version} (${options.deviceType})`,
  ...(options.provisioningKeyExpiryDate ? { provisioningKeyExpiryDate: options.provisioningKeyExpiryDate } : {}),
});

/**
 * Additions the api does not make: openBalena serves device logs on the api host (the api only
 * writes logsEndpoint when LOGS_HOST is set), and optional SSH keys for host OS access in the LAN.
 */
export const completeFleetConfig = (
  config: Record<string, unknown>,
  options: Pick<FleetConfigOptions, 'sshKeys'>,
): Record<string, unknown> => {
  const completed: Record<string, unknown> = { ...config };
  if (completed.logsEndpoint == null && typeof completed.apiEndpoint === 'string') {
    completed.logsEndpoint = completed.apiEndpoint;
  }
  if (options.sshKeys.length > 0) {
    const existingOs =
      completed.os && typeof completed.os === 'object' ? (completed.os as Record<string, unknown>) : {};
    completed.os = { ...existingOs, sshKeys: options.sshKeys };
  }
  return completed;
};

export const requestFleetConfig = async (
  apiUrl: string,
  authorization: string,
  options: FleetConfigOptions,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown>> => {
  const response = await fetchImpl(`${apiUrl.replace(/\/+$/, '')}/download-config`, {
    method: 'POST',
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'Authorization': authorization },
    body: JSON.stringify(downloadConfigRequest(options)),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).trim().slice(0, 300);
    const error = new Error(
      `open-balena-api could not generate the device configuration (status ${response.status})${detail ? `: ${detail}` : '.'}`,
    );
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  const config = (await response.json()) as unknown;
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('open-balena-api returned an invalid device configuration.');
  }
  return completeFleetConfig(config as Record<string, unknown>, options);
};

export const imageFileName = (fleetSlug: string, options: Pick<FleetConfigOptions, 'deviceType' | 'version'>) =>
  `${(fleetSlug || 'fleet').replace(/[^A-Za-z0-9._-]+/g, '-')}-${options.deviceType}-${options.version.replace(/[^A-Za-z0-9._-]+/g, '-')}.img.gz`;

// ---------------------------------------------------------------------------------------------
// Boot partition

const SECTOR_SIZE = 512;
const NON_DATA_MBR_TYPES = new Set([0x00, 0x05, 0x0f, 0x85]);

const mountFat = (disk: Disk, offset: number, size: number): Promise<fatfs.FatFileSystem> =>
  new Promise((resolve, reject) => {
    const sectorPosition = (sector: number) => offset + sector * SECTOR_SIZE;
    const fat = fatfs.createFileSystem({
      sectorSize: SECTOR_SIZE,
      numSectors: Math.floor(size / SECTOR_SIZE),
      readSectors: (sector, dest, callback) => {
        disk.read(dest, 0, dest.length, sectorPosition(sector)).then(
          ({ bytesRead, buffer }) => callback(null, bytesRead, buffer),
          (error: Error) => callback(error),
        );
      },
      writeSectors: (sector, data, callback) => {
        disk.write(data, 0, data.length, sectorPosition(sector)).then(
          ({ bytesWritten, buffer }) => callback(null, bytesWritten, buffer),
          (error: Error) => callback(error),
        );
      },
    });
    fat.on('ready', () => resolve(fat));
    fat.on('error', reject);
  });

const fatCall = <T>(fn: (callback: (error: Error | null, result?: T) => void) => void): Promise<T> =>
  new Promise((resolve, reject) => fn((error, result) => (error ? reject(error) : resolve(result as T))));

/**
 * Writes config.json into the image's boot partition: the first FAT partition that already holds
 * a config.json (balenaOS images ship one). Keys of the shipped file are kept unless the fleet
 * config sets them. Returns the partition index.
 */
export const writeConfigJson = async (disk: Disk, config: Record<string, unknown>): Promise<number> => {
  const table = await partitioninfo.getPartitions(disk);
  for (const partition of table.partitions) {
    if (table.type === 'mbr' && NON_DATA_MBR_TYPES.has(Number(partition.type))) continue;
    let fat: fatfs.FatFileSystem;
    try {
      fat = await mountFat(disk, partition.offset, partition.size);
    } catch {
      continue;
    }
    const entries = await fatCall<string[]>((callback) => fat.readdir('/', callback)).catch(() => [] as string[]);
    if (!entries.some((entry) => entry.toLowerCase() === 'config.json')) continue;
    let shipped: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(
        (await fatCall<Buffer>((callback) => fat.readFile('/config.json', callback))).toString('utf8'),
      );
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) shipped = parsed;
    } catch {
      shipped = {};
    }
    const merged = { ...shipped, ...config };
    await fatCall((callback) => fat.writeFile('/config.json', Buffer.from(JSON.stringify(merged)), callback));
    return partition.index;
  }
  throw new Error('The image has no boot partition with a config.json.');
};

/** The base image with config.json written into it, as a gzip stream. Never modifies the file. */
export const configuredImageStream = async (imagePath: string, config: Record<string, unknown>): Promise<Readable> => {
  const handle = await fs.open(imagePath, 'r');
  try {
    // read-only + recordWrites: writes stay in memory and are overlaid by getStream()
    const disk = new FileDisk(handle, true, true);
    await writeConfigJson(disk, config);
    const source = await disk.getStream(0, null, 1024 * 1024);
    const gzip = createGzip({ level: 6 });
    const output = new PassThrough();
    pipeline(source, gzip, output)
      .catch((error) => output.destroy(error))
      .finally(() => void handle.close().catch(() => undefined));
    return output;
  } catch (error) {
    await handle.close().catch(() => undefined);
    throw error;
  }
};

// ---------------------------------------------------------------------------------------------
// Base image cache

export interface DownloadProgress {
  received: number;
  total?: number;
}

export interface BaseImageCacheOptions {
  directory: string;
  sourceUrl: string;
  maxImages: number;
  fetchImpl?: typeof fetch;
}

export class BaseImageCache {
  private readonly inflight = new Map<string, Promise<string>>();
  private readonly progress = new Map<string, DownloadProgress>();
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: BaseImageCacheOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  static key(deviceType: string, version: string): string {
    if (!DEVICE_TYPE_PATTERN.test(deviceType) || !VERSION_PATTERN.test(version)) {
      throw new FleetImageValidationError('Invalid device type or balenaOS version.');
    }
    return `${deviceType}__${version.replace(/^v/, '').replace(/\+/g, '_')}`;
  }

  imagePath(deviceType: string, version: string): string {
    return path.join(this.options.directory, `${BaseImageCache.key(deviceType, version)}.img`);
  }

  getProgress(deviceType: string, version: string): DownloadProgress | undefined {
    return this.progress.get(BaseImageCache.key(deviceType, version));
  }

  /** Path of the decompressed base image; downloads it once (concurrent callers share the download). */
  async get(deviceType: string, version: string): Promise<string> {
    const key = BaseImageCache.key(deviceType, version);
    const target = this.imagePath(deviceType, version);
    try {
      await fs.access(target);
      const now = new Date();
      await fs.utimes(target, now, now).catch(() => undefined);
      return target;
    } catch {
      // not cached yet
    }
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = this.download(key, deviceType, version, target).finally(() => {
        this.inflight.delete(key);
        this.progress.delete(key);
      });
      this.inflight.set(key, pending);
    }
    return pending;
  }

  private async download(key: string, deviceType: string, version: string, target: string): Promise<string> {
    await fs.mkdir(this.options.directory, { recursive: true });
    const query = new URLSearchParams({ deviceType, version: version.replace(/^v/, ''), fileType: '.gz' });
    const response = await this.fetchImpl(`${this.options.sourceUrl.replace(/\/+$/, '')}/download?${query}`);
    if (!response.ok || !response.body) {
      throw new Error(
        response.status === 404
          ? `balenaOS ${version} is not available for download for ${deviceType}.`
          : `The balenaOS image download failed with status ${response.status}.`,
      );
    }
    const total = Number(response.headers.get('content-length')) || undefined;
    const progress: DownloadProgress = { received: 0, total };
    this.progress.set(key, progress);
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        progress.received += chunk.length;
        callback(null, chunk);
      },
    });
    const partial = `${target}.${randomBytes(4).toString('hex')}.partial`;
    try {
      await pipeline(
        Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
        counter,
        createGunzip(),
        createWriteStream(partial, { mode: 0o600 }),
      );
      await fs.rename(partial, target);
    } catch (error) {
      await fs.rm(partial, { force: true });
      throw error;
    }
    await this.evict(target);
    return target;
  }

  /** Keeps the most recently used images (maxImages), removes older ones. */
  private async evict(keep: string): Promise<void> {
    const entries = await fs.readdir(this.options.directory).catch(() => [] as string[]);
    const images = await Promise.all(
      entries
        .filter((entry) => entry.endsWith('.img'))
        .map(async (entry) => {
          const file = path.join(this.options.directory, entry);
          const stats = await fs.stat(file).catch(() => undefined);
          return { file, used: stats?.mtimeMs ?? 0 };
        }),
    );
    const removable = images
      .filter(({ file }) => file !== keep)
      .sort((left, right) => right.used - left.used)
      .slice(Math.max(0, this.options.maxImages - 1));
    await Promise.all(removable.map(({ file }) => fs.rm(file, { force: true })));
  }
}

// ---------------------------------------------------------------------------------------------
// Image jobs: POST creates one (config generated with the user's token), the browser polls its
// status while the base image downloads, then fetches the image with the job's unguessable id.

export interface FleetImageJob {
  id: string;
  state: 'preparing' | 'ready' | 'failed';
  error?: string;
  fileName: string;
  deviceType: string;
  version: string;
  config: Record<string, unknown>;
  imagePath?: string;
  expiresAt: number;
}

export interface FleetImageJobStatus {
  id: string;
  state: FleetImageJob['state'];
  error?: string;
  fileName: string;
  progress?: DownloadProgress;
}

const JOB_TTL_MS = 30 * 60 * 1000;
const MAX_JOBS = 50;

export class FleetImageJobs {
  private readonly jobs = new Map<string, FleetImageJob>();

  constructor(
    private readonly cache: BaseImageCache,
    private readonly now: () => number = Date.now,
  ) {}

  private prune(): void {
    const now = this.now();
    for (const [id, job] of this.jobs) {
      if (job.expiresAt <= now) this.jobs.delete(id);
    }
  }

  start(input: {
    fileName: string;
    deviceType: string;
    version: string;
    config: Record<string, unknown>;
  }): FleetImageJob {
    this.prune();
    if (this.jobs.size >= MAX_JOBS) {
      throw new Error('Too many image downloads are being prepared. Try again in a few minutes.');
    }
    const job: FleetImageJob = {
      id: randomBytes(32).toString('hex'),
      state: 'preparing',
      ...input,
      expiresAt: this.now() + JOB_TTL_MS,
    };
    this.jobs.set(job.id, job);
    this.cache.get(job.deviceType, job.version).then(
      (imagePath) => {
        job.imagePath = imagePath;
        job.state = 'ready';
      },
      (error: unknown) => {
        job.state = 'failed';
        job.error = error instanceof Error ? error.message : 'The balenaOS image could not be downloaded.';
      },
    );
    return job;
  }

  get(id: string): FleetImageJob | undefined {
    this.prune();
    return /^[0-9a-f]{64}$/.test(id) ? this.jobs.get(id) : undefined;
  }

  status(job: FleetImageJob): FleetImageJobStatus {
    return {
      id: job.id,
      state: job.state,
      fileName: job.fileName,
      ...(job.error ? { error: job.error } : {}),
      ...(job.state === 'preparing' ? { progress: this.cache.getProgress(job.deviceType, job.version) } : {}),
    };
  }
}

const positiveInteger = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const createDefaultFleetImageJobs = (): FleetImageJobs =>
  new FleetImageJobs(
    new BaseImageCache({
      directory: process.env.OPEN_BALENA_OS_IMAGE_CACHE_DIR || path.join(os.tmpdir(), 'open-balena-ui-os-images'),
      sourceUrl:
        process.env.OPEN_BALENA_OS_IMAGE_SOURCE_URL ||
        process.env.OPEN_BALENA_OS_CATALOG_API_URL ||
        'https://api.balena-cloud.com',
      maxImages: positiveInteger(process.env.OPEN_BALENA_OS_IMAGE_CACHE_MAX_IMAGES, 3),
    }),
  );
