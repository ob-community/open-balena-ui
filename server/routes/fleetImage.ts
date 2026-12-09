import { json, Router, type Response } from 'express';
import authorize from '../middleware/authorize';
import dosProtect from '../middleware/dosProtect';
import {
  configuredImageStream,
  createDefaultFleetImageJobs,
  FleetImageValidationError,
  imageFileName,
  parseFleetConfigOptions,
  requestFleetConfig,
  type FleetImageJobs,
} from '../fleetImage';
import { apiUrl, fetchRecords, odataVersion, parseVersion } from './deviceUpdates';

// Fleet "Add device": download a preconfigured balenaOS image or only its config.json.

interface FleetInfo {
  slug: string;
  deviceType: string;
}

const relationId = (value: unknown): number => {
  const candidate = value && typeof value === 'object' && '__id' in value ? (value as { __id: unknown }).__id : value;
  return Number(candidate);
};

// Two plain queries instead of $expand: the query encoder escapes "=" inside $expand options,
// which open-balena-api rejects.
const getFleet = async (authorization: string, applicationId: number): Promise<FleetInfo | undefined> => {
  const version = odataVersion();
  const [application] = await fetchRecords(authorization, version, 'application', {
    $filter: `id eq ${applicationId}`,
    $select: 'id,slug,is_for__device_type',
    $top: 1,
  });
  const deviceTypeId = relationId(application?.is_for__device_type);
  if (!application || !Number.isInteger(deviceTypeId) || deviceTypeId <= 0) return undefined;
  const [deviceType] = await fetchRecords(authorization, version, 'device_type', {
    $filter: `id eq ${deviceTypeId}`,
    $select: 'id,slug',
    $top: 1,
  });
  const slug = deviceType?.slug;
  return typeof slug === 'string' && slug ? { slug: String(application.slug ?? ''), deviceType: slug } : undefined;
};

const sendError = (res: Response, error: unknown, fallback: string): void => {
  const status = (error as { status?: number })?.status;
  if (error instanceof FleetImageValidationError) {
    res.status(400).json({ message: error.message });
  } else if (status === 401 || status === 403 || status === 404) {
    res.status(status === 401 ? 403 : status).json({ message: error instanceof Error ? error.message : fallback });
  } else {
    res.status(502).json({ message: error instanceof Error ? error.message : fallback });
  }
};

/** Resolves the fleet (access check + its device type) and validates the options. */
const prepare = async (authorization: string, body: unknown) => {
  const applicationId = Number((body as Record<string, unknown> | undefined)?.applicationId);
  if (!Number.isInteger(applicationId) || applicationId <= 0) {
    throw new FleetImageValidationError('A valid fleet is required.');
  }
  const fleet = await getFleet(authorization, applicationId);
  if (!fleet) {
    throw Object.assign(new Error('The fleet does not exist or is not accessible.'), { status: 404 });
  }
  const options = parseFleetConfigOptions({ ...(body as object), deviceType: fleet.deviceType });
  return { fleet, options };
};

export const createFleetImageRouter = (jobs: FleetImageJobs = createDefaultFleetImageJobs()): Router => {
  const router = Router();

  // balenaOS versions a new device can start with: the host OS releases known to this openBalena
  // (BalenaOS sync). Devices running an unknown OS release cannot report their state.
  router.get('/fleet-image/os-versions', ...dosProtect, authorize, async (req, res) => {
    try {
      const authorization = req.headers.authorization!;
      const applicationId = Number(req.query.applicationId);
      if (!Number.isInteger(applicationId) || applicationId <= 0) {
        throw new FleetImageValidationError('A valid fleet is required.');
      }
      const fleet = await getFleet(authorization, applicationId);
      if (!fleet) {
        res.status(404).json({ message: 'The fleet does not exist or is not accessible.' });
        return;
      }
      const slug = fleet.deviceType.replace(/'/g, "''");
      const releases = await fetchRecords(authorization, odataVersion(), 'release', {
        $filter: [
          'is_final eq true',
          'is_invalidated eq false',
          "status eq 'success'",
          'semver_major gt 0',
          `belongs_to__application/any(app:(app/is_host eq true) and (app/is_for__device_type/any(type:type/slug eq '${slug}')))`,
        ]
          .map((clause) => `(${clause})`)
          .join(' and '),
        $orderby: 'semver_major desc,semver_minor desc,semver_patch desc,revision desc',
        $select: 'id,raw_version',
        $top: 200,
      });
      const seen = new Set<string>();
      const versions = releases.flatMap((release) => {
        const version = parseVersion(release.raw_version);
        if (!version || seen.has(version)) return [];
        seen.add(version);
        return [version];
      });
      res.json({ deviceType: fleet.deviceType, versions });
    } catch (error) {
      sendError(res, error, 'Unable to load the balenaOS versions.');
    }
  });

  router.post('/fleet-config', ...dosProtect, authorize, json(), async (req, res) => {
    try {
      const authorization = req.headers.authorization!;
      const { options } = await prepare(authorization, req.body);
      res.json(await requestFleetConfig(apiUrl(), authorization, options));
    } catch (error) {
      sendError(res, error, 'Unable to generate the device configuration.');
    }
  });

  router.post('/fleet-image', ...dosProtect, authorize, json(), async (req, res) => {
    try {
      const authorization = req.headers.authorization!;
      const { fleet, options } = await prepare(authorization, req.body);
      const config = await requestFleetConfig(apiUrl(), authorization, options);
      const job = jobs.start({
        fileName: imageFileName(fleet.slug.split('/').pop() ?? '', options),
        deviceType: options.deviceType,
        version: options.version,
        config,
      });
      res.status(202).json(jobs.status(job));
    } catch (error) {
      sendError(res, error, 'Unable to prepare the device image.');
    }
  });

  // The job id (256 random bits, valid 30 minutes) authorizes these two, so the browser can
  // download the image with a plain link instead of buffering it for an Authorization header.
  router.get('/fleet-image/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) {
      res.status(404).json({ message: 'The image download expired. Start it again.' });
      return;
    }
    res.json(jobs.status(job));
  });

  router.get('/fleet-image/:id/download', async (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job || job.state !== 'ready' || !job.imagePath) {
      res.status(404).json({ message: 'The image is not ready or the download expired.' });
      return;
    }
    try {
      const stream = await configuredImageStream(job.imagePath, job.config);
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Disposition', `attachment; filename="${job.fileName}"`);
      res.setHeader('Cache-Control', 'no-store');
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (error) {
      res.status(500).json({ message: error instanceof Error ? error.message : 'Unable to build the image.' });
    }
  });

  return router;
};

export default createFleetImageRouter();
