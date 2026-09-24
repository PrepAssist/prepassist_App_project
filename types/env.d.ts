declare module '@env' {
  export const EXPO_PUBLIC_FIREBASE_API_KEY: string;
  export const EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: string;
  export const EXPO_PUBLIC_FIREBASE_PROJECT_ID: string;
  export const EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: string;
  export const EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: string;
  export const EXPO_PUBLIC_FIREBASE_APP_ID: string;
  export const EXPO_PUBLIC_API_URL: string;
  export const EXPO_PUBLIC_WEB_CLIENT_ID: string;
  export const EXPO_PUBLIC_IOS_CLIENT_ID: string;
  export const EXPO_PUBLIC_SINGULAR_API_KEY: string;
  export const EXPO_PUBLIC_SINGULAR_API_SECRET: string;
}

declare namespace NodeJS {
  export interface ProcessEnv {
    EXPO_PUBLIC_FIREBASE_API_KEY: string;
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: string;
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: string;
    EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: string;
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: string;
    EXPO_PUBLIC_FIREBASE_APP_ID: string;
    EXPO_PUBLIC_API_URL: string;
    EXPO_PUBLIC_WEB_CLIENT_ID: string;
    EXPO_PUBLIC_IOS_CLIENT_ID: string;
    EXPO_PUBLIC_SINGULAR_API_KEY?: string;
    EXPO_PUBLIC_SINGULAR_API_SECRET?: string;
  }
}
