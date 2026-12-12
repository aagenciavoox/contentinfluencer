import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const APP_VERSION = new Date().toISOString();

export default defineConfig(() => {
  return {
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
    },
    plugins: [
      react(),
      {
        name: 'criaki-version-json',
        apply: 'build',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify({version: APP_VERSION}),
          });
        },
      },
      tailwindcss(),
      VitePWA({
        // prompt: o SW novo espera updateSW(true) (ver src/lib/pwaRegister.ts).
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [
          'favicon.ico',
          'favicon.svg',
          'favicon-32.png',
          'apple-touch-icon-180x180.png',
          'pwa-64x64.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'maskable-icon-512x512.png',
        ],
        manifest: {
          name: 'Criaki',
          short_name: 'Criaki',
          description:
            'Seu estudio de criacao - ideias, roteiros, gravacao e biblioteca no seu ritmo.',
          theme_color: '#F6F5F3',
          background_color: '#F6F5F3',
          display: 'standalone',
          orientation: 'portrait-primary',
          scope: '/',
          start_url: '/',
          lang: 'pt-BR',
          icons: [
            {src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png'},
            {src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png'},
            {src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png'},
            {
              src: 'maskable-icon-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          categories: ['productivity', 'utilities'],
          shortcuts: [
            {
              name: 'Agenda',
              url: '/calendario',
              icons: [{src: 'pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'Roteiros',
              url: '/criacao?tipo=roteiro',
              icons: [{src: 'pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'Ideias',
              url: '/criacao?tipo=ideia',
              icons: [{src: 'pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'Gravacao',
              url: '/gravacao',
              icons: [{src: 'pwa-192x192.png', sizes: '192x192'}],
            },
          ],
        },
        workbox: {
          // Não precacheia HTML — evita shell antigo preso no PWA instalado.
          globPatterns: ['**/*.{js,css,ico,png,svg,woff2}'],
          globIgnores: ['**/version.json'],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365},
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365},
                cacheableResponse: {statuses: [0, 200]},
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;

            if (id.includes('@tiptap') || id.includes('prosemirror')) return 'editor';
            if (id.includes('motion')) return 'motion';
            if (id.includes('react-router')) return 'router';
            if (id.includes('@supabase')) return 'supabase';
            if (id.includes('lucide-react')) return 'icons';
            // Só a tela de Transcrição usa; fica fora do vendor que toda tela carrega.
            if (id.includes('mediabunny')) return 'media';
            // Exportação DOCX é carregada sob demanda; fica fora do vendor inicial.
            if (
              id.includes('node_modules/docx/')
              || id.includes('node_modules\\docx\\')
              || id.includes('jszip')
              || id.includes('xml-js')
              || id.includes('pako')
            ) {
              return 'docx';
            }

            return 'vendor';
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify - file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
