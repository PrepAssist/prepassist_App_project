import { Platform } from 'react-native';
import {
  Singular,
  SingularConfig,
  SingularLinkParams,
  SingularUserDetails,
  Events,
  Attributes,
} from 'singular-react-native';

export { Events as SingularEvents, Attributes as SingularAttributes };

// Read credentials from environment variables or fallback
const SINGULAR_API_KEY =
  process.env.EXPO_PUBLIC_SINGULAR_API_KEY || 'prepassist_3eea95d7';
const SINGULAR_API_SECRET =
  process.env.EXPO_PUBLIC_SINGULAR_API_SECRET || '4619d058ad4803cbc50c33c3175905d6';

type DeepLinkHandler = (params: SingularLinkParams) => void;
let customDeepLinkHandler: DeepLinkHandler | null = null;
let isInitialized = false;

/**
 * Register a callback handler for Singular Links (deep linking and deferred deep linking)
 */
export function setSingularLinkHandler(handler: DeepLinkHandler | null) {
  customDeepLinkHandler = handler;
}

/**
 * Initialize Singular SDK with configuration
 * @param customUserId Optional custom user ID if already authenticated
 * @param onDeepLink Optional callback when a Singular Link is resolved
 */
export function initSingular(
  customUserId?: string,
  onDeepLink?: DeepLinkHandler
): void {
  if (isInitialized) {
    console.log('[Singular] SDK is already initialized.');
    if (customUserId) {
      setSingularCustomUserId(customUserId);
    }
    return;
  }

  if (onDeepLink) {
    customDeepLinkHandler = onDeepLink;
  }

  // Check if API Key and Secret are configured
  if (!SINGULAR_API_KEY || !SINGULAR_API_SECRET) {
    console.warn(
      '[Singular] API Key or Secret not found. Please define EXPO_PUBLIC_SINGULAR_API_KEY and EXPO_PUBLIC_SINGULAR_API_SECRET in your environment.'
    );
  }

  try {
    const config = new SingularConfig(SINGULAR_API_KEY, SINGULAR_API_SECRET);

    // 1. Session timeout (60 seconds standard)
    config.withSessionTimeoutInSec(60);

    // 2. SKAdNetwork support for iOS
    config.withSkAdNetworkEnabled(true);

    // 3. iOS App Tracking Transparency (ATT) wait interval (up to 300 seconds)
    if (Platform.OS === 'ios') {
      config.withWaitForTrackingAuthorizationWithTimeoutInterval(300);
    }

    // 4. Set Custom User ID if available on startup
    if (customUserId) {
      config.withCustomUserId(customUserId);
    }

    // 5. Configure Singular Link handler for deep linking & deferred deep linking
    config.withSingularLink((params: SingularLinkParams) => {
      const { deeplink, passthrough, isDeferred, urlParameters } = params;
      console.log('[Singular] Singular Link resolved:', {
        deeplink,
        passthrough,
        isDeferred,
        urlParameters,
      });

      if (customDeepLinkHandler) {
        try {
          customDeepLinkHandler(params);
        } catch (err) {
          console.error('[Singular] Error inside custom deep link handler:', err);
        }
      }
    });

    // 6. Initialize Singular SDK
    Singular.init(config);
    isInitialized = true;
    console.log('[Singular] SDK initialized successfully.');
  } catch (error) {
    console.error('[Singular] Failed to initialize Singular SDK:', error);
  }
}

/**
 * Set custom user ID after login/registration
 */
export function setSingularCustomUserId(userId: string): void {
  if (!userId) return;
  try {
    Singular.setCustomUserId(userId);
    console.log(`[Singular] Custom user ID set: ${userId}`);
  } catch (error) {
    console.error('[Singular] Error setting custom user ID:', error);
  }
}

/**
 * Clear custom user ID upon logout
 */
export function unsetSingularCustomUserId(): void {
  try {
    Singular.unsetCustomUserId();
    console.log('[Singular] Custom user ID cleared.');
  } catch (error) {
    console.error('[Singular] Error unsetting custom user ID:', error);
  }
}

/**
 * Set user details (email and phone) for enhanced matching
 */
export function setSingularUserDetails(email?: string, phone?: string): void {
  try {
    const userDetails = new SingularUserDetails();
    if (email) userDetails.setEmail(email);
    if (phone) userDetails.setPhoneNumber(phone);
    Singular.setUserDetails(userDetails);
    console.log('[Singular] User details updated.');
  } catch (error) {
    console.error('[Singular] Error setting user details:', error);
  }
}

/**
 * Clear user details upon logout
 */
export function clearSingularUserDetails(): void {
  try {
    Singular.clearUserDetails();
  } catch (error) {
    console.error('[Singular] Error clearing user details:', error);
  }
}

/**
 * Track an in-app event with optional parameters
 * @param eventName Standard event name (e.g., Events.sngLogin) or custom event string
 * @param attributes Optional key-value metadata
 */
export function trackSingularEvent(
  eventName: string,
  attributes?: Record<string, any>
): void {
  try {
    if (attributes && Object.keys(attributes).length > 0) {
      Singular.eventWithArgs(eventName, attributes);
      console.log(`[Singular] Event tracked: ${eventName}`, attributes);
    } else {
      Singular.event(eventName);
      console.log(`[Singular] Event tracked: ${eventName}`);
    }
  } catch (error) {
    console.error(`[Singular] Error tracking event "${eventName}":`, error);
  }
}

/**
 * Track custom revenue / purchase event
 * @param eventName Name of revenue event (e.g. Events.sngEcommercePurchase or Events.sngSubscribe)
 * @param currency ISO 4217 Currency code (e.g. 'INR', 'USD')
 * @param amount Total revenue amount
 * @param attributes Optional extra metadata
 */
export function trackSingularRevenue(
  eventName: string,
  currency: string,
  amount: number,
  attributes?: Record<string, any>
): void {
  try {
    if (attributes && Object.keys(attributes).length > 0) {
      Singular.customRevenueWithArgs(eventName, currency, amount, attributes);
    } else {
      Singular.customRevenue(eventName, currency, amount);
    }
    console.log(`[Singular] Revenue tracked: ${eventName}, amount: ${amount} ${currency}`);
  } catch (error) {
    console.error(`[Singular] Error tracking revenue "${eventName}":`, error);
  }
}

/**
 * Track In-App Purchases (IAP) with native receipt / purchase object
 */
export function trackSingularInAppPurchase(
  eventName: string,
  purchase: any,
  attributes?: Record<string, any>
): void {
  try {
    if (attributes && Object.keys(attributes).length > 0) {
      Singular.inAppPurchaseWithArgs(eventName, purchase, attributes);
    } else {
      Singular.inAppPurchase(eventName, purchase);
    }
    console.log(`[Singular] In-App Purchase tracked: ${eventName}`);
  } catch (error) {
    console.error(`[Singular] Error tracking in-app purchase "${eventName}":`, error);
  }
}
