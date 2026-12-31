// Algorithm of the temporary SSH *user authentication* keys generated for device connections.
// This does not affect SSH host keys, transport ciphers or any long-lived credential.
export const SSH_KEY_TYPES = ['ed25519', 'ecdsa'] as const;

export type SshKeyType = (typeof SSH_KEY_TYPES)[number];

export const DEFAULT_SSH_KEY_TYPE: SshKeyType = 'ed25519';

export const SSH_KEY_TYPE_SETTING = 'OPEN_BALENA_SSH_KEY_TYPE';

/**
 * Parses the allowlisted key type. An absent value selects the Ed25519 default; any other value, including an
 * explicitly empty one, must name an allowed type exactly. Invalid values fail closed instead of selecting another
 * algorithm. The rejected value is not echoed.
 */
export const parseSshKeyType = (value: unknown, name = SSH_KEY_TYPE_SETTING): SshKeyType => {
  if (value === undefined) return DEFAULT_SSH_KEY_TYPE;
  if (typeof value === 'string' && (SSH_KEY_TYPES as readonly string[]).includes(value)) return value as SshKeyType;
  throw new Error(`${name} must be one of: ${SSH_KEY_TYPES.join(', ')}.`);
};
