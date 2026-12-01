import { Box, Card, useTheme } from '@mui/material';
import { alpha } from '@mui/material/styles';
import React from 'react';
import { TabbedShowLayout, Title, useRecordContext } from 'react-admin';
import DeviceConnect from '../../ui/DeviceConnect';
import DeviceLogs from '../../ui/DeviceLogs';
import DeviceServices from '../../ui/DeviceServices';
import ControlsWidget from './controlsWidget';
import UsageWidget from './usageWidget';
import ConfigVarsWidget from './configVarsWidget';
import EnvVarsWidget from './envVarsWidget';
import ServiceVarsWidget from './serviceVarsWidget';
import TagsWidget from './tagsWidget';
import DeviceConnectButton from '../../ui/DeviceConnectButton';
import { OpenInFull } from '@mui/icons-material';
import SummaryWidget from './summaryWidget';
import environment from '../../lib/reactAppEnv';
import { DeviceLogSelectionProvider } from '../../ui/DeviceLogSelection';

// full-width card for the content of a non-summary tab
const TabCard: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Card sx={{ padding: '15px', margin: '7.5px' }}>{children}</Card>
);

const DashboardLayout: React.FC = () => {
  const record = useRecordContext();
  const theme = useTheme();

  if (!record) {
    return null;
  }

  return (
    <DeviceLogSelectionProvider key={record.id} deviceId={record.id}>
      <Title title='/' />
      {/* Tabs for the whole device view (routed like before: .../show, .../show/1, ...). Summary is
          the full dashboard; the other tabs show only their list, full width. */}
      <TabbedShowLayout
        sx={{
          'p': 0,
          '& > .MuiTabs-root, & .RaTabbedShowLayout-tabs': {
            mx: '7.5px',
            px: '15px',
            backgroundColor: 'background.paper',
            borderRadius: '4px',
            boxShadow: 1,
          },
          '& .RaTabbedShowLayout-content': { p: 0 },
        }}
      >
        <TabbedShowLayout.Tab label='Summary'>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: '2 1 600px', margin: '7.5px', minWidth: 0 }}>
              <Card style={{ padding: '15px' }}>
                <ControlsWidget />
              </Card>

              <Card sx={{ padding: '15px', marginTop: '15px' }}>
                <SummaryWidget />
              </Card>

              <Card sx={{ padding: '15px', marginTop: '15px' }}>
                <DeviceServices device={record} showLogSelection />
              </Card>
            </div>

            <div style={{ flex: '3 1 550px', margin: '7.5px', minWidth: 0 }}>
              <Card sx={{ padding: '15px' }}>
                <UsageWidget />
              </Card>

              <Card sx={{ padding: 0, marginTop: '15px' }}>
                <DeviceLogs />
              </Card>

              <Card sx={{ padding: 0, marginTop: '15px', position: 'relative' }}>
                {!!environment.REACT_APP_OPEN_BALENA_REMOTE_URL && (
                  <DeviceConnectButton
                    size='small'
                    sx={{
                      'width': 32,
                      'height': 32,
                      'minWidth': 32,
                      'padding': 0,
                      'display': 'inline-flex',
                      'alignItems': 'center',
                      'justifyContent': 'center',
                      'gap': 0,
                      'borderRadius': '6px',
                      'position': 'absolute',
                      'top': 10,
                      'right': 15,
                      'color':
                        theme.palette.mode === 'dark'
                          ? alpha(theme.palette.common.white, 0.9)
                          : theme.palette.text.secondary,
                      'backgroundColor':
                        theme.palette.mode === 'dark'
                          ? alpha(theme.palette.common.white, 0.14)
                          : theme.palette.background.paper,
                      'border': 'none',
                      'boxShadow': 'none',
                      '&:hover': {
                        backgroundColor:
                          theme.palette.mode === 'dark'
                            ? alpha(theme.palette.common.white, 0.22)
                            : alpha(theme.palette.background.paper, 0.9),
                        boxShadow: 'none',
                      },
                      '& .MuiButton-startIcon': {
                        margin: 0,
                      },
                    }}
                    connectIcon={<OpenInFull fontSize='small' />}
                    connectIconTooltip='Open Fullscreen View'
                  />
                )}
                <DeviceConnect />
              </Card>
            </div>
          </Box>
        </TabbedShowLayout.Tab>
        <TabbedShowLayout.Tab label='Config Vars'>
          <TabCard>
            <ConfigVarsWidget />
          </TabCard>
        </TabbedShowLayout.Tab>
        <TabbedShowLayout.Tab label='Env Vars'>
          <TabCard>
            <EnvVarsWidget />
          </TabCard>
        </TabbedShowLayout.Tab>
        <TabbedShowLayout.Tab label='Service Vars'>
          <TabCard>
            <ServiceVarsWidget />
          </TabCard>
        </TabbedShowLayout.Tab>
        <TabbedShowLayout.Tab label='Tags'>
          <TabCard>
            <TagsWidget />
          </TabCard>
        </TabbedShowLayout.Tab>
      </TabbedShowLayout>
    </DeviceLogSelectionProvider>
  );
};

export default DashboardLayout;
