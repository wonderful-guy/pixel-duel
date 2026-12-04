import { defineConfig } from 'vitest/config';

// The production build is served from https://wonderful-guy.github.io/pixel-duel/,
// and `npm run preview` serves that same build under /pixel-duel/.
// The dev server stays at the root so `npm start` opens at http://localhost:5173/.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/pixel-duel/' : '/',
  server: { port: 5173 },
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'] },
}));
