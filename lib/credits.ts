import { db } from './firebase';
import { doc, getDoc, updateDoc, increment, collection, addDoc, serverTimestamp } from 'firebase/firestore';

export function calculateStorageLimit(profile: { tier?: string; hasCloudNotes?: boolean; storageLimitBytes?: number } | null): number {
  if (!profile) {return 0;}

  const userTier = (profile.tier || 'free').toLowerCase();
  const baseLimit = userTier === 'ultimate' ? (2 * 1024 * 1024 * 1024) : (userTier === 'pro' ? (1024 * 1024 * 1024) : 0);
  const extraStorage = profile.storageLimitBytes || (profile.hasCloudNotes ? (1024 * 1024 * 1024) : 0);

  return baseLimit + extraStorage;
}

export function formatPdfSplitCredits(fileSizeBytes: number) {
  const mb = fileSizeBytes / (1024 * 1024);
  if (mb >= 1.0) {
    const formattedMB = mb.toFixed(1);
    const credits = Math.max(1, Math.round(mb));
    return {
      sizeText: `${formattedMB} MB`,
      credits,
      badgeText: `${formattedMB} MB · ${credits} Credit${credits > 1 ? 's' : ''} Required`,
      buttonText: `${credits} Credit${credits > 1 ? 's' : ''} for ${formattedMB} MB`,
    };
  } else {
    const formattedKB = Math.max(1, Math.round(fileSizeBytes / 1024));
    return {
      sizeText: `${formattedKB} KB`,
      credits: 1,
      badgeText: `${formattedKB} KB · 1 Credit Required`,
      buttonText: '1 Credit for < 1 MB',
    };
  }
}

/**
 * Mathematically deducts explicitly mapped AI Credits per action.
 * Throws 'INSUFFICIENT_CREDITS' error if balance drops below cost natively preventing Cloud execution.
 * Automatically logs persistent expenditure receipt in users/{userId}/credit_usage.
 */
export async function deductCredit(
  userId: string,
  cost: number,
  featureName: string = 'Core API Generation'
): Promise<void> {
  if (!userId) {
    throw new Error('User ID is missing');
  }
  const userRef = doc(db, 'users', userId);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    throw new Error('Credit profile missing. Please reload the dashboard.');
  }

  const currentCredits = snap.data().credits ?? 0;
  if (currentCredits < cost) {
    throw new Error('INSUFFICIENT_CREDITS');
  }

  const remainingBalance = currentCredits - cost;

  // Deduct atomically
  await updateDoc(userRef, {
    credits: increment(-cost),
  });

  // Zero-credits alert email (non-blocking)
  if (remainingBalance <= 0) {
    const userData = snap.data();
    const targetEmail = userData.email;
    if (targetEmail && !userData.zeroCreditsEmailSent) {
      fetch('https://prepassist.in/api/email/credits-depleted', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: targetEmail,
          userName: userData.displayName || '',
          userId,
          lastFeatureUsed: featureName,
        }),
      }).catch((err) => console.warn('[Credits] Depleted email trigger warning:', err));
    }
  }

  // Record credit usage telemetry
  try {
    await addDoc(collection(db, 'users', userId, 'credit_usage'), {
      userId,
      cost,
      featureName,
      createdAt: serverTimestamp(),
    });
  } catch (e) {
    console.warn('[Credits Telemetry] Usage receipt write warning:', e);
  }
}
