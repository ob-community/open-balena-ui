import * as React from 'react';
import {
  BulkDeleteButton,
  CreateButton,
  ExportButton,
  FilterButton,
  List as RaList,
  TopToolbar,
  useListContext,
  useResourceDefinition,
  type ListProps,
} from 'react-admin';
import { Box, Button, Divider, Popover, Typography } from '@mui/material';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';

// List toolbar: "Save Filters" (react-admin's FilterButton; all our filters are alwaysOn, so it only
// offers saved queries) and one "Actions" dropdown holding everything else: the list's own actions
// (create, export, ...) and the actions for the selected rows (delete, device updates, ...), which
// stay disabled while nothing is selected. react-admin's bulk actions bar (a grey overlay that
// slides over the toolbar) is hidden; the Datagrid keeps its `bulkActionButtons` only so that it
// renders the checkboxes.

const flatten = (children: React.ReactNode): React.ReactNode[] =>
  React.Children.toArray(children).flatMap((child) =>
    React.isValidElement(child) && child.type === React.Fragment
      ? flatten((child.props as { children?: React.ReactNode }).children)
      : [child],
  );

/** The given bulk action buttons, disabled without a selection. */
const SelectionActions: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { selectedIds = [] } = useListContext();
  const count = selectedIds.length;
  return (
    <>
      {flatten(children).map((child) =>
        React.isValidElement<{ disabled?: boolean }>(child)
          ? React.cloneElement(child, { disabled: count === 0 || Boolean(child.props.disabled) })
          : child,
      )}
    </>
  );
};

/** react-admin's default list actions without the filter button: create (if any) and export. */
const DefaultActions: React.FC = () => {
  const { hasCreate } = useResourceDefinition();
  const { exporter } = useListContext();
  return (
    <>
      {hasCreate ? <CreateButton /> : null}
      {exporter !== false ? <ExportButton /> : null}
    </>
  );
};

const SelectionInfo: React.FC = () => {
  const { selectedIds = [], onUnselectItems } = useListContext();
  if (selectedIds.length === 0) return null;
  return (
    <>
      <Typography variant='body2' color='text.secondary' sx={{ whiteSpace: 'nowrap' }}>
        {selectedIds.length} selected
      </Typography>
      <Button size='small' onClick={() => onUnselectItems()}>
        Clear
      </Button>
    </>
  );
};

// The menu content stays mounted while closed (keepMounted): buttons like "Create" own the dialog
// they open, which must survive the menu closing. A Popover with plain buttons rather than a MUI
// Menu, because MenuList's type-ahead would catch keystrokes typed into those dialogs.
const ActionsMenu: React.FC<{ base: React.ReactNode; bulk: React.ReactNode }> = ({ base, bulk }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);
  return (
    <>
      <Button size='small' endIcon={<ArrowDropDownIcon />} onClick={(event) => setAnchor(event.currentTarget)}>
        Actions
      </Button>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={close}
        keepMounted
        disableRestoreFocus
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box
          // a click on any action closes the menu (clicks inside its dialogs bubble here too, harmless)
          onClick={close}
          sx={{
            'display': 'flex',
            'flexDirection': 'column',
            'alignItems': 'stretch',
            'py': 0.5,
            'minWidth': 200,
            // the lists' own actions come wrapped in a TopToolbar: flatten it into this column
            '& .MuiToolbar-root': { display: 'contents' },
            '& .MuiButton-root': {
              justifyContent: 'flex-start',
              borderRadius: 0,
              border: 'none',
              px: 2,
              py: 0.75,
              whiteSpace: 'nowrap',
            },
          }}
        >
          {base}
          {base && bulk ? <Divider sx={{ my: 0.5 }} /> : null}
          {bulk ? <SelectionActions>{bulk}</SelectionActions> : null}
        </Box>
      </Popover>
    </>
  );
};

// FilterButton's own label is "Add filter"; our filters are all alwaysOn, so it only saves queries.
const saveFiltersSx = {
  '& .add-filter': {
    'fontSize': 0,
    '& .MuiButton-startIcon': {
      '& svg': { display: 'none' },
      '&::before': {
        content: '""',
        display: 'block',
        width: '18px',
        height: '18px',
        mask: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z'/%3E%3C/svg%3E")`,
        maskSize: 'contain',
        backgroundColor: 'currentColor',
      },
    },
    '&::after': { content: '"Save Filters"', fontSize: '0.8125rem' },
  },
};

export interface AppListProps extends ListProps {
  /**
   * Actions for the selected rows. Default: react-admin's bulk delete. `false` for lists without
   * row selection (Datagrid `bulkActionButtons={false}`).
   */
  bulkActions?: React.ReactNode | false;
}

export const List: React.FC<AppListProps> = ({ actions, bulkActions, sx, ...props }) => {
  const bulk = bulkActions === undefined ? <BulkDeleteButton label='Delete' /> : bulkActions;
  const base = actions === undefined ? <DefaultActions /> : actions;
  const hasMenu = Boolean(base) || bulk !== false;
  const toolbar = (
    <TopToolbar sx={{ alignItems: 'center', ...saveFiltersSx }}>
      {bulk !== false ? <SelectionInfo /> : null}
      {props.filters ? <FilterButton /> : null}
      {hasMenu ? <ActionsMenu base={base || null} bulk={bulk || null} /> : null}
    </TopToolbar>
  );
  return (
    <RaList
      {...props}
      actions={toolbar}
      sx={[{ '& .RaBulkActionsToolbar-toolbar': { display: 'none' } }, ...(Array.isArray(sx) ? sx : [sx])]}
    />
  );
};

export default List;
