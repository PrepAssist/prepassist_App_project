export function calculateStorageLimit(profile: { tier?: string; hasCloudNotes?: boolean; storageLimitBytes?: number } | null): number {
  if (!profile) {return 0;}

  const userTier = (profile.tier || 'free').toLowerCase();
  const baseLimit = userTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (userTier === 'pro' ? (1024 * 1024 * 1024) : 0);
  const extraStorage = profile.storageLimitBytes || (profile.hasCloudNotes ? (1024 * 1024 * 1024) : 0);

  return baseLimit + extraStorage;
}

