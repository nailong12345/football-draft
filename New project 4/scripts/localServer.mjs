import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
const root = process.cwd();
const types = { '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html' };
createServer((request, response) => {
  const path = request.url === '/' ? '/index.html' : decodeURIComponent(request.url.split('?')[0]);
  const file = normalize(join(root, path));
  if (!file.startsWith(root) || !existsSync(file)) { response.writeHead(404); response.end('Not found'); return; }
  response.writeHead(200, { 'Content-Type': `${types[extname(file)] || 'application/octet-stream'}; charset=utf-8` }); createReadStream(file).pipe(response);
}).listen(8080, () => console.log('Legend Eleven local server: http://127.0.0.1:8080'));
