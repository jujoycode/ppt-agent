import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build, preview } from 'vite';

export async function startEmbeddedHost({ hostEntry = 'tests/host.jsx', base = '/host/reports/' } = {}) {
  const root = await mkdtemp(resolve('.embed-test-'));
  let server;
  async function close() {
    try { await server?.close(); }
    finally { await rm(root, { force: true, recursive: true }); }
  }
  try {
    await cp('src/components/ui', join(root, 'kit/components/ui'), { recursive: true });
    await cp('src/lib', join(root, 'kit/lib'), { recursive: true });
    const installed = new Set();
    async function install(item) {
      if (installed.has(item)) return;
      const registry = JSON.parse(await readFile('public/r/' + item + '.json', 'utf8'));
      for (const dependency of registry.registryDependencies) {
        if (dependency.startsWith('@ppt-agent/')) await install(dependency.split('/')[1]);
      }
      for (const file of registry.files) {
        const target = join(root, 'kit', file.target.replace(/^@components\//, 'components/'));
        await mkdir(join(target, '..'), { recursive: true });
        await writeFile(target, file.content);
      }
      installed.add(item);
    }
    await install('ppt-editor');
    await cp(hostEntry, join(root, 'host.jsx'));
    await writeFile(join(root, 'index.html'), '<div id="root"></div><script type="module" src="./host.jsx"></script>');
    await writeFile(join(root, 'theme.css'), [
      '@import "tailwindcss" source("./");',
      '@import "tw-animate-css";',
      '.sidebar#outside { color: rgb(160, 30, 40); }',
      'output { display: none; }',
    ].join('\n'));
    const config = { configFile: false, root, base, logLevel: 'error' };
    const peerRoot = process.env.TEST_REACT_ROOT;
    const peerAliases = peerRoot ? Object.fromEntries(['react', 'react-dom', 'scheduler'].map(name => [name, resolve(peerRoot, name)])) : {};
    await build({ ...config, resolve: { alias: { '@': join(root, 'kit'), ...peerAliases } }, plugins: [react(), tailwindcss()] });
    server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } });
    return { url: server.resolvedUrls.local[0], close };
  } catch (error) {
    await close();
    throw error;
  }
}
