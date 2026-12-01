import { useTheme } from '@mui/material';
import * as React from 'react';
import {
  Create,
  Datagrid,
  DatagridBody,
  ExportButton,
  FilterButton,
  FormDataConsumer,
  FunctionField,
  List,
  Pagination,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SelectInput,
  ShowButton,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  TopToolbar,
  required,
  useGetOne,
  useRedirect,
  useListContext,
  WithRecord,
  RecordContextProvider,
  FunctionFieldProps,
  PaginationProps,
  ListProps,
} from 'react-admin';
import type { SimpleFormProps } from 'react-admin';
import { v4 as uuidv4 } from 'uuid';
import { useCreateDevice, useSetServicesForNewDevice } from '../lib/device';
import CopyChip from '../ui/CopyChip';
import DeleteDeviceButton, { DeleteDeviceButtonProps } from '../ui/DeleteDeviceButton';
import DeviceConnectButton from '../ui/DeviceConnectButton';
import DeviceServicesButton from '../ui/DeviceServicesButton';
import Row from '../ui/Row';
import SelectOperatingSystem from '../ui/SelectOperatingSystem';
import SemVerChip, { getSemver } from '../ui/SemVerChip';
import versions from '../versions';
import environment from '../lib/reactAppEnv';
import { resolveDeviceTargetRelease } from '../lib/targetRelease';
import TargetReleaseIcon from '../ui/TargetReleaseIcon';
import TargetReleaseTooltip from '../ui/TargetReleaseTooltip';
import DeviceStructuredFilter from '../ui/DeviceStructuredFilter';
import DeviceUpdateStatusIcon from '../ui/DeviceUpdateStatusIcon';
import { deviceOnlineStatusField, getDeviceOverallState, isDeviceOnline, isDeviceUpdating } from '../lib/deviceStatus';
import ConnectionLastConnected from '../ui/ConnectionLastConnected';
import DeviceListRefresh, { useDeviceListImageInstalls, VisibleDeviceDatagridRow } from '../ui/DeviceListRefresh';
import { steadyDeviceRefreshMs } from '../lib/deviceRefresh';
import { DeviceRefreshContext } from '../ui/DeviceRefreshContext';
import FleetFilterInput from '../ui/FleetFilterInput';
import { FLEET_FILTER } from '../lib/deviceListLink';
import { CreateDialogButton } from '../ui/FormDialog';

const isPinnedOnRelease = versions.resource('isPinnedOnRelease', environment.REACT_APP_OPEN_BALENA_API_VERSION);
const applicationClass = versions.optionalField('applicationIsOfClass', environment.REACT_APP_OPEN_BALENA_API_VERSION);

export const OnlineField: React.FC<Omit<FunctionFieldProps<any>, 'render'>> = (props) => {
  const theme = useTheme();

  return (
    <FunctionField
      {...props}
      render={(record, source) => {
        if (!source) {
          return null;
        }
        const status = getDeviceOverallState(record);
        const normalizedStatus = status.toLowerCase();
        const statusColor =
          normalizedStatus === 'operational'
            ? theme.palette.success.light
            : normalizedStatus === 'disconnected' || normalizedStatus === 'update failed'
              ? theme.palette.error.light
              : theme.palette.warning.main;
        return <strong style={{ color: statusColor }}>{status}</strong>;
      }}
    />
  );
};

export const VpnLastConnectedField: React.FC<Omit<FunctionFieldProps<any>, 'render'>> = (props) => (
  <FunctionField
    {...props}
    render={(record) => (
      <ConnectionLastConnected
        connected={record['is connected to vpn'] === true}
        timestamp={record['last vpn event']}
      />
    )}
  />
);

export const ReleaseField: React.FC<Omit<FunctionFieldProps<any>, 'render'>> = (props) => (
  <FunctionField {...props} render={(record, source) => <ReleaseFieldContent record={record} source={source} />} />
);

