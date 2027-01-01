import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// 当通过 CAPACITOR_BUILD=true 为安卓 APK 打包时，关闭 PWA Service Worker，
// 防止旧缓存导致 APK 更新后页面不刷新；普通网页版构建不受影响。
const isCapacitor = process.env.CAPACITOR_BUILD === 'true';

// base './'：产物使用相对路径，便于 Electron（file://）与 Capacitor 直接加载 dist/
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    ...(!isCapacitor
      ? [
          VitePWA({
            registerType: 'autoUpdate',
            injectRegister: 'auto',
            includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
            manifest: {
              name: '分迹',
              short_name: '分迹',
              description: '分迹 · 个人考试成绩分析',
              lang: 'zh-CN',
              display: 'standalone',
              orientation: 'any',
              start_url: './',
              scope: './',
              theme_color: '#3B82F6',
              background_color: '#F7F8FA',
              icons: [
                { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
              ],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
              maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
            },
            devOptions: { enabled: false },
          }),
        ]
      : []),
  ],
  optimizeDeps: {
    entries: ['index.html'],
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      ignored: ['**/android/**', '**/release-apk/**'],
    },
  },
  preview: { host: true, port: 4173 },
  build: {
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/echarts') || id.includes('node_modules/zrender')) return 'echarts';
          if (id.includes('node_modules/framer-motion') || id.includes('node_modules/motion-')) return 'motion';
        },
      },
    },
  },
});
