import * as React from 'react';
import {
  BooleanField,
  BooleanInput,
  Create,
  Datagrid,
  Edit,
  EditButton,
  FormDataConsumer,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  SaveButton,
  SearchInput,
  SelectInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  maxLength,
  minLength,
  required,
  useUnique,
  RecordContextProvider,
  CreateProps,
  ToolbarProps,
  Link,
  TopToolbar,
} from 'react-admin';
import List from '../ui/AppList';
import type { SimpleFormProps } from 'react-admin';
import { Chip } from '@mui/material';
import SwitchAccessShortcutIcon from '@mui/icons-material/SwitchAccessShortcut';
import { useParams } from 'react-router';
import { v4 as uuidv4 } from 'uuid';
import DeleteFleetButton from '../ui/DeleteFleetButton';
import Row from '../ui/Row';
import SemVerChip, { getSemver } from '../ui/SemVerChip';
import { fleetPinField, resolveFleetTargetRelease } from '../lib/targetRelease';
import TargetReleaseIcon from '../ui/TargetReleaseIcon';
import TargetReleaseTooltip from '../ui/TargetReleaseTooltip';
import versions from '../versions';
import environment from '../lib/reactAppEnv';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';
import { deviceListPathForFleet } from '../lib/deviceListLink';
import { DialogListActions } from '../ui/FormDialog';
import { FleetAddDeviceRecordButton } from '../ui/FleetAddDevice';

const applicationClass = versions.optionalField('applicationIsOfClass', environment.REACT_APP_OPEN_BALENA_API_VERSION);

const FleetTargetReleaseCell: React.FC<{ record: Record<string, any> }> = ({ record }) => {
  if (!record) {
    return null;
  }

  const { targetReleaseId, origin } = resolveFleetTargetRelease({ record, pinField: fleetPinField });
  const targetField = '__targetReleaseId';
  const chipIcon = <TargetReleaseIcon origin={origin} fontSize='small' />;

  if (targetReleaseId === undefined) {
    return (
      <TargetReleaseTooltip origin={origin} fallbackDetail='Tracking latest release'>
        <Chip icon={chipIcon} label='Latest' size='small' variant='outlined' />
      </TargetReleaseTooltip>
    );
  }

  const augmentedRecord =
    targetReleaseId !== record[targetField] ? { ...record, [targetField]: targetReleaseId } : record;

  return (
    <RecordContextProvider value={augmentedRecord}>
      <ReferenceField source={targetField} reference='release' link={false}>
        <TargetReleaseTooltip origin={origin}>
          <SemVerChip icon={chipIcon} withTooltip={false} />
        </TargetReleaseTooltip>
      </ReferenceField>
    </RecordContextProvider>
  );
};

const CustomBulkActionButtons: React.FC<{ disabled?: boolean }> = (props) => (
  <DeleteFleetButton size='small' variant='outlined' {...props}>
    Delete
  </DeleteFleetButton>
);

const searchFilters = [<SearchInput key='search' source='#app name,slug@ilike' alwaysOn />];

