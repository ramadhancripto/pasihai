// Local Supabase-compatible gateway: /auth/v1 -> GoTrue, /rest/v1 -> PostgREST, /storage/v1 -> Storage API, /functions/v1 -> local Edge Function (Deno :8000).
import http from 'node:http'
import net from 'node:net'
const routes = [['/auth/v1', 9999], ['/rest/v1', 3000], ['/storage/v1', 5000], ['/functions/v1', 8000]]
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*')
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  res.setHeader('Access-Control-Expose-Headers', 'content-range, x-total-count')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  const r = routes.find(([p]) => req.url.startsWith(p + '/') || req.url === p)
  if (!r) { res.writeHead(501, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ message: `not available in local stack: ${req.url.split('?')[0]}` })) }
  const path = req.url.slice(r[0].length) || '/'
  const headers = { ...req.headers, host: `127.0.0.1:${r[1]}` }
  const up = http.request({ host: '127.0.0.1', port: r[1], path, method: req.method, headers }, (u) => { res.writeHead(u.statusCode, u.headers); u.pipe(res) })
  up.on('error', (e) => { res.writeHead(502); res.end(String(e)) })
  req.pipe(up)
})
  // WebSocket: /realtime/v1/websocket → Realtime :4000 /socket/websocket (as Supabase's Kong does)
  .on('upgrade', (req, socket, head) => {
    if (!req.url.startsWith('/realtime/v1/')) return socket.destroy()
    const target = req.url.replace(/^\/realtime\/v1\//, '/socket/')
    const up = net.connect(4000, '127.0.0.1', () => {
      const hdrs = Object.entries({ ...req.headers, host: '127.0.0.1:4000' }).map(([k, v]) => `${k}: ${v}`).join('\r\n')
      up.write(`${req.method} ${target} HTTP/1.1\r\n${hdrs}\r\n\r\n`); if (head?.length) up.write(head)
      up.pipe(socket); socket.pipe(up)
    })
    up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy())
  })
  .listen(54321, '127.0.0.1', () => console.log('gateway :54321'))
