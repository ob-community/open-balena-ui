import * as React from 'react';
import { useDataProvider, useGetList, useGetOne, useListContext, useNotify, useRecordContext } from 'react-admin';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  LinearProgress,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import DownloadIcon from '@mui/icons-material/Download';
import type {
  FleetImageOptions,
  FleetImageStatus,
  OpenBalenaDataProvider,
} from '../dataProvider/openBalenaDataProvider';
import { FLEET_FILTER } from '../lib/deviceListLink';
import { fleetImageProgressLabel, provisioningKeyExpiry, type KeyExpiry } from '../lib/fleetAddDevice';

// Fleet "Add device" (like balenaCloud): a balenaOS image preconfigured for the fleet, or only its
// config.json for an image flashed separately. A new device registers itself on first boot with a
// provisioning key and gets its own UUID.

const errorMessage = (error: unknown, fallback: string): string =>
  (error as { body?: { message?: string } })?.body?.message ?? (error instanceof Error ? error.message : fallback);

const saveFile = (href: string, fileName: string) => {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

const FleetAddDeviceDialog: React.FC<{ fleet?: Record<string, any>; onClose: () => void }> = ({ fleet, onClose }) => {
  const dataProvider = useDataProvider<OpenBalenaDataProvider>();
  const notify = useNotify();
  // without a given fleet (unfiltered device list) the dialog asks for one
  const [selectedFleetId, setSelectedFleetId] = React.useState<number | undefined>(
    fleet?.id != null ? Number(fleet.id) : undefined,
  );
  const fleets = useGetList(
    'application',
    { pagination: { page: 1, perPage: 1000 }, sort: { field: 'app name', order: 'ASC' } },
    { enabled: !fleet },
  );
  const fleetChoices = (fleets.data ?? []).filter((candidate) => !candidate['is host']);
  const applicationId = Number(selectedFleetId ?? 0);

  const [versions, setVersions] = React.useState<string[] | undefined>();
  const [deviceType, setDeviceType] = React.useState<string>('');
  const [loadError, setLoadError] = React.useState<string>();
  const [version, setVersion] = React.useState('');
  const [network, setNetwork] = React.useState<'ethernet' | 'wifi'>('ethernet');
  const [wifiSsid, setWifiSsid] = React.useState('');
  const [wifiKey, setWifiKey] = React.useState('');
  const [pollInterval, setPollInterval] = React.useState('10');
  const [developmentMode, setDevelopmentMode] = React.useState(false);
  const [keyExpiry, setKeyExpiry] = React.useState<KeyExpiry>('never');
  const [sshKeys, setSshKeys] = React.useState('');
  const [busy, setBusy] = React.useState<'config' | 'image'>();
  const [imageStatus, setImageStatus] = React.useState<FleetImageStatus>();
  const [actionError, setActionError] = React.useState<string>();
  const cancelled = React.useRef(false);

  React.useEffect(() => {
    setVersions(undefined);
    setVersion('');
    setLoadError(undefined);
    if (!(applicationId > 0)) return undefined;
    const controller = new AbortController();
    dataProvider
      .getFleetOsVersions({ applicationId, signal: controller.signal })
      .then((result) => {
        setDeviceType(result.deviceType);
        setVersions(result.versions);
        setVersion(result.versions[0] || '');
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error, 'Unable to load the balenaOS versions.'));
      });
    return () => controller.abort();
  }, [dataProvider, applicationId]);

  React.useEffect(
    () => () => {
      cancelled.current = true;
    },
    [],
  );

  const options = (): FleetImageOptions => {
    const provisioningKeyExpiryDate = provisioningKeyExpiry(keyExpiry);
    return {
      applicationId,
      version,
      network,
      ...(network === 'wifi' ? { wifiSsid, ...(wifiKey ? { wifiKey } : {}) } : {}),
      appUpdatePollInterval: Number(pollInterval),
      developmentMode,
      ...(provisioningKeyExpiryDate ? { provisioningKeyExpiryDate } : {}),
      sshKeys,
    };
  };

  const valid =
    applicationId > 0 &&
    Boolean(version) &&
    Number.isInteger(Number(pollInterval)) &&
    Number(pollInterval) >= 1 &&
    (network === 'ethernet' || wifiSsid.trim().length > 0);

  const downloadConfig = async () => {
    setBusy('config');
    setActionError(undefined);
    try {
      const config = await dataProvider.getFleetConfig(options());
      const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }));
      saveFile(url, 'config.json');
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      notify('config.json downloaded. It contains a new provisioning key.', { type: 'info' });
    } catch (error) {
      setActionError(errorMessage(error, 'Unable to generate config.json.'));
    } finally {
      setBusy(undefined);
    }
  };

  const downloadImage = async () => {
    setBusy('image');
    setActionError(undefined);
    try {
      let status = await dataProvider.startFleetImage(options());
      setImageStatus(status);
      while (status.state === 'preparing' && !cancelled.current) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        status = await dataProvider.getFleetImageStatus({ id: status.id });
        setImageStatus(status);
      }
      if (status.state === 'failed') throw new Error(status.error ?? 'The image could not be prepared.');
      if (status.state === 'ready') {
        saveFile(`/fleet-image/${status.id}/download`, status.fileName);
        notify('The image download started.', { type: 'info' });
      }
    } catch (error) {
      setActionError(errorMessage(error, 'Unable to prepare the image.'));
    } finally {
      setImageStatus(undefined);
      setBusy(undefined);
    }
  };

  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      maxWidth='sm'
      fullWidth
      onClick={(event) => event.stopPropagation()}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center' }}>
        {fleet ? `Add device to ${fleet['app name']}` : 'Add device'}
        <Box sx={{ flex: 1 }} />
        <IconButton aria-label='close' onClick={onClose} disabled={Boolean(busy)}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
        {fleet ? null : (
          <TextField
            select
            label='Fleet'
            value={selectedFleetId ?? ''}
            onChange={(event) => setSelectedFleetId(Number(event.target.value))}
            disabled={Boolean(busy)}
            helperText='The fleet the new device joins.'
          >
            {fleetChoices.map((candidate) => (
              <MenuItem key={candidate.id} value={Number(candidate.id)}>
                {candidate['app name']}
              </MenuItem>
            ))}
          </TextField>
        )}
        {loadError ? <Alert severity='error'>{loadError}</Alert> : null}
        {versions && versions.length === 0 ? (
          <Alert severity='warning'>
            No balenaOS release is known for {deviceType}. Synchronize the balenaOS catalog (Services → BalenaOS) first:
            devices cannot report their state with an OS release openBalena does not know.
          </Alert>
        ) : null}

        <TextField
          select
          label={`balenaOS version${deviceType ? ` (${deviceType})` : ''}`}
          value={version}
          onChange={(event) => setVersion(event.target.value)}
          disabled={!versions?.length || Boolean(busy)}
          helperText='Versions synchronized into this openBalena. The newest is preselected.'
        >
          {(versions ?? []).map((value, index) => (
            <MenuItem key={value} value={value}>
              {value}
              {index === 0 ? ' (recommended)' : ''}
            </MenuItem>
          ))}
        </TextField>

        <Box>
          <Typography variant='caption' color='text.secondary' component='div' sx={{ mb: 0.5 }}>
            Network
          </Typography>
          <ToggleButtonGroup
            exclusive
            size='small'
            value={network}
            onChange={(_event, value) => value && setNetwork(value)}
            disabled={Boolean(busy)}
          >
            <ToggleButton value='ethernet'>Ethernet only</ToggleButton>
            <ToggleButton value='wifi'>Wi-Fi + Ethernet</ToggleButton>
          </ToggleButtonGroup>
        </Box>
        {network === 'wifi' ? (
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField
              label='Wi-Fi SSID'
              value={wifiSsid}
              onChange={(event) => setWifiSsid(event.target.value)}
              required
              fullWidth
              disabled={Boolean(busy)}
            />
            <TextField
              label='Wi-Fi passphrase'
              type='password'
              autoComplete='new-password'
              value={wifiKey}
              onChange={(event) => setWifiKey(event.target.value)}
              fullWidth
              disabled={Boolean(busy)}
            />
          </Box>
        ) : null}

        <Box sx={{ display: 'flex', gap: 2 }}>
          <TextField
            label='Check for updates every (minutes)'
            type='number'
            value={pollInterval}
            onChange={(event) => setPollInterval(event.target.value)}
            slotProps={{ htmlInput: { min: 1, max: 1440 } }}
            fullWidth
            disabled={Boolean(busy)}
          />
          <TextField
            select
            label='Provisioning key expires'
            value={keyExpiry}
            onChange={(event) => setKeyExpiry(event.target.value as KeyExpiry)}
            fullWidth
            disabled={Boolean(busy)}
          >
            <MenuItem value='never'>Never</MenuItem>
            <MenuItem value='1d'>After 1 day</MenuItem>
            <MenuItem value='7d'>After 7 days</MenuItem>
            <MenuItem value='30d'>After 30 days</MenuItem>
            <MenuItem value='1y'>After 1 year</MenuItem>
          </TextField>
        </Box>

        <Tooltip title='Development mode opens unauthenticated SSH and the engine on the local network. Only for devices on a trusted network.'>
          <FormControlLabel
            control={
              <Checkbox
                checked={developmentMode}
                onChange={(event) => setDevelopmentMode(event.target.checked)}
                disabled={Boolean(busy)}
              />
            }
            label='Development mode'
          />
        </Tooltip>

        <TextField
          label='SSH public keys (optional)'
          placeholder='ssh-ed25519 AAAA... user@host'
          helperText='One per line. Allows host OS access in the LAN on port 22222, e.g. if the device cannot reach openBalena.'
          value={sshKeys}
          onChange={(event) => setSshKeys(event.target.value)}
          multiline
          minRows={2}
          disabled={Boolean(busy)}
        />

        {imageStatus ? (
          <Box>
            <Typography variant='body2' sx={{ mb: 1 }}>
              {fleetImageProgressLabel(imageStatus)}
            </Typography>
            <LinearProgress
              variant={imageStatus.progress?.total ? 'determinate' : 'indeterminate'}
              value={
                imageStatus.progress?.total
                  ? (100 * imageStatus.progress.received) / imageStatus.progress.total
                  : undefined
              }
            />
          </Box>
        ) : null}
        {actionError ? <Alert severity='error'>{actionError}</Alert> : null}
        <Typography variant='caption' color='text.secondary'>
          Each download creates a new provisioning key for this fleet. Flash the image with balenaEtcher; the device
          appears in the fleet after its first boot. For an image flashed separately, copy config.json onto its boot
          partition (resin-boot / balena-boot).
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={downloadConfig} disabled={!valid || Boolean(busy)} startIcon={<DownloadIcon />}>
          {busy === 'config' ? 'Generating…' : 'config.json'}
        </Button>
        <Button
          variant='contained'
          onClick={downloadImage}
          disabled={!valid || Boolean(busy)}
          startIcon={<DownloadIcon />}
        >
          {busy === 'image' ? 'Preparing…' : 'Download image'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export const FleetAddDeviceButton: React.FC<{
  /** omitted: the dialog asks for the fleet */
  fleet?: Record<string, any>;
  variant?: 'text' | 'outlined' | 'contained';
  label?: string;
}> = ({ fleet, variant = 'outlined', label }) => {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Tooltip title='Download a preconfigured balenaOS image or config.json'>
        <Button
          size='small'
          variant={variant}
          startIcon={label ? <AddIcon /> : undefined}
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
          sx={label ? undefined : { minWidth: 0 }}
          aria-label='add device'
        >
          {label ?? <AddIcon fontSize='small' />}
        </Button>
      </Tooltip>
      {open ? (
        <FleetAddDeviceDialog fleet={fleet?.id != null ? fleet : undefined} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
};

/** For lists and detail pages: the fleet from the surrounding record context. */
export const FleetAddDeviceRecordButton: React.FC<Omit<React.ComponentProps<typeof FleetAddDeviceButton>, 'fleet'>> = (
  props,
) => <FleetAddDeviceButton fleet={useRecordContext<Record<string, any>>()} {...props} />;

/**
 * Device list toolbar: the fleet of the list's fleet filter (clicking a fleet name opens the
 * device list filtered to it), otherwise the dialog asks for the fleet.
 */
export const DeviceListAddDeviceButton: React.FC = () => {
  const { filterValues } = useListContext();
  const fleetId = Number(filterValues?.[FLEET_FILTER]);
  const filtered = Number.isInteger(fleetId) && fleetId > 0;
  const { data: fleet } = useGetOne('application', { id: fleetId }, { enabled: filtered });
  return (
    <FleetAddDeviceButton
      key={filtered ? fleetId : 'all'}
      fleet={filtered ? fleet : undefined}
      variant='contained'
      label='Add device'
    />
  );
};

export default FleetAddDeviceButton;
