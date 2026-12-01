import * as React from 'react';
import { AutocompleteInput, ReferenceInput } from 'react-admin';
import versions from '../versions';
import environment from '../lib/reactAppEnv';

const applicationClass = versions.optionalField('applicationIsOfClass', environment.REACT_APP_OPEN_BALENA_API_VERSION);

// Only real fleets (not the balena_os host-OS / Supervisor apps), like the device list's fleet filter.
export const fleetOptionsFilter = (): Record<string, unknown> =>
  applicationClass ? { [applicationClass]: 'fleet' } : {};

interface FleetFilterInputProps {
  /**
   * List filter key that holds the fleet id. Default `application` (fleet config/env vars, fleet
   * tags); the device list uses `belongs to-application@eq`, the key of its structured filter, so
   * both stay in sync.
   */
  source?: string;
  alwaysOn?: boolean;
}

/**
 * Compact list filter "Fleet", styled like react-admin's SearchInput (no label, placeholder, small).
 * Use it in a List's `filters` array next to the search input:
 *   const filters = [<SearchInput ... alwaysOn />, <FleetFilterInput key='fleet' alwaysOn />];
 * The selection lives in the list's URL filter, so links can pre-fill it.
 */
export const FleetFilterInput: React.FC<FleetFilterInputProps> = ({ source = 'application' }) => (
  <ReferenceInput
    source={source}
    reference='application'
    filter={fleetOptionsFilter()}
    sort={{ field: 'app name', order: 'ASC' }}
    perPage={1000}
  >
    <AutocompleteInput
      label={false}
      helperText={false}
      optionText='app name'
      size='small'
      filterToQuery={(searchText) => (searchText ? { 'app name@ilike': searchText } : {})}
      TextFieldProps={{ placeholder: 'Fleet', hiddenLabel: true }}
      sx={{ mt: 0, minWidth: 240 }}
    />
  </ReferenceInput>
);

export default FleetFilterInput;
