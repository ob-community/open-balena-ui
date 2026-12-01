import * as React from 'react';
import {
  CreateBase,
  EditBase,
  ExportButton,
  SaveButton,
  Toolbar,
  TopToolbar,
  useNotify,
  useRecordContext,
  useRefresh,
  useResourceContext,
} from 'react-admin';
import { Box, Button, Dialog, DialogTitle, IconButton } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import EditIcon from '@mui/icons-material/Edit';

// Create / edit a record in a popup instead of navigating to the full create/edit page (like
// balenaCloud's variable dialogs). `form` is the resource's <SimpleForm> element; it gets a
// Close + Save toolbar. Saving closes the popup and refreshes the list behind it; X or Close
// discard the changes.

type Transform = (data: any) => any | Promise<any>;

const DialogToolbar: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Toolbar sx={{ justifyContent: 'flex-end', gap: 1, background: 'none' }}>
    <Button onClick={onClose}>Close</Button>
    <SaveButton />
  </Toolbar>
);

const FormDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => (
  <Dialog
    open={open}
    onClose={onClose}
    maxWidth='sm'
    fullWidth
    // dialogs inside datagrid rows must not trigger row clicks
    onClick={(event) => event.stopPropagation()}
  >
    <DialogTitle sx={{ display: 'flex', alignItems: 'center' }}>
      {title}
      <Box sx={{ flex: 1 }} />
      <IconButton aria-label='close' onClick={onClose}>
        <CloseIcon />
      </IconButton>
    </DialogTitle>
    {children}
  </Dialog>
);

const withDialogToolbar = (form: React.ReactElement, onClose: () => void) =>
  React.cloneElement(form as React.ReactElement<any>, { toolbar: <DialogToolbar onClose={onClose} /> });

const useAfterSave = (close: () => void, message: string, onSaved?: (data: any) => unknown) => {
  const notify = useNotify();
  const refresh = useRefresh();
  return async (data: any) => {
    await onSaved?.(data);
    close();
    notify(message, { type: 'info' });
    refresh();
  };
};

export const CreateDialogButton: React.FC<{
  /** defaults to the surrounding resource (e.g. the embedded list's resource) */
  resource?: string;
  /** prefilled values, e.g. { device: 3 } */
  record?: Record<string, unknown>;
  title: string;
  form: React.ReactElement;
  transform?: Transform;
  /** runs after a successful save, before the popup closes (e.g. create related records) */
  onSaved?: (data: any) => unknown;
  label?: string;
  /** button icon; null for a text-only button */
  icon?: React.ReactNode;
  variant?: 'text' | 'outlined' | 'contained';
}> = ({ resource, record, title, form, transform, onSaved, label = 'Create', icon, variant = 'text' }) => {
  const contextResource = useResourceContext();
  const [open, setOpen] = React.useState(false);
  const close = () => setOpen(false);
  const onSuccess = useAfterSave(close, 'Element created', onSaved);
  return (
    <>
      <Button
        size='small'
        variant={variant}
        startIcon={icon === undefined ? <AddIcon /> : icon}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </Button>
      <FormDialog open={open} onClose={close} title={title}>
        {open ? (
          <CreateBase
            resource={resource ?? contextResource}
            record={record}
            redirect={false}
            transform={transform}
            mutationOptions={{ onSuccess }}
          >
            {withDialogToolbar(form, close)}
          </CreateBase>
        ) : null}
      </FormDialog>
    </>
  );
};

export const EditDialogButton: React.FC<{
  resource?: string;
  title: string;
  form: React.ReactElement;
  transform?: Transform;
}> = ({ resource, title, form, transform }) => {
  const record = useRecordContext();
  const contextResource = useResourceContext();
  const [open, setOpen] = React.useState(false);
  const close = () => setOpen(false);
  const onSuccess = useAfterSave(close, 'Element updated');
  if (!record) return null;
  return (
    <>
      <Button
        size='small'
        variant='outlined'
        aria-label='edit'
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
        sx={{ minWidth: 0 }}
      >
        <EditIcon fontSize='small' />
      </Button>
      <FormDialog open={open} onClose={close} title={title}>
        {open ? (
          <EditBase
            resource={resource ?? contextResource}
            id={record.id}
            redirect={false}
            mutationMode='pessimistic'
            transform={transform}
            mutationOptions={{ onSuccess }}
          >
            {withDialogToolbar(form, close)}
          </EditBase>
        ) : null}
      </FormDialog>
    </>
  );
};

/** List toolbar for lists embedded in a detail page: create in a popup + export. */
export const DialogListActions: React.FC<React.ComponentProps<typeof CreateDialogButton>> = (props) => (
  <TopToolbar>
    <CreateDialogButton {...props} />
    <ExportButton />
  </TopToolbar>
);
