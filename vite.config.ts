import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'Zero Doctrine：特勤將軍',
        short_name: 'Zero Doctrine',
        description: '結合將軍流派大招、4v4 小隊經驗晶片養成與現代地緣戰役的 3D 戰術遊戲',
        lang: 'zh-Hant',
        start_url: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b1118',
        theme_color: '#0b1118',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
  },
});
