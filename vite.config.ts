import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { defineConfig, type UserConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const DEV_SANDBOX_VIRTUAL_STUB_ID = '\0dev-sandbox-photos-prod-stub';

function excludeDevSandboxAssetsInProd(command: 'serve' | 'build') {
  if (command !== 'build') return null;
  return {
    name: 'exclude-dev-sandbox-photos-in-prod',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (source === './dev/devSandboxPhotos' || source.endsWith('/dev/devSandboxPhotos')) {
        return DEV_SANDBOX_VIRTUAL_STUB_ID;
      }
      return null;
    },
    load(id: string) {
      if (id === DEV_SANDBOX_VIRTUAL_STUB_ID) {
        return 'export async function seedDevSandboxProductPhotos() { return 0; }';
      }
      return null;
    },
  };
}

export default defineConfig(({ command }): UserConfig => {
  const prodDevSandboxPlugin = excludeDevSandboxAssetsInProd(command);
  return {
    plugins: [
      ...(prodDevSandboxPlugin ? [prodDevSandboxPlugin] : []),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'lock-hero-backdrop.webp',
        ],
        manifest: {
          id: '/',
          name: 'SILA-Billing',
          short_name: 'SILA-Billing',
          description:
            'Programa de faturação para Angola preparado para conformidade fiscal e SAF-T (AO), com POS térmico 80mm, A4 e modo offline.',
          theme_color: '#0F172A',
          background_color: '#F8FAFC',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          launch_handler: {
            client_mode: 'focus-existing',
          },
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/google4afa4948a781e71e\.html$/,
            /^\/sitemap\.xml$/,
            /^\/robots\.txt$/,
          ],
          // Nível 1 (Pré-cache na instalação): Apenas arranque essencial + login/onboarding + base local
          globPatterns: [
            'index.html',
            'manifest.webmanifest',
            'icon.svg',
            'apple-touch-icon.png',
            'pwa-192x192.png',
            'lock-hero-backdrop.webp',
            'assets/index-*.js',
            'assets/types-*.js',
            'assets/styles-*.css',
            'assets/rolldown-runtime-*.js',
          ],
          globIgnores: [
            '**/google4afa4948a781e71e.html',
            '**/sitemap.xml',
            '**/robots.txt',
          ],
          runtimeCaching: [
            // Níveis 2 e 3: chunks com hash (POS/A4 offline aquecido após arranque + módulos opcionais sob demanda)
            {
              urlPattern: /\/assets\/.*\.(?:js|css)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'sila-app-chunks-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/pwa-.*\.png$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'sila-pwa-icons-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    build: {
      target: ['es2020', 'chrome80', 'firefox78', 'safari14'],
      cssTarget: ['chrome80', 'firefox78', 'safari14'],
      minify: 'esbuild',
      chunkSizeWarningLimit: 1000,
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
