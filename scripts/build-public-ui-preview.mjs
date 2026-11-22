import { build } from 'vite';

// Compile the shared website only. No Express server, database, credentials or
// local environment values are inputs to the visual preview.
await build({
  envDir: false,
  envPrefix: '__PINEVELA_NO_PUBLIC_ENV__',
  build: { outDir: 'dist-supabase', emptyOutDir: true },
});
