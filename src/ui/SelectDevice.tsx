import React from 'react';
import { AutocompleteInput, ReferenceInput } from 'react-admin';
import type { AutocompleteInputProps } from 'react-admin';

type SelectDeviceProps = AutocompleteInputProps & { source: string };

export const SelectDevice: React.FC<SelectDeviceProps> = ({ source, ...props }) => (
  <ReferenceInput source={source} reference='device' perPage={25} sort={{ field: 'device name', order: 'ASC' }}>
    <AutocompleteInput
      optionText='device name'
      optionValue='id'
      filterToQuery={(searchText) => ({ 'device name@ilike': searchText })}
      sx={{ mt: '8px', mb: '4px' }}
      {...props}
    />
  </ReferenceInput>
);

export default SelectDevice;
