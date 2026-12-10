import { createServer } from 'node:http';

import { tiers } from './mock-api';

/**
 * MM179: the API for the UI server's own reads. `/pricing` (and `/tools/motion`) fetch
 * `GET /api/tiers` while rendering, on the server, where the browser-side `page.route` mock
 * cannot answer. Run it beside `next dev` on the mock origin's port:
 *
 *   npx tsx e2e/mobile/mock-server.ts 4179
 *
 * Every other path answers 404; the browser's requests never reach it (page.route answers
 * them first).
 */
const port = Number(process.argv[2] || 4179);
createServer((req, res) => {
  const path = (req.url ?? '').split('?')[0].replace(/^\/api/, '');
  if (path === '/tiers') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify(tiers));
    return;
  }
  res.writeHead(404, { 'content-type': 'application/json' });
  res.end('{}');
}).listen(port, () => console.log(`mock API on http://localhost:${port}/api`));
