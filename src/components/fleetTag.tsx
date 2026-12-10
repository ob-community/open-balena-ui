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
import Row from '../ui/Row';

const uniqueIssueMessage = 'This Tag is already present for this Fleet';

const searchFilters = [
  <SearchInput key='search' source='#tag key,value,application/app name@ilike' alwaysOn />,
  <FleetFilterInput key='fleet' alwaysOn />,
];

export const FleetTagList: React.FC = () => {
  return (
    <List
      filters={searchFilters}
      title='Fleet Tags'
      actions={<DialogListActions title='Create Fleet Tag' form={<FleetTagCreateForm />} />}
    >
      <DeviceOnlyVariables kind='tag' />
      <Datagrid size='medium' rowClick={false}>
        <ReferenceField label='Fleet' source='application' reference='application'>
          <TextField source='app name' />
        </ReferenceField>

        <TextField label='Name' source='tag key' />

        <FunctionField
          label='Value'
          render={(record) => (
            <CopyChip
              title={record.value}
              label={record.value.slice(0, 40) + (record.value.length > 40 ? '...' : '')}
            />
          )}
        />

        <OverridesField kind='tag' label='Overrides' />

        <Toolbar>
          <EditDialogButton title='Edit Fleet Tag' form={<FleetTagEditForm />} />
          <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create page and the create popup of the list.
const FleetTagCreateForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => {
  const unique = useUnique();
  return (
    <SimpleForm {...props}>
      <ReferenceInput
        label='Fleet'
        source='application'
        reference='application'
        target='id'
        perPage={1000}
        sort={{ field: 'app name', order: 'ASC' }}
      >
        <SelectInput label='Fleet name' optionText='app name' optionValue='id' validate={required()} fullWidth={true} />
      </ReferenceInput>

      <Row>
        <FormDataConsumer>
          {({ formData }) => (
            <TextInput
              label='Name'
              source='tag key'
              validate={[
                required(),
                unique({
                  filter: {
                    application: formData.application,
                  },
                  message: uniqueIssueMessage,
                }),
              ]}
              size='large'
            />
          )}
        </FormDataConsumer>
        <TextInput label='Value' source='value' validate={required()} size='large' />
      </Row>
    </SimpleForm>
  );
};

export const FleetTagCreate: React.FC = () => (
  <Create title='Create Fleet Tag' redirect='list'>
    <FleetTagCreateForm />
  </Create>
);

// Shared by the edit page and the edit popup of the list.
const FleetTagEditForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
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
    <Row>
      <TextInput label='Name' source='tag key' validate={required()} size='large' />
      <TextInput label='Value' source='value' validate={required()} size='large' />
    </Row>
  </SimpleForm>
);

export const FleetTagEdit: React.FC = () => (
  <Edit title='Edit Fleet Tag'>
    <FleetTagEditForm />
  </Edit>
);

const fleetTag = {
  list: FleetTagList,
  create: FleetTagCreate,
  edit: FleetTagEdit,
};

export default fleetTag;
