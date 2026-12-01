import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useDataProvider, useListContext, useRecordContext } from 'react-admin';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DevicesIcon from '@mui/icons-material/Devices';
import SearchIcon from '@mui/icons-material/Search';
import CopyChip from './CopyChip';
import {
  countOverrides,
  deviceOnlyVariables,
  fleetResource,
  loadOverrides,
  type FleetVarKind,
  type OverridesDataProvider,
  type VarOverride,
} from '../lib/varOverrides';

const useOverridesProvider = () => useDataProvider() as unknown as OverridesDataProvider;

/** Blue "<devices icon> N" badge; click opens the overrides dialog. Renders nothing without overrides. */
export const OverridesBadge: React.FC<{ count: number; onClick: () => void }> = ({ count, onClick }) =>
  count > 0 ? (
    <Tooltip title={`Overridden on ${count} device${count === 1 ? '' : 's'}`}>
      <Chip
        icon={<DevicesIcon />}
        label={count}
        color='primary'
        size='small'
        clickable
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
      />
    </Tooltip>
  ) : null;

/** List column for fleet env/config variables and fleet tags: number of device overrides of the row. */
export const OverridesField: React.FC<{ kind: FleetVarKind; label?: string }> = ({ kind }) => {
  const record = useRecordContext<Record<string, any>>();
  const dp = useOverridesProvider();
  const [open, setOpen] = React.useState(false);
  const fleetId = Number(record?.application);
  const name = record?.[fleetResource(kind).nameField] as string | undefined;
  const { data: count } = useQuery({
    queryKey: ['var-overrides-count', kind, fleetId, name],
    queryFn: () => countOverrides(dp, kind, fleetId, name as string),
    enabled: Number.isFinite(fleetId) && !!name,
    staleTime: 30_000,
  });
  if (!record || !count) return null;
  return (
    <>
      <OverridesBadge count={count} onClick={() => setOpen(true)} />
      <OverridesDialog kind={kind} fleetId={fleetId} name={name} open={open} onClose={() => setOpen(false)} />
    </>
  );
};

const shortUuid = (uuid: string) => uuid.slice(0, 7);

