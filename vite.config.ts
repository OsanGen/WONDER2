import { defineConfig } from 'vitest/config';

function resolveBase(): string {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const isGitHubActions = env.GITHUB_ACTIONS === 'true';
  const repositorySlug = env.GITHUB_REPOSITORY ?? '';
  const repositoryName = repositorySlug.split('/')[1] ?? '';
  const isUserOrOrgPage = repositoryName.toLowerCase().endsWith('.github.io');

  if (isGitHubActions && repositoryName && !isUserOrOrgPage) {
    return `/${repositoryName}/`;
  }

  return '/';
}

export default defineConfig({
  base: resolveBase(),
  server: {
    port: 5173,
    host: true
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', 'three/examples/jsm/controls/PointerLockControls.js']
        }
      }
    }
  },
  test: {
    environment: 'node',
    exclude: ['**/node_modules/**', '**/dist/**', 'tests/browser/**']
  }
});
