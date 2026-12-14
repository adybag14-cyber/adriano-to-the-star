// Read-only review server for this branch. The production site may use live
// services; this preview uses the packaged fallbacks and will not proxy to them.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const app = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const root = fs.realpathSync(path.join(app,'public'));
if (path.dirname(root) !== app || path.basename(root) !== 'public' ||
    !fs.readFileSync(path.join(root,'index.html'),'utf8').includes('data-stellar-family="home"')) {
  throw new Error('Build the Stellar Atlas Pages artifact first.');
}
const port = Number(process.argv[2] || 0);
if (!Number.isInteger(port) || port < 0 || port > 65535 || (port > 0 && port < 1024)) {
  throw new Error('Choose a loopback port between 1024 and 65535, or 0 for an ephemeral port.');
}
const types = new Map(Object.entries({
  '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript',
  '.css':'text/css', '.json':'application/json', '.jsonl':'application/x-ndjson',
  '.png':'image/png', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.webp':'image/webp', '.gif':'image/gif', '.avif':'image/avif', '.ico':'image/x-icon',
  '.woff2':'font/woff2', '.woff':'font/woff', '.ttf':'font/ttf', '.otf':'font/otf',
  '.mp3':'audio/mpeg', '.ogg':'audio/ogg', '.wav':'audio/wav', '.mp4':'video/mp4',
  '.wasm':'application/wasm', '.webmanifest':'application/manifest+json',
  '.xml':'application/xml', '.txt':'text/plain', '.csv':'text/csv', '.pdf':'application/pdf',
}));
const policy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');
const server = http.createServer((req,res) => {
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy', policy);
  if (req.headers.host !== '127.0.0.1:' + server.address().port) return res.writeHead(403).end();
  // Do not leave a PWA behind on a transient local review origin. Dedicated
  // workers for the science, charts and browser labs are still available.
  if (req.headers['sec-fetch-dest'] === 'serviceworker' || req.headers['service-worker'] === 'script') {
    return res.writeHead(403).end('Service worker installation is disabled in this preview.');
  }
  if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405,{Allow:'GET, HEAD'}).end();
  try {
    const pathname = decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    if (/[:\\\0]/.test(pathname) || pathname.split('/').some(name=>name.startsWith('.'))) {
      return res.writeHead(403).end();
    }
    let file = path.resolve(root,'.'+pathname);
    if (!file.startsWith(root+path.sep) && file !== root) return res.writeHead(403).end();
    file = fs.realpathSync(file);
    if (file !== root && !file.startsWith(root+path.sep)) return res.writeHead(403).end();
    if (fs.statSync(file).isDirectory()) file = path.join(file,'index.html');
    file = fs.realpathSync(file);
    if (!file.startsWith(root+path.sep)) return res.writeHead(403).end();
    const stats = fs.statSync(file);
    const {size} = stats;
    if (!stats.isFile()) return res.writeHead(404).end();
    res.setHeader('Content-Type',types.get(path.extname(file).toLowerCase()) || 'application/octet-stream');
    res.setHeader('Accept-Ranges','bytes');
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]),size-1) : size-1;
    if (range && (start >= size || end < start)) {
      return res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
    }
    if (range) res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
    res.writeHead(range ? 206 : 200, {'Content-Length':end-start+1});
    if (req.method === 'HEAD' || !size) return res.end();
    const stream = fs.createReadStream(file,{start,end});
    res.on('close',()=>stream.destroy());
    stream.on('error',()=>res.destroy()).pipe(res);
  } catch {
    if (res.headersSent) res.destroy();
    else res.writeHead(404).end('Not found in this local build.');
  }
});
server.listen(port,'127.0.0.1', () => {
  const url = 'http://127.0.0.1:'+server.address().port;
  console.log(JSON.stringify({url,pid:process.pid,mode:'offline preview'}));
});
