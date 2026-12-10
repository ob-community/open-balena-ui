import { Alert, Chip, TextField as MuiTextField } from '@mui/material';
import * as React from 'react';
import {
  Create,
  DataProviderContext,
  Datagrid,
  Edit,
  EditButton,
  FormDataConsumer,
  FunctionField,
  ReferenceField,
  ReferenceInput,
  ReferenceManyField,
  SaveButton,
  SearchInput,
  SelectInput,
  SimpleForm,
  SingleFieldList,
  TextField,
  TextInput,
  Toolbar,
  useRecordContext,
  useListContext,
  useUnique,
  required,
} from 'react-admin';
import List from '../ui/AppList';
import { useCreateApiKey, useModifyApiKey } from '../lib/apiKey';
import ActorFilter from '../ui/ActorFilter';
import CopyChip from '../ui/CopyChip';
import DeleteApiKeyButton from '../ui/DeleteApiKeyButton';
import ManagePermissions from '../ui/ManagePermissions';
import ManageRoles from '../ui/ManageRoles';
import Row from '../ui/Row';
import { useAdminAccessContext } from '../hooks/useAdminAccessContext';

import type { Identifier, RaRecord } from 'react-admin';

interface ActorFieldProps {
  record: RaRecord<Identifier>;
  label?: string;
  link?: boolean;
}

interface ActorRecord {
  actorName?: string;
  actorType?: string;
  actorLink?: string;
}

const ActorField: React.FC<ActorFieldProps> = ({ record, link = true }) => {
  const dataProvider = React.useContext(DataProviderContext);
  const [actorRecord, setActorRecord] = React.useState<ActorRecord>({});

  React.useEffect(() => {
    const fetchActorData = async () => {
      if (!dataProvider) {
        return;
      }

      const actorLookups = [
        { resource: 'user', field: 'actor' },
        { resource: 'device', field: 'actor' },
        { resource: 'application', field: 'actor' },
      ] as const;

      await Promise.all(
        actorLookups.map(async (lookup) => {
          const result = await dataProvider.getList(lookup.resource, {
            pagination: { page: 1, perPage: 1000 },
            sort: { field: 'id', order: 'ASC' },
            filter: { [lookup.field]: record['is of-actor'] },
          });

          if (result.data.length > 0) {
            const [{ username, id, ['app name']: appName, ['device name']: deviceName }] = result.data as Array<
              Record<string, any>
            >;
            const actorName = username ?? appName ?? deviceName ?? 'Unknown';
            const actorType = username ? 'User' : appName ? 'Fleet' : 'Device';
            const actorRecordType = username ? 'user' : appName ? 'application' : 'device';
            const actorLink = `/#/${actorRecordType}/${id}`;

            setActorRecord({
              actorName,
              actorType,
              actorLink,
            });
          }
        }),
      );
    };

    fetchActorData();
  }, [dataProvider, record]);

  const generateLabel = (): string => {
    const { actorType, actorName } = actorRecord;
    if (actorType && actorName) {
      return `${actorType}: ${actorName}`;
    }
    return 'Unassigned';
  };

  return link ? (
    <Chip label={generateLabel()} href={actorRecord.actorLink} component='a' clickable />
  ) : (
    <Chip label={generateLabel()} />
  );
};

const apiKeyFilters = [<SearchInput key='search' source='name@ilike' alwaysOn />, <ActorFilter key='actor' alwaysOn />];

const CustomBulkActionButtons: React.FC<{ disabled?: boolean }> = (props) => {
  const { selectedIds } = useListContext();
  return (
    <DeleteApiKeyButton variant='outlined' size='small' selectedIds={selectedIds} {...props}>
      Delete
    </DeleteApiKeyButton>
  );
};

const ApiKeyActions: React.FC<{ manageableIds: Set<number> }> = ({ manageableIds }) => {
  const record = useRecordContext<RaRecord<Identifier>>();
  const recordId = Number(record?.id);
  if (!record || !Number.isInteger(recordId) || !manageableIds.has(recordId)) {
    return null;
  }

  return (
    <Toolbar style={{ minHeight: 0, minWidth: 0, padding: 0, margin: 0, background: 0, textAlign: 'center' }}>
      <EditButton label='' size='small' variant='outlined' />
      <DeleteApiKeyButton size='small' variant='outlined' />
    </Toolbar>
  );
};

const ActorFieldWrapper: React.FC<Omit<ActorFieldProps, 'record'>> = (props) => {
  const record = useRecordContext<RaRecord<Identifier>>();
  if (!record) {
    return null;
  }
  return <ActorField {...props} record={record} />;
};

