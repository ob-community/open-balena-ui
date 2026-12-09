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
import type { ListProps } from 'react-admin';
import CopyChip from '../ui/CopyChip';
import Row from '../ui/Row';
import { useReturnTo } from '../ui/returnTo';
import { DialogListActions, EditDialogButton } from '../ui/FormDialog';

const searchFilters = [<SearchInput key='search' source='#tag key,value,device/device name@ilike' alwaysOn />];

export const DeviceTagList = () => {
  let listProps: Partial<ListProps> = {
    title: 'Device Tags',
  };

  try {
    const showContext = useShowContext();
    if (showContext?.record?.id != null) {
      listProps = {
        ...listProps,
        resource: 'device tag',
        filter: { device: showContext.record.id },
        actions: (
          <DialogListActions
            title='Create Device Tag'
            record={{ device: showContext.record.id }}
            form={<DeviceTagForm />}
          />
        ),
        // keep the toolbar (create button with the device prefilled) when the device has none yet;
        // react-admin's empty page has its own create button without that state
        empty: false,
      };
    }
  } catch (error) {}

  return (
    <List
      filters={searchFilters}
      actions={<DialogListActions title='Create Device Tag' form={<DeviceTagForm />} />}
      {...listProps}
    >
      <Datagrid size='medium' rowClick={false}>
        <ReferenceField label='Device' source='device' reference='device'>
          <TextField source='device name' />
        </ReferenceField>

        <TextField label='Name' source='tag key' />

        <FunctionField
          label='Value'
          render={(record: { value?: string }) => {
            const value = record.value ?? '';
            const truncated = value.length > 40 ? `${value.slice(0, 40)}...` : value;

            return <CopyChip title={value} label={truncated} />;
          }}
        />

        <Toolbar>
          <EditDialogButton title='Edit Device Tag' form={<DeviceTagForm />} />
          <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' redirect={false} />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

// Shared by the create/edit pages and the popups on the device page.
const DeviceTagForm: React.FC<Omit<SimpleFormProps, 'children'>> = (props) => (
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

    <Row>
      <TextInput label='Name' source='tag key' validate={required()} size='large' />
      <TextInput label='Value' source='value' validate={required()} size='large' />
    </Row>
  </SimpleForm>
);

export const DeviceTagCreate: React.FC = () => (
  <Create title='Create Device Tag' redirect={useReturnTo()}>
    <DeviceTagForm />
  </Create>
);

export const DeviceTagEdit: React.FC = () => (
  <Edit redirect={useReturnTo()} title='Edit Device Tag'>
    <DeviceTagForm />
  </Edit>
);

const deviceTag = {
  list: DeviceTagList,
  create: DeviceTagCreate,
  edit: DeviceTagEdit,
};

export default deviceTag;
