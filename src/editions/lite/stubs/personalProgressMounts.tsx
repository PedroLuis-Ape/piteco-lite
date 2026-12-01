/**
 * Lite replacement for the three background mounts of the Personal app's cloud (AuthLinkMount,
 * CloudLibrarySyncMount, PersonalProgressSyncMount). The Lite has no account, no sync and no cloud backup, so each
 * one renders nothing and the sync code never enters the package.
 */
export function AuthLinkMount() {
  return null;
}

export function CloudLibrarySyncMount() {
  return null;
}

export function PersonalProgressSyncMount() {
  return null;
}
