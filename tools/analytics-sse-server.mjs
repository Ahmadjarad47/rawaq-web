// Dev SSE server for the live web-analytics dashboard (stands in for the future .NET endpoint).
//   node tools/analytics-sse-server.mjs          → http://localhost:5055/api/analytics/stream
// `ng serve` proxies /api to it (proxy.conf.json). Without it the dashboard falls back to an in-browser simulator.
// Node ≥ 23.6 runs the shared TypeScript domain file directly (type stripping) — one source of truth for the contract.
import { createServer } from 'node:http';
import { createSimulator, PULSE_MS } from '../src/app/domain/analytics/analytics.ts';

const PORT = Number(process.env.ANALYTICS_PORT ?? 5055);
const PATH = '/api/analytics/stream';
const sim = createSimulator(Date.now(), Number(process.env.ANALYTICS_SEED ?? 47));
/** @type {Set<import('node:http').ServerResponse>} */
const clients = new Set();

const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const broadcast = (event, data) => { for (const res of clients) send(res, event, data); };

// one shared traffic source → every connected admin sees the same numbers at the same time
(function scheduleHit() {
  setTimeout(() => { broadcast('hit', sim.hit(Date.now())); scheduleHit(); }, sim.nextDelay());
})();
setInterval(() => broadcast('pulse', sim.pulse(Date.now())), PULSE_MS);
setInterval(() => { for (const res of clients) res.write(': keep-alive\n\n'); }, 15_000);

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, cors()); return res.end(); }
  if (url.pathname === '/api/health') { res.writeHead(200, { 'content-type': 'application/json', ...cors() }); return res.end(JSON.stringify({ ok: true, clients: clients.size })); }
  if (url.pathname !== PATH) { res.writeHead(404, cors()); return res.end(); }

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no', // nginx: don't buffer the stream
    ...cors(),
  });
  res.write('retry: 3000\n\n');
  send(res, 'snapshot', sim.state);
  clients.add(res);
  console.log(`[sse] +client (${clients.size})`);
  req.on('close', () => { clients.delete(res); console.log(`[sse] -client (${clients.size})`); });
}).listen(PORT, () => console.log(`[sse] analytics stream on http://localhost:${PORT}${PATH}`));

function cors() {
  return { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'cache-control, last-event-id' };
}
