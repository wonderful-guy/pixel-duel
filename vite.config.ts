import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';

// The production build is served from https://wonderful-guy.github.io/pixel-duel/,
// and `npm run preview` serves that same build under /pixel-duel/.
// The dev server stays at the root so `npm start` opens at http://localhost:5173/.
export default defineConfig(({ command, isPreview, mode }) => ({
  define: { PHONE_CONTROLS: command === 'build' && mode === 'phones' },
  plugins: [mode === 'phones' && {
    name: 'phone-sdk',
    apply: 'build',
    generateBundle() {
      // Read only pinned Git objects, never a modified checkout or a moving tag.
      const rev = '08ad2c496161f45fec3d245393fb7943b12c342d';
      const git = (...args: string[]) => execFileSync('git', ['--no-replace-objects', '-C', '../sdk', ...args], { encoding: 'utf8' });
      const files = git('ls-tree', '-r', '--name-only', rev, 'src', 'LICENSE.md');
      for (const path of files.trim().split('\n')) {
        if (path === 'LICENSE.md' || path.endsWith('.mjs')) {
          this.emitFile({ type: 'asset', fileName: 'sdk/' + path, source: git('cat-file', 'blob', rev + ':' + path) });
        }
      }
    },
  }],
  base: command === 'build' || isPreview ? '/pixel-duel/' : '/',
  server: { port: 5173 },
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'] },
}));
