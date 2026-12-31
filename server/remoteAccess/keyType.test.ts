import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import test, { type TestContext } from 'node:test';
import { Server, utils as sshUtils, type ParsedKey } from 'ssh2';
import type { SshKeyType } from '../../src/lib/sshKeyType';
import { loadRemoteAccessConfig } from './config';
import { generateEcdsaP256SshKey, generateEd25519SshKey, generateSshKey, UserSshKeyManager } from './keys';
import { connectSsh, fingerprint, OperationQuota, openShell, openSftp } from './ssh';

const baseEnvironment = {
  OPEN_BALENA_TUNNEL_URL: 'http://127.0.0.1:1',
  OPEN_BALENA_POSTGREST_URL: 'http://postgrest.example.test',
  REACT_APP_OPEN_BALENA_API_URL: 'https://api.example.test',
};

const parseOne = (text: string): ParsedKey => {
  const parsed = sshUtils.parseKey(text);
  if (parsed instanceof Error || Array.isArray(parsed)) throw new Error('Expected exactly one parseable SSH key.');
  return parsed;
};

const publicBlob = (publicKey: string): Buffer => Buffer.from(publicKey.split(' ')[1], 'base64');

const sshStrings = (blob: Buffer): Buffer[] => {
  const fields: Buffer[] = [];
  for (let offset = 0; offset < blob.length;) {
    const length = blob.readUInt32BE(offset);
    fields.push(blob.subarray(offset + 4, offset + 4 + length));
    offset += 4 + length;
  }
  return fields;
};

test('OPEN_BALENA_SSH_KEY_TYPE defaults to ed25519, accepts only the allowlist and fails closed', () => {
  assert.equal(loadRemoteAccessConfig(baseEnvironment).sshKeyType, 'ed25519');
  assert.equal(
    loadRemoteAccessConfig({ ...baseEnvironment, OPEN_BALENA_SSH_KEY_TYPE: 'ed25519' }).sshKeyType,
    'ed25519',
  );
  assert.equal(loadRemoteAccessConfig({ ...baseEnvironment, OPEN_BALENA_SSH_KEY_TYPE: 'ecdsa' }).sshKeyType, 'ecdsa');
  for (const invalid of ['', 'ECDSA', ' ecdsa', 'rsa', 'ssh-ed25519', 'ecdsa-sha2-nistp256', 'dsa']) {
    assert.throws(
      () => loadRemoteAccessConfig({ ...baseEnvironment, OPEN_BALENA_SSH_KEY_TYPE: invalid }),
      /OPEN_BALENA_SSH_KEY_TYPE must be one of: ed25519, ecdsa\./,
    );
  }
});

test('Ed25519 generation is unchanged and ECDSA generation yields fresh, matching P-256 keys readable by ssh2', () => {
  const ed25519 = generateSshKey('ed25519');
  assert.match(ed25519.publicKey, /^ssh-ed25519 \S+ open-balena-ui$/);
  assert.equal(parseOne(ed25519.privateKey).type, 'ssh-ed25519');
  assert.match(generateEd25519SshKey().publicKey, /^ssh-ed25519 /);

  const first = generateSshKey('ecdsa');
  const second = generateEcdsaP256SshKey();
  for (const key of [first, second]) {
    assert.match(key.publicKey, /^ecdsa-sha2-nistp256 \S+ open-balena-ui$/);
    assert.match(key.privateKey, /^-----BEGIN OPENSSH PRIVATE KEY-----\n/);
    const [algorithm, curve, point] = sshStrings(publicBlob(key.publicKey));
    assert.equal(algorithm.toString(), 'ecdsa-sha2-nistp256');
    assert.equal(curve.toString(), 'nistp256');
    assert.equal(point.length, 65);
    assert.equal(point[0], 0x04);
    const privateKey = parseOne(key.privateKey);
    assert.equal(privateKey.type, 'ecdsa-sha2-nistp256');
    assert.deepEqual(privateKey.getPublicSSH(), publicBlob(key.publicKey));
    const payload = Buffer.from('ECDSA public-key authentication regression test');
    const signature = privateKey.sign(payload);
    if (!Buffer.isBuffer(signature)) throw new Error('Expected an ECDSA signature.');
    assert.equal(parseOne(key.publicKey).verify(payload, signature), true);
  }
  assert.notEqual(first.publicKey, second.publicKey);
  assert.notEqual(first.privateKey, second.privateKey);
});

