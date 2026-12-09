import * as React from 'react';
import {
  Create,
  Datagrid,
  DeleteButton,
  Edit,
  FormDataConsumer,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  SearchInput,
  SelectInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  required,
  useUnique,
} from 'react-admin';
import List from '../ui/AppList';
import type { SimpleFormProps } from 'react-admin';
import FleetFilterInput from '../ui/FleetFilterInput';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';
import { DeviceOnlyVariables, OverridesField } from '../ui/VarOverrides';
import CopyChip from '../ui/CopyChip';
import JsonValueInput from '../ui/JsonValueInput';
import VarNameInput from '../ui/VarNameInput';

const uniqueIssueMessage = 'This ConfigVar is already present for this Fleet';

const searchFilters = [
  <SearchInput key='search' source='#name,value,application/app name@ilike' alwaysOn />,
  <FleetFilterInput key='fleet' alwaysOn />,
];

export const FleetConfigVarList: React.FC = () => {
  return (
    <List
      filters={searchFilters}
      title='Fleet Config Vars'
      actions={<DialogListActions title='Create Fleet Config Var' form={<FleetConfigVarCreateForm />} />}
    >
      <DeviceOnlyVariables kind='config' />
      <Datagrid size='medium' rowClick={false}>
        <ReferenceField label='Fleet' source='application' reference='application'>
          <TextField source='app name' />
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

        <OverridesField kind='config' label='Overrides' />

        <Toolbar>
          <EditDialogButton title='Edit Fleet Config Var' form={<FleetConfigVarEditForm />} />
          <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create page and the create popup of the list.
const FleetConfigVarCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => {
  const unique = useUnique();
  return (
    <SimpleForm {...props}>
      <ReferenceInput
        source='application'
        reference='application'
        target='id'
        perPage={1000}
        sort={{ field: 'app name', order: 'ASC' }}
      >
        <SelectInput label='Fleet name' optionText='app name' optionValue='id' validate={required()} fullWidth={true} />
      </ReferenceInput>

      <FormDataConsumer>
        {({ formData }) => (
          <VarNameInput
            resource='application config variable'
            validate={[
              required(),
              unique({
                filter: {
                  application: formData.application,
                },
                message: uniqueIssueMessage,
              }),
            ]}
          />
        )}
      </FormDataConsumer>
      <JsonValueInput label='Value' source='value' validate={required()} />
    </SimpleForm>
  );
};

export const FleetConfigVarCreate: React.FC = () => (
  <Create title='Create Fleet Config Var' redirect='list'>
    <FleetConfigVarCreateForm />
  </Create>
);

// Shared by the edit page and the edit popup of the list.
const FleetConfigVarEditForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
  <SimpleForm {...props}>
    <ReferenceInput
      source='application'
      reference='application'
      target='id'
      perPage={1000}
      sort={{ field: 'app name', order: 'ASC' }}
    >
      <SelectInput label='Fleet name' optionText='app name' optionValue='id' validate={required()} fullWidth={true} />
    </ReferenceInput>

    <VarNameInput resource='application config variable' validate={required()} />
    <JsonValueInput label='Value' source='value' validate={required()} />
  </SimpleForm>
);

export const FleetConfigVarEdit: React.FC = () => (
  <Edit title='Edit Fleet Config Var'>
    <FleetConfigVarEditForm />
  </Edit>
);

const fleetConfigVar = {
  list: FleetConfigVarList,
  create: FleetConfigVarCreate,
  edit: FleetConfigVarEdit,
};

export default fleetConfigVar;