const ReleaseFieldContent: React.FC<{
  record: Record<string, any> | null;
  source?: string;
}> = ({ record, source }) => {
  const theme = useTheme();
  const listImageInstalls = useDeviceListImageInstalls(record?.id);
  const deviceRefresh = React.useContext(DeviceRefreshContext);
  const updatingImageInstalls =
    deviceRefresh?.deviceId === String(record?.id) ? deviceRefresh.installs : listImageInstalls;
  if (!record || !source) {
    return null;
  }

  const applicationId = record['belongs to-application'];
  const shouldFetchFleet = Boolean(applicationId);
  const {
    data: fleet,
    isPending,
    error,
  } = useGetOne('application', { id: applicationId }, { enabled: shouldFetchFleet });
  const deviceUpdateReported = isDeviceUpdating(record);

  if (shouldFetchFleet && isPending) {
    return <p>Loading</p>;
  }

  if (shouldFetchFleet && error) {
    return <p>ERROR</p>;
  }

  const { targetReleaseId, origin } = resolveDeviceTargetRelease({
    record,
    fleetRecord: fleet,
    pinField: isPinnedOnRelease,
  });

  const targetField = '__targetReleaseId';
  const augmentedRecord =
    targetReleaseId !== record[targetField] ? { ...record, [targetField]: targetReleaseId } : record;

  const isTrackingLatest = origin === 'latest';
  const currentRelease = record[source];
  const hasTarget = targetReleaseId !== undefined && targetReleaseId !== null;
  const isTargetMatch =
    hasTarget && currentRelease !== undefined && currentRelease !== null
      ? String(currentRelease) === String(targetReleaseId)
      : false;

  const isUpToDate = hasTarget ? isTargetMatch : isTrackingLatest;
  const isUpdating = deviceUpdateReported || isDeviceUpdating(record, updatingImageInstalls);
  const updateStatus = isUpToDate ? undefined : isUpdating ? 'updating' : 'outdated';
  const chipIcon = updateStatus ? (
    <DeviceUpdateStatusIcon status={updateStatus} fontSize='small' />
  ) : hasTarget ? (
    <TargetReleaseIcon origin={origin} fontSize='small' />
  ) : undefined;
  // Highlight online devices that are not on their target release; offline devices cannot update anyway.
  // The theme pins every chip's background and label colour, so the highlight has to override both.
  const highlight =
    updateStatus === 'updating'
      ? theme.palette.info
      : updateStatus === 'outdated' && isDeviceOnline(record)
        ? theme.palette.warning
        : undefined;
  const chipSx = highlight && {
    'background': highlight.main,
    '.MuiChip-label, .MuiChip-icon': { color: `${highlight.contrastText} !important` },
  };

  // The tooltip reads the target release from the record context, the chip shows the running release of the device.
  const chip = (
    <span>
      <RecordContextProvider value={augmentedRecord}>
        <ReferenceField label='Current Release' source='is running-release' reference='release'>
          <SemVerChip icon={chipIcon} sx={chipSx} withTooltip={false} />
        </ReferenceField>
      </RecordContextProvider>
    </span>
  );

  return (
    <RecordContextProvider value={augmentedRecord}>
      {hasTarget ? (
        <ReferenceField reference='release' source={targetField} link={false}>
          <TargetReleaseTooltip origin={origin} status={updateStatus}>
            {chip}
          </TargetReleaseTooltip>
        </ReferenceField>
      ) : (
        <TargetReleaseTooltip origin={origin} status={updateStatus} fallbackDetail='Tracking latest release'>
          {chip}
        </TargetReleaseTooltip>
      )}
    </RecordContextProvider>
  );
};

const CustomBulkActionButtons: React.FC<DeleteDeviceButtonProps> = (props) => {
  const { selectedIds } = useListContext();

  return (
    <React.Fragment>
      <DeleteDeviceButton size='small' selectedIds={selectedIds} {...props}>
        Delete Selected Devices
      </DeleteDeviceButton>
    </React.Fragment>
  );
};

const ExtendedPagination: React.FC<PaginationProps> = ({
  rowsPerPageOptions = [5, 10, 25, 50, 100, 250],
  ...props
}) => <Pagination rowsPerPageOptions={rowsPerPageOptions} {...props} />;

// Standard react-admin filters array (like apiKey.tsx pattern)
const deviceFilters = [
  <SearchInput source='#uuid,device name,status@ilike' alwaysOn key='search' />,
  // same filter key as the structured filter's fleet, so both show and edit the same selection
  <FleetFilterInput source={FLEET_FILTER} alwaysOn key='fleet' />,
  <DeviceStructuredFilter alwaysOn key='structured' />,
];

// Custom actions with styled FilterButton for saved queries feature
// Note: This is a bit of a hack, but it works for now.
const DeviceListActions = () => {
  const createDevice = useCreateDevice();
  const setServicesForNewDevice = useSetServicesForNewDevice();
  return (
    <TopToolbar
      sx={{
        // Target the FilterButton using its add-filter class
        '& .add-filter': {
          // Hide original icon and replace with bookmark icon
          '& .MuiButton-startIcon': {
            '& svg': {
              display: 'none',
            },
            '&::before': {
              content: '""',
              display: 'block',
              width: '18px',
              height: '18px',
              mask: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z'/%3E%3C/svg%3E")`,
              maskSize: 'contain',
              backgroundColor: 'currentColor',
            },
          },
          // Hide original text - the text is directly in the button
          'fontSize': 0,
          '&::after': {
            content: '"Save Filters"',
            fontSize: '0.8125rem',
          },
        },
      }}
    >
      <FilterButton />
      <CreateDialogButton
        title='Create Device'
        form={<DeviceCreateForm />}
        transform={createDevice}
        onSaved={setServicesForNewDevice}
      />
      <ExportButton />
    </TopToolbar>
  );
};

