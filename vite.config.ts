// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 Mark Benronnery Arevada
import { defineConfig } from 'vitest/config';
import { intentProxyPlugin } from './server/vitePlugin';

const localPublic: Record<string, string> = {
  'audio-local': 'local-data/elevenlabs/audio-current/public',
  'artwork-local': 'local-data/artwork/current/public',
};

export default defineConfig(({ command, mode, isPreview }) => ({
  plugins: [intentProxyPlugin()],
  publicDir: command === 'serve' && !isPreview ? localPublic[mode] ?? 'public' : 'public',
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/local-data/**'] } },
  build: { target: 'es2022', sourcemap: false },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