const mockKeyStore = (t: TestContext) => {
  const registered: string[] = [];
  let deletes = 0;
  t.mock.method(globalThis, 'fetch', async (_input: string | URL | Request, options?: RequestInit) => {
    if (options?.method === 'POST') {
      registered.push(JSON.parse(String(options.body))['public key'] as string);
      return Response.json([{ id: registered.length }]);
    }
    if (options?.method === 'DELETE') {
      deletes++;
      return new Response(null, { status: 204 });
    }
    return Response.json([]);
  });
  return {
    registered,
    get deletes() {
      return deletes;
    },
  };
};

test('the key manager registers the configured algorithm and leases its matching private key', async (t) => {
  const store = mockKeyStore(t);
  const identity = { userId: 7, username: 'alice', token: 'test-token' };
  const defaults = new UserSshKeyManager('https://db.example.test', 10);
  const ecdsa = new UserSshKeyManager('https://db.example.test', 10, 100, 'ecdsa');
  t.after(async () => {
    await defaults.shutdown();
    await ecdsa.shutdown();
  });

  const defaultLease = await defaults.acquire(identity);
  assert.match(store.registered[0], /^ssh-ed25519 /);
  assert.deepEqual(parseOne(defaultLease.privateKey).getPublicSSH(), publicBlob(store.registered[0]));

  const first = await ecdsa.acquire(identity);
  const reused = await ecdsa.acquire(identity);
  assert.equal(store.registered.length, 2, 'concurrent leases share one registered key');
  assert.match(store.registered[1], /^ecdsa-sha2-nistp256 /);
  assert.equal(first.privateKey, reused.privateKey);
  assert.deepEqual(parseOne(first.privateKey).getPublicSSH(), publicBlob(store.registered[1]));
  first.release();
  reused.release();
  defaultLease.release();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(store.deletes, 2, 'idle keys are still deleted after the last lease');
});