export const DeviceList: React.FC<ListProps<any>> = (props) => {
  return (
    <List
      {...props}
      filters={deviceFilters}
      actions={<DeviceListActions />}
      sort={{ field: 'connectivity', order: 'DESC' }}
      pagination={<ExtendedPagination />}
      queryOptions={{ refetchInterval: steadyDeviceRefreshMs, refetchIntervalInBackground: false }}
    >
      <DeviceListRefresh>
        <Datagrid
          rowClick={false}
          bulkActionButtons={<CustomBulkActionButtons />}
          size='medium'
          body={<DatagridBody row={<VisibleDeviceDatagridRow />} />}
        >
          <ReferenceField label='Name' source='id' reference='device' link='show'>
            <TextField source='device name' />
          </ReferenceField>

          <OnlineField label='Status' source={deviceOnlineStatusField} />

          <ReleaseField label='Current Release' source='is running-release' />

          <ReferenceField label='Fleet' source='belongs to-application' reference='application'>
            <TextField source='app name' />
          </ReferenceField>

          <ReferenceField label='Device Type' source='is of-device type' reference='device type' link={false}>
            <TextField source='slug' />
          </ReferenceField>

          <FunctionField
            label='OS'
            render={(record) =>
              record['os version'] && record['os variant'] ? `${record['os version']}-${record['os variant']}` : ''
            }
          />

          <VpnLastConnectedField label='VPN last connected' source='last vpn event' sortable sortBy='last vpn event' />

          <FunctionField
            label='UUID'
            render={(record) => <CopyChip title={record['uuid']} label={record['uuid'].substring(0, 7)} />}
          />

          <Toolbar sx={{ background: 'none', padding: '0' }}>
            <ShowButton variant='outlined' label='' size='small' />
            <WithRecord
              render={(device) => (
                <>
                  <DeviceServicesButton variant='outlined' size='small' device={device} />
                  <DeviceConnectButton variant='outlined' size='small' record={device} />
                </>
              )}
            />
            <DeleteDeviceButton variant='outlined' size='small' style={{ marginRight: '0 !important' }} />
          </Toolbar>
        </Datagrid>
      </DeviceListRefresh>
    </List>
  );
};

// Shared by the create page and the create popup of the device list.
const DeviceCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <Row>
      <TextInput
        label='UUID'
        source='uuid'
        defaultValue={uuidv4().replace(/-/g, '').toLowerCase()}
        validate={required()}
        size='large'
        readOnly={true}
      />

      <TextInput label='Device Name' source='device name' validate={required()} size='large' />
    </Row>

    <TextInput label='Note' source='note' size='large' fullWidth={true} />

    <Row>
      <ReferenceInput
        label='Device Type'
        source='is of-device type'
        reference='device type'
        target='id'
        perPage={1000}
        sort={{ field: 'slug', order: 'ASC' }}
      >
        <SelectInput optionText='slug' optionValue='id' validate={required()} size='large' />
      </ReferenceInput>

      <ReferenceInput label='Managed by Device' source='is managed by-device' reference='device' target='id' allowEmpty>
        <SelectInput optionText='device name' optionValue='id' size='large' />
      </ReferenceInput>
    </Row>

    <Row>
      <ReferenceInput
        label='Fleet'
        source='belongs to-application'
        reference='application'
        target='id'
        perPage={1000}
        sort={{ field: 'app name', order: 'ASC' }}
        filter={applicationClass ? { [applicationClass]: 'fleet' } : {}}
      >
        <SelectInput optionText='app name' optionValue='id' validate={required()} size='large' />
      </ReferenceInput>

      <FormDataConsumer>
        {({ formData, ...rest }) =>
          formData['belongs to-application'] && (
            <ReferenceInput
              label='Target Release'
              source={isPinnedOnRelease}
              reference='release'
              target='id'
              filter={{ 'belongs to-application': formData['belongs to-application'] }}
              perPage={1000}
              sort={{ field: 'id', order: 'DESC' }}
              allowEmpty
            >
              <SelectInput label='Target Release' optionText={(o) => getSemver(o)} optionValue='id' />
            </ReferenceInput>
          )
        }
      </FormDataConsumer>
    </Row>

    <SelectOperatingSystem label='Target OS' source='should be operated by-release' />
  </SimpleForm>
);

export const DeviceCreate: React.FC = () => {
  const createDevice = useCreateDevice();
  const setServicesForNewDevice = useSetServicesForNewDevice();
  const redirect = useRedirect();

  const onSuccess = async (data) => {
    await setServicesForNewDevice(data);
    redirect('list', 'device', data.id);
  };

  return (
    <Create title='Create Device' transform={createDevice} mutationOptions={{ onSuccess }}>
      <DeviceCreateForm />
    </Create>
  );
};

const device = {
  list: DeviceList,
  create: DeviceCreate,
};

export default device;
