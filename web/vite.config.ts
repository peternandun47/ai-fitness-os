import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

function resolvePublicBaseUrl(env: Record<string, string>): string | null {
  const configured = (env.APP_URL ?? env.VITE_APP_URL)?.trim();
  if (configured) return configured.replace(/\/$/, '');

  const railway = env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railway) {
    const host = railway.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return `https://${host}`;
  }

  return null;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const publicBaseUrl = resolvePublicBaseUrl(env);
  const devBaseUrl = publicBaseUrl ?? 'http://localhost:5173';

  return {
    plugins: [
      react(),
      {
        name: 'apex-og-base-url',
        transformIndexHtml(html, ctx) {
          if (ctx.bundle && publicBaseUrl) {
            return html.replaceAll('__APP_BASE_URL__', publicBaseUrl);
          }
          if (!ctx.bundle) {
            return html.replaceAll('__APP_BASE_URL__', devBaseUrl);
          }
          return html;
        },
      },
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'favicon.png',
          'branding/apex-icon.png',
          'branding/apex-icon-512.png',
          'branding/og-image.jpg',
        ],
        manifest: {
          name: 'Apex · Train · Fuel · Recover',
          short_name: 'Apex',
          description:
            'Reach your apex with a coach on your live numbers. Connect WHOOP and Strava, log meals and training, and get a daily plan built from your data.',
          theme_color: '#050608',
          background_color: '#090b10',
          display: 'standalone',
          orientation: 'portrait-primary',
          scope: '/',
          start_url: '/',
          icons: [
            {
              src: '/branding/apex-icon.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/branding/apex-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/branding/apex-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api/],
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,svg,webp,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'apex-google-fonts-stylesheets',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'apex-google-fonts-webfonts',
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
    },
  };
});
