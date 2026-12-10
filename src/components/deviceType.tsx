import * as React from 'react';
import {
  Create,
  Datagrid,
  DeleteButton,
  Edit,
  EditButton,
  ReferenceField,
  ReferenceInput,
  ReferenceManyField,
  SearchInput,
  SelectInput,
  SimpleForm,
  SingleFieldList,
  TextField,
  TextInput,
  Toolbar,
  required,
} from 'react-admin';
import List from '../ui/AppList';
import { useCreateDeviceType } from '../lib/deviceType';
import Row from '../ui/Row';
import versions from '../versions';
import environment from '../lib/reactAppEnv';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';

const deviceTypeAlias = versions.optionalResource('deviceTypeAlias', environment.REACT_APP_OPEN_BALENA_API_VERSION);

const searchFilters = [<SearchInput key='search' source='#slug,name@ilike' alwaysOn />];

export const DeviceTypeList: React.FC = () => {
  const { context, isPending } = useAdminAccessContext();
  if (isPending || !context) return null;
  const canManage = !context.enforcementEnabled || context.globalAdmin;

  return (
    <List filters={searchFilters} actions={canManage ? undefined : false} bulkActions={canManage ? undefined : false}>
      <Datagrid size='medium' rowClick={false} bulkActionButtons={canManage ? undefined : false}>
        <TextField label='Slug' source='slug' />
        <TextField label='Name' source='name' />

        <ReferenceField label='CPU Architecture' source='is of-cpu architecture' reference='cpu architecture'>
          <TextField source='slug' />
        </ReferenceField>

        {deviceTypeAlias ? (
          <ReferenceManyField label='Alias' source='id' reference={deviceTypeAlias} target='device type'>
            <SingleFieldList>
              <TextField source='is referenced by-alias' />
            </SingleFieldList>
          </ReferenceManyField>
        ) : (
          <></>
        )}

        <ReferenceField label='Device Family' source='belongs to-device family' reference='device family'>
          <TextField source='slug' />
        </ReferenceField>

        {canManage ? (
          <Toolbar>
            <EditButton label='' size='small' variant='outlined' />
            <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' />
          </Toolbar>
        ) : null}
      </Datagrid>
    </List>
  );
};

export const DeviceTypeCreate: React.FC = () => {
  const createDeviceType = useCreateDeviceType();

  return (
    <Create title='Create Device Type' redirect='list' transform={createDeviceType}>
      <SimpleForm>
        <Row>
          <TextInput source='slug' size='large' />
          <TextInput source='name' size='large' />
        </Row>

        <Row>
          <ReferenceInput
            label='CPU Architecture'
            source='is of-cpu architecture'
            reference='cpu architecture'
            target='id'
            perPage={1000}
            sort={{ field: 'slug', order: 'ASC' }}
          >
            <SelectInput optionText='slug' optionValue='id' validate={required()} />
          </ReferenceInput>

          <ReferenceInput
            label='Device Family'
            source='belongs to-device family'
            reference='device family'
            target='id'
            perPage={1000}
            sort={{ field: 'slug', order: 'ASC' }}
            allowEmpty
          >
            <SelectInput optionText='slug' optionValue='id' />
          </ReferenceInput>
        </Row>
      </SimpleForm>
    </Create>
  );
};

export const DeviceTypeEdit: React.FC = () => (
  <Edit title='Edit Device Type'>
    <SimpleForm>
      <Row>
        <TextInput source='slug' size='large' />
        <TextInput source='name' size='large' />
      </Row>

      <Row>
        <ReferenceInput
          label='CPU Architecture'
          source='is of-cpu architecture'
          reference='cpu architecture'
          target='id'
          perPage={1000}
          sort={{ field: 'slug', order: 'ASC' }}
        >
          <SelectInput optionText='slug' optionValue='id' validate={required()} />
        </ReferenceInput>

        <ReferenceInput
          label='Device Family'
          source='belongs to-device family'
          reference='device family'
          target='id'
          perPage={1000}
          sort={{ field: 'slug', order: 'ASC' }}
          allowEmpty
        >
          <SelectInput optionText='slug' optionValue='id' />
        </ReferenceInput>
      </Row>
    </SimpleForm>
  </Edit>
);

const deviceType = {
  list: DeviceTypeList,
  create: DeviceTypeCreate,
  edit: DeviceTypeEdit,
};

export default deviceType;