for (const keyType of ['ecdsa', 'ed25519'] as SshKeyType[]) {
  test(`built-in gateway authenticates with a registered ${keyType} key for shell and SFTP`, async (t) => {
    const store = mockKeyStore(t);
    const hostKey = generateEd25519SshKey().privateKey;
    const hostFingerprint = fingerprint(parseOne(hostKey).getPublicSSH());
    const acceptedAlgorithms: string[] = [];
    const sshServer = new Server({ hostKeys: [hostKey] });
    sshServer.on('connection', (client) => {
      client.on('error', (error: Error) => t.diagnostic(`SSH fixture: ${error.message}`));
      client.on('authentication', (context) => {
        if (context.method !== 'publickey') return context.reject(['publickey']);
        const authorized = store.registered[store.registered.length - 1];
        if (!authorized || !context.key.data.equals(publicBlob(authorized))) return context.reject();
        if (!context.signature) return context.accept();
        const verified = parseOne(authorized).verify(context.blob!, context.signature, context.hashAlgo);
        if (verified !== true) return context.reject();
        acceptedAlgorithms.push(context.key.algo);
        context.accept();
      });
      client.on('ready', () =>
        client.on('session', (accept) => {
          const session = accept();
          session.on('pty', (acceptPty) => acceptPty?.());
          session.on('shell', (acceptShell) => {
            const stream = acceptShell();
            stream.write('shell-ready\n');
            stream.exit(0);
            stream.end();
          });
          session.on('sftp', (acceptSftp) => {
            const sftp = acceptSftp();
            sftp.on('REALPATH', (requestId) =>
              sftp.name(requestId, [{ filename: '/root', longname: '/root', attrs: {} as never }]),
            );
          });
        }),
      );
    });
    const sockets = new Set<Socket>();
    const proxy = createServer((socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
      let request = '';
      const connect = (chunk: Buffer) => {
        request += chunk.toString();
        if (!request.includes('\r\n\r\n')) return;
        socket.off('data', connect);
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        sshServer.injectSocket(socket);
      };
      socket.on('data', connect);
    });
    proxy.listen(0, '127.0.0.1');
    await once(proxy, 'listening');
    t.after(() => {
      for (const socket of sockets) socket.destroy();
      return new Promise<void>((resolve) => proxy.close(() => resolve()));
    });

    // Strict host-key verification stays enabled: the fixture's host key is pinned.
    const config = loadRemoteAccessConfig({
      ...baseEnvironment,
      OPEN_BALENA_TUNNEL_URL: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`,
      OPEN_BALENA_SSH_HOST_KEYS: hostFingerprint,
      ...(keyType === 'ecdsa' ? { OPEN_BALENA_SSH_KEY_TYPE: 'ecdsa' } : {}),
    });
    assert.equal(config.allowUnverifiedHostKeys, false);
    const keys = new UserSshKeyManager(config.postgrestUrl, 10, config.connectTimeoutMs, config.sshKeyType);
    t.after(() => keys.shutdown());
    const lease = await connectSsh(
      config,
      keys,
      new OperationQuota(2),
      { userId: 1, username: 'alice', token: 'test' },
      'a'.repeat(32),
    );
    t.after(() => lease.close());

    const expectedAlgorithm = keyType === 'ecdsa' ? 'ecdsa-sha2-nistp256' : 'ssh-ed25519';
    assert.deepEqual(acceptedAlgorithms, [expectedAlgorithm]);
    assert.ok(store.registered[store.registered.length - 1]?.startsWith(`${expectedAlgorithm} `));

    const shell = await openShell(lease.client, 80, 24);
    let output = '';
    shell.on('data', (chunk: Buffer) => (output += chunk.toString()));
    await once(shell, 'close');
    assert.match(output, /shell-ready/);

    const sftp = await openSftp(lease.client);
    const resolved = await new Promise<string>((resolve, reject) =>
      sftp.realpath('.', (error, path) => (error ? reject(error) : resolve(path))),
    );
    assert.equal(resolved, '/root');
  });
}

test('a mismatching pinned host key is still rejected with an ECDSA user key', async (t) => {
  mockKeyStore(t);
  const otherFingerprint = fingerprint(parseOne(generateEd25519SshKey().privateKey).getPublicSSH());
  const hostKey = generateEd25519SshKey().privateKey;
  const sshServer = new Server({ hostKeys: [hostKey] });
  let authenticated = false;
  sshServer.on('connection', (client) => {
    client.on('error', () => {});
    client.on('authentication', (context) => {
      authenticated = true;
      context.accept();
    });
  });
  const proxy = createServer((socket) => {
    socket.once('data', () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      sshServer.injectSocket(socket);
    });
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  t.after(() => new Promise<void>((resolve) => proxy.close(() => resolve())));
  const config = loadRemoteAccessConfig({
    ...baseEnvironment,
    OPEN_BALENA_TUNNEL_URL: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`,
    OPEN_BALENA_SSH_HOST_KEYS: otherFingerprint,
    OPEN_BALENA_SSH_KEY_TYPE: 'ecdsa',
  });
  const keys = new UserSshKeyManager(config.postgrestUrl, 10, config.connectTimeoutMs, config.sshKeyType);
  t.after(() => keys.shutdown());
  await assert.rejects(
    connectSsh(config, keys, new OperationQuota(1), { userId: 1, username: 'alice', token: 'test' }, 'b'.repeat(32)),
  );
  assert.equal(authenticated, false);
});
