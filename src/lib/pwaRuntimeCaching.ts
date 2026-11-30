/**
 * Workbox runtime caching rules, kept apart from vite.config.ts so they can
 * be unit-tested.
 *
 * Backend API responses (auth tokens, incomes, expenses, profiles...) are
 * deliberately NOT cached by the service worker: the Cache API keys entries
 * by URL only, so a response fetched by one account could be served to
 * another account on the same device. Only same-origin static images are
 * cached. Functions must stay self-contained: Workbox serialises them.
 */

export const LEGACY_PRIVATE_CACHES = ["supabase-api-cache"];

export const isCacheableStaticImage = ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) =>
  sameOrigin && /\.(?:png|jpg|jpeg|svg|gif|webp)$/i.test(url.pathname);

export const runtimeCaching = [
  {
    urlPattern: isCacheableStaticImage,
    handler: "CacheFirst" as const,
    options: {
      cacheName: "images-cache",
      expiration: {
        maxEntries: 50,
        maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
      },
    },
  },
];
