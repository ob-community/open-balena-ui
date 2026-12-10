import * as React from 'react';
import {
  Create,
  Datagrid,
  DeleteButton,
  Edit,
  EditButton,
  SearchInput,
  SimpleForm,
  TextField,
  TextInput,
  Toolbar,
  required,
} from 'react-admin';
import List from '../ui/AppList';
import { useModifyRole } from '../lib/role';
import ManagePermissions from '../ui/ManagePermissions';

const searchFilters = [<SearchInput key='search' source='name@ilike' alwaysOn />];

export const RoleList: React.FC = () => {
  return (
    <List filters={searchFilters}>
      <Datagrid size='medium' rowClick={false}>
        <TextField source='name' />
        <Toolbar>
          <EditButton label='' size='small' variant='outlined' />
          <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

export const RoleCreate: React.FC = () => (
  <Create title='Create Role'>
    <SimpleForm>
      <TextInput source='name' validate={required()} size='large' fullWidth={true} />
    </SimpleForm>
  </Create>
);

export const RoleEdit: React.FC = () => {
  const modifyRole = useModifyRole();

  return (
    <Edit
      title='Edit Role'
      transform={modifyRole}
      sx={{
        '> div > div': {
          maxWidth: '900px !important',
        },
      }}
    >
      <SimpleForm toolbar={<Toolbar />}>
        <TextInput source='name' validate={required()} size='large' fullWidth={true} />

        <ManagePermissions source='permissionArray' reference='role-has-permission' target='role' />

        <br />
      </SimpleForm>
    </Edit>
  );
};

const role = {
  list: RoleList,
  create: RoleCreate,
  edit: RoleEdit,
};

export default role;
