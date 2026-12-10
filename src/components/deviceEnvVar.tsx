import * as React from 'react';
import {
  AutocompleteInput,
  Create,
  Datagrid,
  DeleteButton,
  Edit,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  required,
  useShowContext,
} from 'react-admin';
import List from '../ui/AppList';
import type { SimpleFormProps } from 'react-admin';
import CopyChip from '../ui/CopyChip';
import JsonValueInput from '../ui/JsonValueInput';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import DeviceVarsWithFleet from '../ui/DeviceVarsWithFleet';
import VarNameInput from '../ui/VarNameInput';

const searchFilters = [<SearchInput key='search' source='#name,value,device/device name@ilike' alwaysOn />];

export const DeviceEnvVarList: React.FC = () => {
  let embeddedInDevicePage = false;
  try {
    embeddedInDevicePage = useShowContext()?.record?.id != null;
  } catch (e) {}

  // device page: own variables plus inherited fleet variables with "Override"
  if (embeddedInDevicePage) {
    return (
      <DeviceVarsWithFleet
        kind='env'
        form={<DeviceEnvVarForm />}
        createTitle='Create Device Environment Var'
        editTitle='Edit Device Environment Var'
      />
    );
  }

  return (
    <List
      filters={searchFilters}
      title='Device Environment Vars'
      actions={<DialogListActions title='Create Device Environment Var' form={<DeviceEnvVarForm />} />}
    >
      <Datagrid size='medium' rowClick={false}>
        <ReferenceField label='Device' source='device' reference='device'>
          <TextField source='device name' />
        </ReferenceField>

        <TextField label='Name' source='name' />

        <FunctionField
          label='Value'
          render={(record) => (
            <CopyChip
              title={record.value}
              label={record.value.slice(0, 40) + (record.value.length > 40 ? '...' : '')}
            />
          )}
        />

        <Toolbar>
          <EditDialogButton title='Edit Device Environment Var' form={<DeviceEnvVarForm />} />
          <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create/edit pages and the popups on the device page.
const DeviceEnvVarForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <ReferenceInput
      source='device'
      reference='device'
      target='id'
      perPage={1000}
      sort={{ field: 'device name', order: 'ASC' }}
    >
      <AutocompleteInput
        optionText='device name'
        optionValue='id'
        validate={required()}
        fullWidth={true}
        filterToQuery={(searchText) => ({ 'device name@ilike': searchText })}
      />
    </ReferenceInput>
    <VarNameInput resource='device environment variable' validate={required()} />
    <JsonValueInput label='Value' source='value' validate={required()} />
  </SimpleForm>
);

export const DeviceEnvVarCreate: React.FC = () => (
  <Create title='Create Device Environment Var' redirect={useReturnTo()}>
    <DeviceEnvVarForm />
  </Create>
);

export const DeviceEnvVarEdit: React.FC = () => (
  <Edit redirect={useReturnTo()} title='Edit Device Environment Var'>
    <DeviceEnvVarForm />
  </Edit>
);

const deviceEnvVar = {
  list: DeviceEnvVarList,
  create: DeviceEnvVarCreate,
  edit: DeviceEnvVarEdit,
};

export default deviceEnvVar;
