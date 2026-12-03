import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { errorCode } from '../../apps/saul/shared/model/value.mts';

const source = fileURLToPath(new URL('.', import.meta.url));
const host = '127.0.0.1';
function port() {
  const value = Number(process.env.SAUL_UI_REVIEW_PORT ?? 4394);
  if (!Number.isInteger(value) || value < 1024 || value > 65535)
    throw new Error('Invalid UI Review port.');
  return value;
}
export const viewerURL = () => `http://${host}:${port()}/`;

export async function serve(directory: string) {
  const assets = new Map<string, { bytes: string; type: string }>();
  const compile = async (name: string) =>
    ts.transpileModule(await readFile(join(source, name), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
    }).outputText;
  assets.set('/', {
    bytes: await readFile(join(source, 'index.html'), 'utf8'),
    type: 'text/html; charset=utf-8',
  });
  assets.set('/style.css', {
    bytes: await readFile(join(source, 'style.css'), 'utf8'),
    type: 'text/css; charset=utf-8',
  });
  for (const name of ['viewer', 'model']) {
    assets.set(`/${name}.mts`, {
      bytes: await compile(`${name}.mts`),
      type: 'text/javascript; charset=utf-8',
    });
  }

  const server = createServer(async (request, response) => {
    const path = request.url?.split('?')[0] ?? '';
    const asset = assets.get(path === '/index.html' ? '/' : path);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    const allowedHost = request.headers.host === `${host}:${port()}`;
    if (!allowedHost || !['GET', 'HEAD'].includes(request.method ?? '')) {
      response.writeHead(allowedHost ? 405 : 403).end();
      return;
    }
    function send(type: string, bytes: string | Buffer) {
      response
        .writeHead(200, { 'Content-Type': type })
        .end(request.method === 'HEAD' ? undefined : bytes);
    }
    try {
      if (asset) send(asset.type, asset.bytes);
      else if (path === '/manifest.json')
        send('application/json', await readFile(join(directory, 'manifest.json')));
      else if (path === '/legacy.html')
        send('text/html; charset=utf-8', await readFile(join(directory, 'legacy.html')));
      else if (/^\/images\/[a-f0-9]{64}\.(?:webp|png)$/.test(path)) {
        send(
          path.endsWith('.png') ? 'image/png' : 'image/webp',
          await readFile(join(directory, path.slice(1))),
        );
      } else {
        response.writeHead(404).end('Not found.');
      }
    } catch (error) {
      const missing = errorCode(error) === 'ENOENT';
      response
        .writeHead(missing ? 404 : 500)
        .end(missing ? 'Not found.' : 'Cannot read review evidence.');
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port(), host, () => {
      console.log(`UI Review: ${viewerURL()} · Ctrl+C to stop`);
    });
    server.once('close', resolve);
  });
}
