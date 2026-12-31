import ssh from 'micro-key-producer/ssh.js';
import { randomBytes } from 'micro-key-producer/utils.js';
import type { SshKeyType } from './sshKeyType';

export interface GeneratedSshKey {
  /** OpenSSH authorized_keys line: `<algorithm> <base64 blob> <comment>`. */
  publicKey: string;
  /** Private key text for the consumer; never log, persist or place it in a URL. */
  privateKey: string;
}

const ECDSA_P256_ALGORITHM = 'ecdsa-sha2-nistp256';
const ECDSA_P256_CURVE = 'nistp256';
const commentPattern = /^[A-Za-z0-9._-]{1,64}$/;

const assertComment = (comment: string): void => {
  if (!commentPattern.test(comment)) throw new Error('Invalid SSH key comment.');
};

const sshString = (bytes: Uint8Array): Uint8Array => {
  const result = new Uint8Array(4 + bytes.length);
  new DataView(result.buffer).setUint32(0, bytes.length);
  result.set(bytes, 4);
  return result;
};

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
};

const base64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const subtleCrypto = (): SubtleCrypto => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('ECDSA SSH key generation requires Web Crypto; open the UI over HTTPS (a secure context).');
  }
  return subtle;
};

export const generateEd25519SshKey = (comment: string): GeneratedSshKey => {
  assertComment(comment);
  const { publicKey, privateKey } = ssh(randomBytes(32), comment);
  return { publicKey, privateKey };
};

/**
 * Generates a fresh NIST P-256 key pair with Web Crypto. The public key is OpenSSH `ecdsa-sha2-nistp256` text and the
 * private key is PKCS#8 PEM, which OpenSSH clients (including open-balena-remote) read directly.
 */
export const generateEcdsaP256SshKey = async (comment: string): Promise<GeneratedSshKey> => {
  assertComment(comment);
  const subtle = subtleCrypto();
  // The private key must be extractable because the legacy remote service performs the SSH authentication.
  const keyPair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const point = new Uint8Array(await subtle.exportKey('raw', keyPair.publicKey));
  if (point.length !== 65 || point[0] !== 0x04) throw new Error('Unexpected ECDSA public key encoding.');
  const encoder = new TextEncoder();
  const blob = concat(
    sshString(encoder.encode(ECDSA_P256_ALGORITHM)),
    sshString(encoder.encode(ECDSA_P256_CURVE)),
    sshString(point),
  );
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', keyPair.privateKey));
  const body =
    base64(pkcs8)
      .match(/.{1,64}/g)
      ?.join('\n') ?? '';
  return {
    publicKey: `${ECDSA_P256_ALGORITHM} ${base64(blob)} ${comment}`,
    privateKey: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`,
  };
};

export const generateSshKey = async (type: SshKeyType, comment: string): Promise<GeneratedSshKey> => {
  switch (type) {
    case 'ed25519':
      return generateEd25519SshKey(comment);
    case 'ecdsa':
      return generateEcdsaP256SshKey(comment);
    default:
      throw new Error('Unsupported SSH key type.');
  }
};