export const FleetList: React.FC = () => {
  const { context } = useAdminAccessContext();
  const canEditOrganizations =
    context != null && (!context.enforcementEnabled || context.globalAdmin || context.organizationAdmin);

  return (
    <List
      filters={searchFilters}
      actions={<DialogListActions title='Create Fleet' form={<FleetCreateForm />} />}
      bulkActions={<CustomBulkActionButtons />}
    >
      <Datagrid
        bulkActionButtons={<CustomBulkActionButtons />}
        rowClick={false}
        size='medium'
        sx={{
          '.column-is, .column-should.track.latest.release': {
            textAlign: 'center',
          },
          '.column-is.for-device.type': {
            textAlign: 'left',
          },
        }}
      >
        <FunctionField
          label='Name'
          source='app name'
          render={(record) => (
            <Link to={deviceListPathForFleet(record.id)} title='Show the devices of this fleet'>
              {record['app name']}
            </Link>
          )}
        />

        <ReferenceField
          label='Organization'
          source='organization'
          reference='organization'
          link={canEditOrganizations ? undefined : false}
        >
          <TextField source='name' />
        </ReferenceField>

        <TextField label='Slug' source='slug' />

        <ReferenceField label='Device Type' source='is for-device type' reference='device type'>
          <TextField source='slug' />
        </ReferenceField>

        <FunctionField label='Target Rel.' render={(record) => <FleetTargetReleaseCell record={record} />} />

        <BooleanField label='Host' source='is host' />

        <BooleanField label='Archived' source='is archived' />

        <BooleanField label='Public' source='is public' />

        <BooleanField label='Track Latest Rel.' source='should track latest release' />

        <Toolbar>
          <FleetAddDeviceRecordButton />
          <EditButton label='' size='small' variant='outlined' />
          <DeleteFleetButton size='small' variant='outlined' />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create page and the create popup of the fleet list.
const FleetCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => {
  const unique = useUnique();

  return (
    <SimpleForm {...props}>
      <Row>
        <TextInput source='app name' validate={[required(), minLength(4), maxLength(100), unique()]} size='large' />
        <TextInput source='slug' validate={[required(), unique()]} size='large' />
      </Row>

      <TextInput
        source='uuid'
        defaultValue={uuidv4().replace(/-/g, '').toLowerCase()}
        validate={[required(), minLength(32), maxLength(32)]}
        size='large'
        fullWidth={true}
        readOnly={true}
      />

      <Row>
        {applicationClass ? (
          <SelectInput
            label='Class'
            source={applicationClass}
            choices={[
              { id: 'fleet', name: 'Fleet' },
              { id: 'app', name: 'App' },
              { id: 'block', name: 'Block' },
            ]}
            defaultValue={'fleet'}
          />
        ) : null}

        <ReferenceInput
          label='Depends on Fleet'
          source='depends on-application'
          reference='application'
          target='id'
          allowEmpty
        >
          <SelectInput optionText='app name' optionValue='id' />
        </ReferenceInput>
      </Row>

      <Row>
        <ReferenceInput
          label='Device Type'
          source='is for-device type'
          reference='device type'
          target='id'
          perPage={1000}
          sort={{ field: 'slug', order: 'ASC' }}
        >
          <SelectInput optionText='slug' optionValue='id' validate={required()} />
        </ReferenceInput>

        <ReferenceInput
          label='Organization'
          source='organization'
          reference='organization'
          target='id'
          perPage={1000}
          sort={{ field: 'name', order: 'ASC' }}
        >
          <SelectInput optionText='name' optionValue='id' validate={required()} />
        </ReferenceInput>

        <ReferenceInput
          label='Fleet Type'
          source='application type'
          reference='application type'
          target='id'
          perPage={1000}
          sort={{ field: 'name', order: 'ASC' }}
          defaultValue={1}
        >
          <SelectInput optionText='name' optionValue='id' validate={required()} />
        </ReferenceInput>
      </Row>

      <br />

      <Row>
        <BooleanInput label='Track Latest Release' source='should track latest release' defaultValue={1} />

        <BooleanInput label='Host' source='is host' defaultValue={0} />

        <BooleanInput label='Archived' source='is archived' defaultValue={0} />

        <BooleanInput label='Public' source='is public' defaultValue={0} />
      </Row>
    </SimpleForm>
  );
};

export const FleetCreate: React.FC<CreateProps> = (props) => (
  <Create title='Create Fleet' redirect='list' {...props}>
    <FleetCreateForm />
  </Create>
);

const CustomToolbar: React.FC<ToolbarProps> = (props) => (
  <Toolbar {...props} style={{ justifyContent: 'space-between' }}>
    <SaveButton sx={{ flex: 1 }} />
    <DeleteFleetButton size='large' sx={{ marginLeft: '40px' }}>
      Delete
    </DeleteFleetButton>
  </Toolbar>
);

export const FleetEdit: React.FC = () => {
  const { id: fleetId } = useParams();

  return (
    <Edit
      title='Edit Fleet'
      actions={
        <TopToolbar>
          <FleetAddDeviceRecordButton label='Add device' />
        </TopToolbar>
      }
    >
      <SimpleForm toolbar={<CustomToolbar />}>
        <Row>
          <TextInput source='app name' validate={[required(), minLength(4), maxLength(100)]} size='large' />
          <TextInput source='slug' validate={required()} size='large' />
        </Row>

        <TextInput
          source='uuid'
          validate={[required(), minLength(32), maxLength(32)]}
          size='large'
          fullWidth={true}
          readOnly={true}
        />

        <Row>
          {applicationClass ? (
            <SelectInput
              label='Class'
              source={applicationClass}
              choices={[
                { id: 'fleet', name: 'Fleet' },
                { id: 'app', name: 'App' },
                { id: 'block', name: 'Block' },
              ]}
              defaultValue={'fleet'}
            />
          ) : null}

          <ReferenceInput
            label='Depends on Fleet'
            source='depends on-application'
            reference='application'
            target='id'
            allowEmpty
          >
            <SelectInput optionText='app name' optionValue='id' />
          </ReferenceInput>
        </Row>

        <Row>
          <ReferenceInput
            label='Device Type'
            source='is for-device type'
            reference='device type'
            target='id'
            perPage={1000}
            sort={{ field: 'slug', order: 'ASC' }}
          >
            <SelectInput optionText='slug' optionValue='id' validate={required()} />
          </ReferenceInput>
          <ReferenceInput
            label='Organization'
            source='organization'
            reference='organization'
            target='id'
            perPage={1000}
            sort={{ field: 'name', order: 'ASC' }}
          >
            <SelectInput optionText='name' optionValue='id' validate={required()} />
          </ReferenceInput>
          <ReferenceInput
            label='Fleet Type'
            source='application type'
            reference='application type'
            target='id'
            perPage={1000}
            sort={{ field: 'name', order: 'ASC' }}
          >
            <SelectInput optionText='name' optionValue='id' validate={required()} />
          </ReferenceInput>
        </Row>

        <br />

        <Row>
          <BooleanInput
            label={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <SwitchAccessShortcutIcon fontSize='small' />
                Track Latest Release
              </span>
            }
            source='should track latest release'
          />
          <BooleanInput label='Host' source='is host' />
          <BooleanInput label='Archived' source='is archived' />
          <BooleanInput label='Public' source='is public' />
        </Row>

        <FormDataConsumer>
          {({ formData, ...rest }) =>
            !formData['should track latest release'] && (
              <ReferenceInput
                label='Target Release'
                source={fleetPinField}
                reference='release'
                target='id'
                filter={{ 'belongs to-application': fleetId }}
              >
                <SelectInput
                  label='Target Release'
                  optionText={(o) => getSemver(o)}
                  optionValue='id'
                  validate={required()}
                  fullWidth={true}
                />
              </ReferenceInput>
            )
          }
        </FormDataConsumer>
      </SimpleForm>
    </Edit>
  );
};

const fleet = {
  list: FleetList,
  create: FleetCreate,
  edit: FleetEdit,
};

export default fleet;
