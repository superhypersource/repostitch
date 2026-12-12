import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const FORBIDDEN_ENTRY_MODULES = [
  { label: '@webcontainer/api', match: (id: string) => id.includes('/@webcontainer/api/') },
  { label: 'jszip', match: (id: string) => id.includes('/jszip/') },
  { label: 'src/services/webcontainer.ts', match: (id: string) => id.endsWith('/src/services/webcontainer.ts') },
  {
    label: 'src/services/generativeUiEngine.ts',
    match: (id: string) => id.endsWith('/src/services/generativeUiEngine.ts'),
  },
  {
    label: 'src/services/productSynthesizer.ts',
    match: (id: string) => id.endsWith('/src/services/productSynthesizer.ts'),
  },
];

function guardEntryBundlePlugin(): Plugin {
  return {
    name: 'repostitch-guard-entry-bundle',
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk' || !output.isEntry) continue;
        const normalizedIds = output.moduleIds.map((id) => id.replace(/\\/g, '/'));
        const violations = FORBIDDEN_ENTRY_MODULES.filter((rule) =>
          normalizedIds.some((id) => rule.match(id))
        );
        if (violations.length > 0) {
          this.error(
            `Initial entry chunk "${output.fileName}" unexpectedly pulled in: ${violations
              .map((v) => v.label)
              .join(', ')}`
          );
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const enableWebContainerHeaders = env.VITE_ENABLE_WEBCONTAINER === 'true';
  const webContainerIsolationHeaders = enableWebContainerHeaders
    ? {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
      }
    : undefined;

  return {
    plugins: [react(), guardEntryBundlePlugin()],
    server: {
      ...(webContainerIsolationHeaders ? { headers: webContainerIsolationHeaders } : {}),
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8787',
          changeOrigin: true,
        },
      },
    },
    preview: {
      ...(webContainerIsolationHeaders ? { headers: webContainerIsolationHeaders } : {}),
    },
    build: {
      target: 'es2022',
      sourcemap: false,
      chunkSizeWarningLimit: 550,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Stable vendor chunks improve long-term caching across deploys.
            const normalizedId = id.replace(/\\/g, '/');
            if (
              normalizedId.includes('/node_modules/react/') ||
              normalizedId.includes('/node_modules/react-dom/') ||
              normalizedId.includes('/node_modules/react-router/') ||
              normalizedId.includes('/node_modules/scheduler/')
            ) {
              return 'react-vendor';
            }
            if (normalizedId.includes('/node_modules/zustand/')) {
              return 'state-vendor';
            }
            return undefined;
          },
        },
      },
    },
  };
});
