import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { appConfig } from './app.config.js';
import { cacheNameFor, precacheList } from './scripts/precache.js';
import { privacyEventsHtml } from './src/privacy.js';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(repo, 'dist');

/** Where each built page goes inside dist/. The key is the path Vite writes. */
const PAGES: Record<string, string> = {
  'app/index.html': 'app/index.html',
  'app/verify/index.html': 'verify/index.html',
  'site/index.html': 'index.html',
  'site/privacy.html': 'privacy/index.html',
};

/** The privacy page lists the beacon events from the same list that beacon.ts uses. */
function privacyList(): Plugin {
  return {
    name: 'privacy-list',
    transformIndexHtml: (html) => html.replace('<!--BEACON_EVENTS-->', privacyEventsHtml()),
  };
}

/** The font licence texts (SIL OFL) are written to assets/ beside the font files, as the licence asks. */
function fontLicences(): Plugin {
  const folder = resolve(repo, 'app/src/fonts');
  return {
    name: 'font-licences',
    apply: 'build',
    generateBundle() {
      for (const name of readdirSync(folder).filter((f) => /^OFL-.*\.txt$/.test(f))) {
        this.emitFile({ type: 'asset', fileName: `assets/${name}`, source: readFileSync(resolve(folder, name)) });
      }
    },
  };
}

/** The product name comes from app/app.config.ts only. */
function productName(): Plugin {
  return {
    name: 'product-name',
    transformIndexHtml: (html) => html.replaceAll('%APP_TITLE%', appConfig.title),
  };
}

/**
 * Vite writes each page with paths that are relative to the folder it was built in. A page that was
 * moved to another depth needs the path to the assets folder counted again from where it now is.
 */
function relinkAssets(file: string, publicPath: string): void {
  const depth = publicPath.split('/').length - 1;
  const prefix = depth === 0 ? './' : '../'.repeat(depth);
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, text.replace(/(?<=["'(])(?:\.\.?\/)+assets\//g, `${prefix}assets/`));
}

/** Moves the built pages to their public paths: /app/, /verify/. */
function placePages(): Plugin {
  return {
    name: 'place-pages',
    apply: 'build',
    closeBundle() {
      for (const [from, to] of Object.entries(PAGES)) {
        if (from === to) continue;
        const source = resolve(outDir, from);
        if (!existsSync(source)) continue;
        const target = resolve(outDir, to);
        mkdirSync(dirname(target), { recursive: true });
        renameSync(source, target);
        relinkAssets(target, to);
      }
      // Remove the folders the pages were written to, once they are empty.
      for (const from of Object.keys(PAGES)) {
        const folder = dirname(resolve(outDir, from));
        if (folder !== outDir && existsSync(folder) && readdirSync(folder).length === 0) rmSync(folder, { recursive: true });
      }
    },
  };
}

function filesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesOf(resolve(dir, entry.name)) : [resolve(dir, entry.name)],
  );
}

/** The two example copies of mcp/demo are copied into dist/examples/ as they are, byte for byte, for the Compare two copies page. */
function exampleCopies(): Plugin {
  return {
    name: 'example-copies',
    apply: 'build',
    closeBundle() {
      mkdirSync(resolve(outDir, 'examples'), { recursive: true });
      for (const name of ['rental-return-good.html', 'rental-return-changed.html']) {
        copyFileSync(resolve(repo, 'mcp/demo', name), resolve(outDir, 'examples', name));
      }
    },
  };
}

/** Writes the list of built files and the cache name into dist/sw.js, after every page is in place. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      const worker = resolve(outDir, 'sw.js');
      if (!existsSync(worker)) return;
      const list = precacheList(filesOf(outDir).map((file) => relative(outDir, file)));
      const text = readFileSync(worker, 'utf8')
        .replaceAll('__PRECACHE__', JSON.stringify(list))
        .replaceAll('__CACHE_NAME__', JSON.stringify(cacheNameFor(list)));
      writeFileSync(worker, text);
    },
  };
}

export default defineConfig({
  root: repo,
  // Relative paths, so that dist/ works from the root of a host or from any sub path.
  base: './',
  publicDir: false,
  plugins: [productName(), privacyList(), fontLicences(), placePages(), exampleCopies(), serviceWorker()],
  build: {
    outDir,
    emptyOutDir: true,
    rollupOptions: {
      input: {
        app: resolve(repo, 'app/index.html'),
        verify: resolve(repo, 'app/verify/index.html'),
        site: resolve(repo, 'site/index.html'),
        privacy: resolve(repo, 'site/privacy.html'),
        sw: resolve(repo, 'app/src/sw.ts'),
      },
      // The service worker keeps one fixed name at the root, so that its scope is the whole site.
      output: {
        entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  preview: { host: '127.0.0.1', port: 4473, strictPort: true },
});