/** balenaCloud-style "Overrides of NAME": every device (and device+service) override in the fleet. */
export const OverridesDialog: React.FC<{
  kind: FleetVarKind;
  fleetId: number;
  name?: string;
  open: boolean;
  onClose: () => void;
}> = ({ kind, fleetId, name, open, onClose }) => {
  const dp = useOverridesProvider();
  const withServices = kind === 'env';
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(0);
  const [rowsPerPage, setRowsPerPage] = React.useState(100);
  const { data, isPending, error } = useQuery({
    queryKey: ['var-overrides', kind, fleetId, name],
    queryFn: () => loadOverrides(dp, kind, fleetId, name),
    enabled: open,
    staleTime: 30_000,
  });

  const rows = React.useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return data ?? [];
    return (data ?? []).filter((row) => {
      const text = `${row.deviceName} ${row.deviceUuid} ${row.serviceName ?? 'all services'} ${row.name} ${row.value}`;
      return words.every((word) => text.toLowerCase().includes(word));
    });
  }, [data, search]);
  React.useEffect(() => setPage(0), [search, name]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth='lg' fullWidth onClick={(event) => event.stopPropagation()}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        Overrides of{' '}
        {name ? (
          <Chip label={name} size='small' sx={{ fontFamily: 'monospace', fontSize: 16 }} />
        ) : kind === 'tag' ? (
          'fleet tags'
        ) : (
          'fleet variables'
        )}
        <Box sx={{ flex: 1 }} />
        <IconButton aria-label='close' onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <TextField
          size='small'
          placeholder='Search'
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          sx={{ mb: 2, minWidth: 320 }}
          InputProps={{
            endAdornment: (
              <InputAdornment position='end'>
                <SearchIcon color='disabled' />
              </InputAdornment>
            ),
          }}
        />
        {error ? <Alert severity='error'>Could not load overrides: {String((error as Error).message)}</Alert> : null}
        {isPending && open ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
            <CircularProgress />
          </Box>
        ) : (
          <>
            <TableContainer sx={{ maxHeight: '60vh' }}>
              <Table stickyHeader size='small'>
                <TableHead>
                  <TableRow>
                    <TableCell>Device name</TableCell>
                    <TableCell>Device UUID</TableCell>
                    {withServices ? <TableCell>Service name</TableCell> : null}
                    <TableCell>{kind === 'tag' ? 'Tag key' : 'Name'}</TableCell>
                    <TableCell>Value</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((row: VarOverride) => (
                    <TableRow key={row.key} hover>
                      <TableCell>
                        <Link to={`/device/${row.deviceId}/show`} onClick={onClose}>
                          {row.deviceName || `#${row.deviceId}`}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <CopyChip title={row.deviceUuid} label={shortUuid(row.deviceUuid)} />
                      </TableCell>
                      {withServices ? (
                        <TableCell>
                          {row.serviceName ? (
                            <Chip label={row.serviceName} size='small' />
                          ) : (
                            <Chip label='All services' size='small' color='warning' />
                          )}
                        </TableCell>
                      ) : null}
                      <TableCell>{row.name}</TableCell>
                      <TableCell>
                        <CopyChip
                          title={row.value}
                          label={row.value.slice(0, 40) + (row.value.length > 40 ? '...' : '')}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                  {!rows.length ? (
                    <TableRow>
                      <TableCell colSpan={withServices ? 5 : 4}>
                        <Typography color='text.secondary'>No overrides.</Typography>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component='div'
              count={rows.length}
              page={page}
              onPageChange={(_, next) => setPage(next)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(event) => {
                setRowsPerPage(Number(event.target.value));
                setPage(0);
              }}
              rowsPerPageOptions={[25, 100, 250]}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

/**
 * Shown above a fleet variable list when one fleet is filtered: variables that exist only as device
 * overrides in that fleet (balenaCloud shows them with the value UNSET). Loaded on demand because
 * large fleets have tens of thousands of device variables.
 */
export const DeviceOnlyVariables: React.FC<{ kind: FleetVarKind; filterKey?: string }> = ({
  kind,
  filterKey = 'application',
}) => {
  const { filterValues } = useListContext();
  const fleetId = Number(filterValues?.[filterKey]);
  const dp = useOverridesProvider();
  const [requested, setRequested] = React.useState(false);
  const [dialogName, setDialogName] = React.useState<string | null>(null);
  React.useEffect(() => setRequested(false), [fleetId]);

  const { data, isPending, error } = useQuery({
    queryKey: ['var-overrides-device-only', kind, fleetId],
    queryFn: async () => {
      const [overrides, fleetVars] = await Promise.all([
        loadOverrides(dp, kind, fleetId),
        dp.getList(fleetResource(kind).resource, {
          pagination: { page: 1, perPage: 1000 },
          sort: { field: fleetResource(kind).nameField, order: 'ASC' },
          filter: { application: fleetId },
        }),
      ]);
      return deviceOnlyVariables(
        overrides,
        fleetVars.data.map((v) => v[fleetResource(kind).nameField] as string),
      );
    },
    enabled: requested && Number.isFinite(fleetId) && fleetId > 0,
    staleTime: 30_000,
  });

  if (!Number.isFinite(fleetId) || fleetId <= 0) return null;

  return (
    <Box sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
      {!requested ? (
        <Button size='small' variant='outlined' startIcon={<DevicesIcon />} onClick={() => setRequested(true)}>
          {kind === 'tag' ? 'Show tags only set on devices' : 'Show variables only set on devices'}
        </Button>
      ) : isPending ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={18} />
          <Typography variant='body2'>Loading device variables of this fleet...</Typography>
        </Box>
      ) : error ? (
        <Alert severity='error'>Could not load device variables: {String((error as Error).message)}</Alert>
      ) : (
        <>
          <Typography variant='subtitle2' sx={{ mb: 1 }}>
            Only set on devices ({data?.size ?? 0})
          </Typography>
          {data?.size ? (
            <Table size='small'>
              <TableBody>
                {[...data.entries()].map(([name, count]) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell>
                      <Chip label='UNSET' size='small' color='error' variant='outlined' />
                    </TableCell>
                    <TableCell>
                      <OverridesBadge count={count} onClick={() => setDialogName(name)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Typography variant='body2' color='text.secondary'>
              {kind === 'tag'
                ? 'None - every device tag of this fleet also exists as a fleet tag.'
                : 'None - every device variable of this fleet also exists as a fleet variable.'}
            </Typography>
          )}
          <OverridesDialog
            kind={kind}
            fleetId={fleetId}
            name={dialogName ?? undefined}
            open={dialogName != null}
            onClose={() => setDialogName(null)}
          />
        </>
      )}
    </Box>
  );
};