export const ApiKeyList: React.FC = () => {
  const { context } = useAdminAccessContext();
  const canAccessGlobalResources = context != null && (!context.enforcementEnabled || context.globalAdmin);
  const canEditActors =
    context != null && (!context.enforcementEnabled || context.globalAdmin || context.organizationAdmin);
  const manageableApiKeyIds = React.useMemo(
    () => new Set(context?.manageableApiKeyIds ?? []),
    [context?.manageableApiKeyIds],
  );

  return (
    <List
      filters={apiKeyFilters}
      sx={{ '& .RaList-actions': { marginBottom: 2 } }}
      bulkActions={<CustomBulkActionButtons />}
    >
      <Datagrid
        size='medium'
        rowClick={false}
        isRowSelectable={(record) => manageableApiKeyIds.has(Number(record.id))}
        bulkActionButtons={<CustomBulkActionButtons />}
      >
        <FunctionField
          label='API Key'
          render={(record) =>
            record.key ? <CopyChip title={record.key} label={record.key.slice(0, 10) + '...'} /> : <span>Hidden</span>
          }
        />

        <TextField label='Name' source='name' />
        <ActorFieldWrapper label='Assigned To' link={canEditActors} />

        <ReferenceManyField label='Roles' source='id' reference='api key-has-role' target='api key'>
          <SingleFieldList linkType={false}>
            <ReferenceField source='role' reference='role' link={canAccessGlobalResources ? undefined : false}>
              <TextField source='name' />
            </ReferenceField>
          </SingleFieldList>
        </ReferenceManyField>

        <ApiKeyActions manageableIds={manageableApiKeyIds} />
      </Datagrid>
    </List>
  );
};

export const ApiKeyCreate: React.FC = (props) => {
  const createApiKey = useCreateApiKey();
  const unique = useUnique();
  const { context: accessContext, error, isPending } = useAdminAccessContext();
  if (isPending) return null;
  if (!accessContext?.ownActorId) {
    return <Alert severity='error'>{error?.message ?? 'The authenticated user does not have an actor.'}</Alert>;
  }
  const canManageResourceKeys =
    !accessContext.enforcementEnabled || accessContext.globalAdmin || accessContext.organizationAdmin;
  const transform = (data: Record<string, unknown>) =>
    createApiKey({
      ...data,
      ...(!canManageResourceKeys ? { userActor: accessContext.ownActorId } : {}),
    });

  return (
    <Create {...props} transform={transform}>
      <SimpleForm defaultValues={!canManageResourceKeys ? { userActor: accessContext.ownActorId } : undefined}>
        <Row>
          {' '}
          <TextInput source='name' size='large' validate={[required(), unique()]} />
          <TextInput source='description' size='large' />
        </Row>

        <Row>
          {canManageResourceKeys ? (
            <FormDataConsumer>
              {({ formData, ...rest }) => {
                const disable = !!formData.deviceActor || !!formData.fleetActor;
                return (
                  <SelectInput
                    source='userActor'
                    label='My Account'
                    choices={[
                      {
                        id: accessContext.ownActorId,
                        name: accessContext.username ?? `User ${accessContext.userId}`,
                      },
                    ]}
                    optionText='name'
                    optionValue='id'
                    resettable
                    disabled={disable}
                    {...rest}
                  />
                );
              }}
            </FormDataConsumer>
          ) : (
            <MuiTextField
              label='My Account'
              value={accessContext.username ?? `User ${accessContext.userId}`}
              disabled
              fullWidth
            />
          )}

          {canManageResourceKeys ? (
            <>
              <FormDataConsumer>
                {({ formData, ...rest }) => {
                  const disable = !!formData.userActor || !!formData.fleetActor;
                  return (
                    <ReferenceInput source='deviceActor' reference='device' {...rest}>
                      <SelectInput optionText='device name' optionValue='actor' resettable disabled={disable} />
                    </ReferenceInput>
                  );
                }}
              </FormDataConsumer>

              <FormDataConsumer>
                {({ formData, ...rest }) => {
                  const disable = !!formData.userActor || !!formData.deviceActor;
                  return (
                    <ReferenceInput source='fleetActor' reference='application' {...rest}>
                      <SelectInput optionText='app name' optionValue='actor' resettable disabled={disable} />
                    </ReferenceInput>
                  );
                }}
              </FormDataConsumer>
            </>
          ) : null}
        </Row>
      </SimpleForm>
    </Create>
  );
};

const CustomToolbar = (props) => {
  const { alwaysEnableSaveButton = false, ...rest } = props;
  return (
    <Toolbar {...rest} style={{ justifyContent: 'space-between', marginTop: '40px' }}>
      <SaveButton alwaysEnable={alwaysEnableSaveButton} sx={{ flex: 1 }} />
      <DeleteApiKeyButton sx={{ flex: 0.3, marginLeft: '40px' }}> Delete </DeleteApiKeyButton>
    </Toolbar>
  );
};

export const ApiKeyEdit: React.FC = () => {
  const modifyApiKey = useModifyApiKey();
  const { context: accessContext, isPending } = useAdminAccessContext();
  if (isPending || !accessContext) return null;
  const canManagePrivileges = !accessContext.enforcementEnabled || accessContext.globalAdmin;

  return (
    <Edit
      title='Edit API Key'
      transform={modifyApiKey}
      sx={{
        '> div > div': {
          maxWidth: '900px !important',
        },
      }}
    >
      <SimpleForm toolbar={<CustomToolbar />}>
        <Row>
          <TextInput source='name' size='large' validate={required()} />
          <TextInput source='description' size='large' />
        </Row>

        {canManagePrivileges ? (
          <>
            <ManagePermissions source='permissionArray' reference='api key-has-permission' target='api key' />
            <ManageRoles source='roleArray' reference='api key-has-role' target='api key' />
          </>
        ) : null}
      </SimpleForm>
    </Edit>
  );
};

const apiKey = {
  list: ApiKeyList,
  create: ApiKeyCreate,
  edit: ApiKeyEdit,
};

export default apiKey;
