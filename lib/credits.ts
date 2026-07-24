export function calculateStorageLimit(profile: { tier?: string; hasCloudNotes?: boolean; storageLimitBytes?: number; isUnlimitedStorage?: boolean } | null, userEmail?: string | null): number {
  if (userEmail === "business8281@gmail.com") {
    return 100 * 1024 * 1024 * 1024; // 100 GB override
  }
  
  if (!profile) return 0;
  
  if (profile.isUnlimitedStorage) {
    return 100 * 1024 * 1024 * 1024; // 100 GB for testing
  }

  const userTier = (profile.tier || "free").toLowerCase();
  
  let limit = 0;
  if (profile.hasCloudNotes || userTier === 'pro' || userTier === 'ultimate') {
    limit = profile.storageLimitBytes || (1024 * 1024 * 1024); // default 1GB
    if (userTier === 'ultimate' && !profile.storageLimitBytes) {
      limit = 2 * 1024 * 1024 * 1024; // Ultimate natively gives 2GB
    }
  }

  return limit;
}
