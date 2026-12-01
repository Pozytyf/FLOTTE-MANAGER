import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const fallbackMapsKey = !env.VITE_GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY
    ? env.GOOGLE_MAPS_API_KEY
    : undefined;

  return {
    server: {
      host: "0.0.0.0",
      port: 3000,
      hmr: process.env.DISABLE_HMR !== "true",
      watch: process.env.DISABLE_HMR === "true" ? null : {},
    },
    ...(fallbackMapsKey
      ? {
          define: {
            "import.meta.env.VITE_GOOGLE_MAPS_API_KEY": JSON.stringify(fallbackMapsKey),
          },
        }
      : {}),
    plugins: [
      react(),
      mode === "development" && componentTagger(),
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["favicon.ico", "robots.txt", "pwa-192x192.png", "pwa-512x512.png"],
        devOptions: {
          enabled: false,
        },
        manifest: {
          id: "/",
          name: "VTC Manager",
          short_name: "VTC Manager",
          description: "Gestion complète de votre activité VTC",
          theme_color: "#1a1a2e",
          background_color: "#0f0f1a",
          display: "standalone",
          orientation: "portrait",
          scope: "/",
          start_url: "/",
          icons: [
            {
              src: "/pwa-192x192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/pwa-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff,woff2}"],
          // Security: never cache Supabase API responses in shared Cache Storage.
          // Function stays self-contained so Workbox can serialize it cleanly.
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /\.(?:png|jpg|jpeg|svg|gif|webp)$/i.test(url.pathname),
              handler: "CacheFirst",
              options: {
                cacheName: "images-cache",
                expiration: {
                  maxEntries: 50,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
          ],
        },
      }),
    ].filter(Boolean),
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
