import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DataProviderContext, RecordContextProvider, defaultDataProvider } from 'react-admin';
import { MemoryRouter } from 'react-router-dom';

// The device module pulls in the terminal's stylesheet, which Node cannot load.
require.extensions['.css'] = () => undefined;
const { ReleaseField } = require('./device') as typeof import('./device');

const running = { 'id': 14, 'semver major': 3, 'semver minor': 0, 'semver patch': 14 };
const fleet = { 'id': 1, 'should be running-release': 13, 'should track latest release': false };

const renderChip = (seed: (client: QueryClient) => void): string => {
  const client = new QueryClient();
  client.setQueryData(['release', 'getMany', { ids: ['14'], meta: undefined }], [running]);
  seed(client);
  const device = { 'id': 3, 'is running-release': 14, 'belongs to-application': 1 };
  const html = renderToString(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(
          DataProviderContext.Provider,
          { value: defaultDataProvider },
          React.createElement(RecordContextProvider, {
            value: device,
            children: React.createElement(ReleaseField, { source: 'is running-release' }),
          }),
        ),
      ),
    ),
  );
  client.clear();
  return html;
};
const seedFleet = (client: QueryClient) =>
  client.setQueryData(['application', 'getOne', { id: '1', meta: undefined }], fleet);

test('the running release stays visible while the fleet is loading', () => {
  assert.match(
    renderChip(() => undefined),
    /3\.0\.14/,
  );
});

test('the running release stays visible while the target release is loading', () => {
  assert.match(renderChip(seedFleet), /3\.0\.14/);
});

test('the running release stays visible when the target release does not exist', () => {
  const html = renderChip((client) => {
    seedFleet(client);
    client.setQueryData(['release', 'getMany', { ids: ['13'], meta: undefined }], []);
  });
  assert.match(html, /3\.0\.14/);
});
