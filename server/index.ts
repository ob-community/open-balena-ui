import express from 'express';
import dotenv from 'dotenv';
import { createServer } from 'node:http';
import { createApiRouter } from './routes/api';
import { createClientRouter } from './routes/clientHtml';
import { bootstrapGlobalAdminFromEnvironment } from './bootstrapGlobalAdmin';
import { createRemoteAccessBackend, type RemoteAccessBackend } from './remoteAccess';
import { attachUnavailableRemoteUpgrade } from './remoteAccess/unavailable';
import { createTrustedProxyPolicy } from './remoteAccess/clientAddress';
import { parseSshKeyType } from '../src/lib/sshKeyType';

dotenv.config();

// Shared by the legacy browser flow and the built-in gateway; an invalid value stops startup (fail closed).
const SSH_KEY_TYPE = parseSshKeyType(process.env.OPEN_BALENA_SSH_KEY_TYPE);

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = '0.0.0.0';
const CLIENT_DIR = 'dist/client';

const app = express();
app.set('trust proxy', createTrustedProxyPolicy(process.env.OPEN_BALENA_REMOTE_TRUSTED_PROXIES));
const server = createServer(app);
let remoteAccess: RemoteAccessBackend | undefined;

if (process.env.OPEN_BALENA_TUNNEL_URL) {
  try {
    remoteAccess = createRemoteAccessBackend();
    remoteAccess.attach(server);
  } catch (error) {
    console.error('Unable to configure built-in remote access:', error);
  }
}
if (!remoteAccess) {
  attachUnavailableRemoteUpgrade(server);
}
app.use(createApiRouter(remoteAccess?.router));
app.use(
  createClientRouter({ clientDir: CLIENT_DIR, remoteAccessEnabled: Boolean(remoteAccess), sshKeyType: SSH_KEY_TYPE }),
);

const start = async (): Promise<void> => {
  await bootstrapGlobalAdminFromEnvironment();
  server.listen(PORT, HOST, () => {
    console.log(`Running open-balena-ui on http://${HOST}:${PORT}`);
  });
};

let stopping = false;
const shutdown = async (): Promise<void> => {
  if (stopping) return;
  stopping = true;
  await remoteAccess?.shutdown();
  await new Promise<void>((resolve) => server.close(() => resolve()));
};

process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());

start().catch((error) => {
  console.error('Unable to start open-balena-ui:', error);
  process.exitCode = 1;
});
