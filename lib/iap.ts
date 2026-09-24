import { Platform } from 'react-native';
import { auth } from './firebase';
import { API_BASE_URL } from './api';
import { trackSingularEvent, SingularEvents, SingularAttributes } from '@/services/singular';

import * as reactNativeIap from 'react-native-iap';
const iapModule: any = reactNativeIap;

export const IOS_PRODUCTS = {
  PRO: 'com.prepassist.pro.monthly',
  ULTIMATE: 'com.prepassist.ultimate.monthly',
  CLOUD_VAULT: 'com.prepassist.cloudvault.monthly',
  STARTER: 'com.prepassist.test.monthly',
  CREDIT_1: 'com.prepassist.credits.1',
  CREDIT_80: 'com.prepassist.credits.80',
  CREDIT_170: 'com.prepassist.credits.170',
  CREDIT_280: 'com.prepassist.credits.280',
  CREDIT_399: 'com.prepassist.credits.399',
};

export const IOS_PRODUCT_IDS = Object.values(IOS_PRODUCTS);
export const IOS_SUB_IDS = [IOS_PRODUCTS.PRO, IOS_PRODUCTS.ULTIMATE, IOS_PRODUCTS.CLOUD_VAULT, IOS_PRODUCTS.STARTER];
export const IOS_CONSUMABLE_IDS = [
  IOS_PRODUCTS.CREDIT_1,
  IOS_PRODUCTS.CREDIT_80,
  IOS_PRODUCTS.CREDIT_170,
  IOS_PRODUCTS.CREDIT_280,
  IOS_PRODUCTS.CREDIT_399,
];

export async function verifyPurchaseOnBackend(purchase: any) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('User token not available. Please login.');
  }

  console.log(`[IAP] Sending verification payload to backend for transaction: ${purchase.transactionId}`);

  const response = await fetch(`${API_BASE_URL}/api/iap/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({
      productId: purchase.productId,
      transactionId: purchase.transactionId,
      originalTransactionId: purchase.originalTransactionId || purchase.transactionId,
      purchaseToken: purchase.transactionReceipt,
      purchaseDate: new Date(Number(purchase.transactionDate) || Date.now()).toISOString(),
      environment: __DEV__ ? 'Sandbox' : 'Production',
      platform: 'ios',
    }),
  });

  const result = await response.json();
  console.log('[IAP] Verification result from backend:', result);
  return result;
}

export function setupIAPListeners(onSuccess: (data: { purchase: any; result: any }) => void, onError: (error: any) => void) {
  if (Platform.OS !== 'ios' || !iapModule) {
    return () => {};
  }

  console.log('[IAP] Setting up purchase listeners');

  let purchaseUpdateSubscription: any;
  let purchaseErrorSubscription: any;

  try {
    purchaseUpdateSubscription = iapModule.purchaseUpdatedListener(async (purchase: any) => {
      console.log(`[IAP] Purchase update received for product: ${purchase.productId}, transactionId: ${purchase.transactionId}`);
      try {
        const result = await verifyPurchaseOnBackend(purchase);
        console.log(`[IAP] Backend verification successful, finishing transaction: ${purchase.transactionId}`);
        if (iapModule.finishTransaction) {
          await iapModule.finishTransaction({ purchase });
        }

        // Track purchase in Singular
        try {
          const isSub = IOS_SUB_IDS.includes(purchase.productId);
          trackSingularEvent(
            isSub ? SingularEvents.sngSubscribe : SingularEvents.sngEcommercePurchase,
            {
              [SingularAttributes.sngAttrContentId]: purchase.productId,
              [SingularAttributes.sngAttrTransactionId]: purchase.transactionId,
            }
          );
        } catch (sngErr) {
          console.warn('[Singular] Failed to track IAP event:', sngErr);
        }

        onSuccess({ purchase, result });
      } catch (err) {
        console.error('[IAP] Error processing purchase update:', err);
        onError(err);
      }
    });

    purchaseErrorSubscription = iapModule.purchaseErrorListener((error: any) => {
      console.log('[IAP] Purchase error received:', error);
      onError(error);
    });
  } catch (e) {
    console.warn('[IAP] Listener registration warning:', e);
  }

  return () => {
    console.log('[IAP] Removing purchase listeners');
    if (purchaseUpdateSubscription && purchaseUpdateSubscription.remove) {purchaseUpdateSubscription.remove();}
    if (purchaseErrorSubscription && purchaseErrorSubscription.remove) {purchaseErrorSubscription.remove();}
  };
}

export async function initializeStoreKit() {
  if (Platform.OS !== 'ios' || !iapModule) {return;}
  console.log('[IAP] Connecting to StoreKit...');
  try {
    if (iapModule.initConnection) {await iapModule.initConnection();}
    console.log('[IAP] Loading subscriptions configurations:', IOS_SUB_IDS);
    const subs = iapModule.getSubscriptions ? await iapModule.getSubscriptions({ skus: IOS_SUB_IDS }) : [];
    console.log('[IAP] Subscriptions fetched from store:', subs);
    const products = iapModule.getProducts ? await iapModule.getProducts({ skus: IOS_CONSUMABLE_IDS }) : [];
    console.log('[IAP] Consumable products fetched from store:', products);
    console.log('[IAP] StoreKit initialized successfully.');
  } catch (err) {
    console.log('[IAP] StoreKit init warning:', err);
  }
}

export async function purchaseProduct(productId: string) {
  if (Platform.OS !== 'ios' || !iapModule) {throw new Error('In-App Purchases are only supported on iOS.');}
  console.log(`[IAP] Requesting purchase for consumable product: ${productId}`);
  return await iapModule.requestPurchase({
    request: {
      apple: {
        sku: productId,
        andDangerouslyFinishTransactionAutomatically: false,
      },
    },
    type: 'in-app',
  });
}

export async function purchaseSubscription(subscriptionId: string) {
  if (Platform.OS !== 'ios' || !iapModule) {throw new Error('In-App Purchases are only supported on iOS.');}
  console.log(`[IAP] Requesting subscription for: ${subscriptionId}`);
  return await iapModule.requestPurchase({
    request: {
      apple: {
        sku: subscriptionId,
        andDangerouslyFinishTransactionAutomatically: false,
      },
    },
    type: 'subs',
  });
}

export async function restoreUserPurchases(onSuccess: (data: { productId: string; result: any }) => void, onError: (error: any) => void) {
  if (Platform.OS !== 'ios' || !iapModule) {return 0;}
  console.log('[IAP] Restoring purchases from StoreKit...');
  try {
    const purchases = await iapModule.getAvailablePurchases();
    console.log(`[IAP] Found ${purchases.length} available purchases to restore.`);

    let restoredCount = 0;
    for (const purchase of purchases) {
      try {
        console.log(`[IAP] Restoring transaction: ${purchase.transactionId} for product: ${purchase.productId}`);
        const result = await verifyPurchaseOnBackend(purchase);
        if (iapModule.finishTransaction) {await iapModule.finishTransaction({ purchase });}
        onSuccess({ productId: purchase.productId, result });
        restoredCount++;
      } catch (err) {
        console.error(`[IAP] Error restoring transaction ${purchase.transactionId}:`, err);
      }
    }
    return restoredCount;
  } catch (err) {
    console.log('[IAP] Restore purchases failed:', err);
    onError(err);
    throw err;
  }
}
