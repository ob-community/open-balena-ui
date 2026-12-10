import * as React from 'react';
import {
  Create,
  Datagrid,
  DeleteButton,
  Edit,
  EditButton,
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
} from 'react-admin';
import List from '../ui/AppList';
import CopyChip from '../ui/CopyChip';
import Row from '../ui/Row';
import SemVerChip, { getSemver } from '../ui/SemVerChip';

const searchFilters = [<SearchInput key='search' source='#tag key,value@ilike' alwaysOn />];

export const ReleaseTagList: React.FC = () => {
  return (
    <List filters={searchFilters} title='Release Tags'>
      <Datagrid size='medium' rowClick={false}>
        <ReferenceField label='Fleet' source='release' reference='release' link={false}>
          <ReferenceField
            source='belongs to-application'
            reference='application'
            link={(record, reference) => `/${reference}/${record.id}`}
          >
            <TextField source='app name' />
          </ReferenceField>
        </ReferenceField>

        <ReferenceField label='Release Rev.' source='release' reference='release'>
          <SemVerChip />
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

        <Toolbar>
          <EditButton label='' size='small' variant='outlined' />
          <DeleteButton mutationMode='optimistic' label='' size='small' variant='outlined' />
        </Toolbar>
      </Datagrid>
    </List>
  );
};

export const ReleaseTagCreate: React.FC = () => {
  const processCreate = async (data) => {
    delete data.application;
    return data;
  };

  return (
    <Create title='Create Release Tag' redirect='list' transform={processCreate}>
      <SimpleForm>
        <Row>
          <ReferenceInput
            label='Fleet'
            source='application'
            reference='application'
            target='id'
            perPage={1000}
            sort={{ field: 'app name', order: 'ASC' }}
          >
            <SelectInput optionText='app name' optionValue='id' validate={required()} />
          </ReferenceInput>

          <FormDataConsumer>
            {({ formData, ...rest }) =>
              formData['application'] && (
                <ReferenceInput
                  label='Release'
                  source='release'
                  reference='release'
                  target='id'
                  filter={{ 'belongs to-application': formData.application }}
                  perPage={1000}
                  sort={{ field: 'revision', order: 'ASC' }}
                >
                  <SelectInput optionText={(o) => getSemver(o)} optionValue='id' validate={required()} />
                </ReferenceInput>
              )
            }
          </FormDataConsumer>
        </Row>

        <Row>
          <TextInput label='Name' source='tag key' validate={required()} size='large' />
          <TextInput label='Value' source='value' validate={required()} size='large' />
        </Row>
      </SimpleForm>
    </Create>
  );
};

export const ReleaseTagEdit: React.FC = () => (
  <Edit title='Edit Release Tag'>
    <SimpleForm>
      <Row>
        <ReferenceInput
          label='Fleet'
          source='application'
          reference='application'
          target='id'
          perPage={1000}
          sort={{ field: 'app name', order: 'ASC' }}
        >
          <SelectInput optionText='app name' optionValue='id' validate={required()} />
        </ReferenceInput>

        <FormDataConsumer>
          {({ formData, ...rest }) =>
            formData['application'] && (
              <ReferenceInput
                label='Release'
                source='release'
                reference='release'
                target='id'
                filter={{ 'belongs to-application': formData.application }}
                perPage={1000}
                sort={{ field: 'revision', order: 'ASC' }}
              >
                <SelectInput optionText={(o) => getSemver(o)} optionValue='id' validate={required()} />
              </ReferenceInput>
            )
          }
        </FormDataConsumer>
      </Row>

      <Row>
        <TextInput label='Name' source='tag key' validate={required()} size='large' />
        <TextInput label='Value' source='value' validate={required()} size='large' />
      </Row>
    </SimpleForm>
  </Edit>
);

const releaseTag = {
  list: ReleaseTagList,
  create: ReleaseTagCreate,
  edit: ReleaseTagEdit,
};

export default releaseTag;
