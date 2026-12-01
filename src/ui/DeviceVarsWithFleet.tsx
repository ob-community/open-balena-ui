import * as React from 'react';
import {
  Datagrid,
  DeleteButton,
  ExportButton,
  FunctionField,
  ListContextProvider,
  Pagination,
  RecordContextProvider,
  ResourceContextProvider,
  TextField,
  Toolbar,
  TopToolbar,
  useGetList,
  useList,
  useRecordContext,
  useTranslate,
} from 'react-admin';
import { Box, Tooltip } from '@mui/material';
import CopyChip from './CopyChip';
import { CreateDialogButton, EditDialogButton } from './FormDialog';
import { mergeDeviceAndFleetVars, type DeviceVarRow } from '../lib/deviceVarRows';

// Device page "Environment / Config Variables": the device's own variables plus the inherited
// fleet variables (like balenaCloud). Inherited rows show an "Override" button in the value column
// that opens the create popup prefilled with the device and the variable name.

export type DeviceVarKind = 'env' | 'config';

const resources = (kind: DeviceVarKind) =>
  kind === 'config'
    ? { device: 'device config variable', fleet: 'application config variable' }
    : { device: 'device environment variable', fleet: 'application environment variable' };

const ALL = { pagination: { page: 1, perPage: 1000 }, sort: { field: 'name', order: 'ASC' as const } };

const ValueCell: React.FC<{
  row: DeviceVarRow;
  deviceId: number;
  createTitle: string;
  form: React.ReactElement;
}> = ({ row, deviceId, createTitle, form }) => {
  const translate = useTranslate();
  if (row.source === 'device') {
    const value = row.value;
    return <CopyChip title={value} label={value.slice(0, 40) + (value.length > 40 ? '...' : '')} />;
  }
  return (
    <Tooltip title={`${translate('obui.message.fleet_value', { _: 'Fleet value' })}: ${row.value}`}>
      <span>
        <CreateDialogButton
          title={createTitle}
          form={form}
          record={{ device: deviceId, name: row.name }}
          label={translate('obui.action.override', { _: 'Override' })}
          icon={null}
          variant='outlined'
        />
      </span>
    </Tooltip>
  );
};

const RowActions: React.FC<{ row: DeviceVarRow; editTitle: string; form: React.ReactElement }> = ({
  row,
  editTitle,
  form,
}) =>
  row.source === 'device' ? (
    // the underlying device variable record, so edit/delete act on the real id
    <RecordContextProvider value={{ id: row.recordId }}>
      <Toolbar sx={{ background: 'none', p: 0, minHeight: 0, whiteSpace: 'nowrap' }}>
        <EditDialogButton title={editTitle} form={form} />
        <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' redirect={false} />
      </Toolbar>
    </RecordContextProvider>
  ) : null;

export const DeviceVarsWithFleet: React.FC<{
  kind: DeviceVarKind;
  form: React.ReactElement;
  createTitle: string;
  editTitle: string;
}> = ({ kind, form, createTitle, editTitle }) => {
  const device = useRecordContext<Record<string, any>>();
  const deviceId = Number(device?.id);
  const fleetId = Number(device?.['belongs to-application']);
  const { device: deviceResource, fleet: fleetResource } = resources(kind);

  const deviceVars = useGetList(deviceResource, { ...ALL, filter: { device: deviceId } }, { enabled: deviceId > 0 });
  const fleetVars = useGetList(fleetResource, { ...ALL, filter: { application: fleetId } }, { enabled: fleetId > 0 });

  const rows = React.useMemo(
    () => mergeDeviceAndFleetVars((deviceVars.data ?? []) as any[], (fleetVars.data ?? []) as any[]),
    [deviceVars.data, fleetVars.data],
  );
  const listContext = useList({
    data: rows,
    isPending: deviceVars.isPending || fleetVars.isPending,
    perPage: 25,
    sort: { field: 'name', order: 'ASC' },
    resource: deviceResource,
  });

  if (!device) return null;

  return (
    <ResourceContextProvider value={deviceResource}>
      <ListContextProvider value={listContext}>
        <TopToolbar>
          <CreateDialogButton title={createTitle} form={form} record={{ device: deviceId }} />
          <ExportButton />
        </TopToolbar>
        <Box>
          <Datagrid size='medium' rowClick={false} bulkActionButtons={false}>
            <TextField label='Name' source='name' sortable={false} />
            <FunctionField
              label='Value'
              render={(row: DeviceVarRow) => (
                <ValueCell row={row} deviceId={deviceId} createTitle={createTitle} form={form} />
              )}
            />
            <FunctionField
              label=''
              render={(row: DeviceVarRow) => <RowActions row={row} editTitle={editTitle} form={form} />}
            />
          </Datagrid>
          <Pagination rowsPerPageOptions={[25, 50, 100]} />
        </Box>
      </ListContextProvider>
    </ResourceContextProvider>
  );
};

export default DeviceVarsWithFleet;
