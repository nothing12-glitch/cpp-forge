import { defineConfig } from 'vite';

// Relative base so the site also works under a GitHub Pages project path (/<repo>/).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        // CodeMirror barely changes while the app code changes weekly; split so returning visitors
        // re-download the small app chunk and keep the editor vendor in their cache.
        manualChunks: {
          editor: [
            '@codemirror/autocomplete',
            '@codemirror/commands',
            '@codemirror/lang-cpp',
            '@codemirror/language',
            '@codemirror/search',
            '@codemirror/state',
            '@codemirror/view',
            '@lezer/highlight',
          ],
        },
      },
    },
  },
});
