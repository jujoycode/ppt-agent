import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'ppt-agent-pack-'));
const win = process.platform === 'win32';
function npm(args, cwd = process.cwd()) {
  const cli = (win ? 'npm.cmd' : 'npm');
  const command = win ? ['npm', ...args.map(arg => `"${arg}"`)].join(' ') : cli;
  const result = spawnSync(command, win ? [] : args, { shell: win, cwd, encoding: 'utf8', hideWindow: true });
  assert.equal(result.status, 0, result.error?.message || result.stderr || result.stdout);
  return result.stdout;
}
function node(cwd, code) {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}
try {
  const pack = name => join(temp, JSON.parse(npm(['pack', '--json', '--pack-destination', temp, '--workspace', name]))[0].filename);
  const react = pack('@ppt-agent/react'), nest = pack('@ppt-agent/nest'), places = pack('@ppt-agent/places');
  const browserHost = join(temp, 'react'), serverHost = join(temp, 'nest');
  for (const dir of [browserHost, serverHost]) {
    mkdirSync(dir);
    writeFileSync(join(dir, 'package.json'), '{"private":true}');
  }
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages;
  function install(dir, packages, modules) {
    // Use the already resolved third-party packages, but never a workspace link.
    const copied = new Set();
    function seed(name) {
      const path = `node_modules/${name}`;
      if (copied.has(name) || name.startsWith('@ppt-agent/') || !existsSync(path)) return;
      copied.add(name);
      cpSync(path, join(dir, path), { recursive: true });
      const entry = lock[path];
      for (const dependency of Object.keys({ ...entry?.dependencies, ...entry?.peerDependencies, ...entry?.optionalDependencies })) seed(dependency);
    }
    for (const name of modules) seed(name);
    for (const archive of packages) {
      const name = archive.match(/ppt-agent-(react|nest|places)-[^/\\]+\.tgz$/)?.[1];
      assert.ok(name, archive);
      const target = join(dir, 'node_modules', '@ppt-agent', name);
      mkdirSync(target, { recursive: true });
      const result = spawnSync('tar', ['-xf', archive, '--strip-components=1', '-C', target], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.error?.message || result.stderr);
    }
  }
  install(browserHost, [react], ['react', 'react-dom', '@tanstack/react-query', 'html-to-image', 'lucide-react', 'ol', 'polygon-clipping', 'pptxgenjs']);
  node(browserHost, `import assert from 'node:assert/strict';
    import { defaultMapExtent } from '@ppt-agent/react';
    assert.ok(defaultMapExtent()[2] > defaultMapExtent()[0]);
    assert.throws(() => import.meta.resolve('@ppt-agent/places'), { code: 'ERR_MODULE_NOT_FOUND' });`);
  install(serverHost, [nest, places], ['@nestjs/common', '@nestjs/core', '@nestjs/platform-express', 'reflect-metadata', 'zod']);
  node(serverHost, `import assert from 'node:assert/strict';
    import { createServer } from 'node:http';
    import { once } from 'node:events';
    import { Module } from '@nestjs/common';
    import { NestFactory } from '@nestjs/core';
    import { PptAgentModule } from '@ppt-agent/nest';
    const model = createServer((req, res) => {
      req.resume();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(req.url === '/models' ? { data: [{ id: 'local' }] } : {
        choices:[{message:{content:JSON.stringify({slides:[{layout:'statement',theme:'mint'}]})}}]
      }));
    });
    model.listen(0, '127.0.0.1'); await once(model, 'listening');
    class Host {}
    Module({imports:[PptAgentModule.register({baseUrl:'http://127.0.0.1:'+model.address().port,model:'local'})]})(Host);
    const app = await NestFactory.create(Host, {logger:false});
    try {
      await app.listen(0, '127.0.0.1');
      const response = await fetch(await app.getUrl()+'/design', { method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({prompt:'지도에 서울을 표시하고 서울을 설명하는 PPT를 만들어줘', deck:{title:'New',slides:[]}}) });
      const frames = (await response.text()).trim().split('\\n').map(JSON.parse);
      assert.equal(frames.find(frame => frame.type === 'map-place')?.placeId,'geonames-1835848');
      assert.equal(frames.at(-1).type,'done');
    } finally { await app.close(); model.closeAllConnections(); model.close(); }`);
  console.log('PASS isolated React package and Nest place generation from local tarballs');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
