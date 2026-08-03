export function calculateStorageLimit(profile: { tier?: string; hasCloudNotes?: boolean; storageLimitBytes?: number; isUnlimitedStorage?: boolean } | null, userEmail?: string | null): number {
  if (userEmail === "business8281@gmail.com") {
    return 100 * 1024 * 1024 * 1024; // 100 GB override
  }
  
  if (!profile) return 0;
  
  if (profile.isUnlimitedStorage) {
    return 100 * 1024 * 1024 * 1024; // 100 GB for testing
  }

  const userTier = (profile.tier || "free").toLowerCase();
  
  let baseLimit = userTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (userTier === 'pro' ? (1024 * 1024 * 1024) : 0);
  let limit = baseLimit + (profile.storageLimitBytes || 0);
  if (profile.hasCloudNotes && limit === 0) {
    limit = 1024 * 1024 * 1024; // fallback for legacy cloud notes purchase
  }

  return limit;
}
