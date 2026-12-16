import { once } from 'node:events';
import { createServer, get, type ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';

type OS = 'android' | 'windows';
export type StreamMode = 'known' | 'unknown' | 'compressed' | 'impossible' | 'wrong-mime' |
  'empty' | 'truncated' | 'oversized' | 'status' | 'interrupted';

// Keep the request, headers and each body write on separate, test-driven gates.
// Wire chunks are not assumed to coincide with the browser's reader.read() calls.
function transfer(mode: StreamMode, source: Buffer) {
  const requested = Promise.withResolvers<string>();
  const closed = Promise.withResolvers<'complete' | 'aborted'>();
  const wire = mode === 'compressed' ? gzipSync(source) :
    mode === 'empty' ? Buffer.alloc(0) :
    mode === 'truncated' ? source.subarray(0, -1) :
    mode === 'oversized' ? Buffer.concat([source, Buffer.of(0)]) :
    mode === 'impossible' ? Buffer.concat([source], 1_500_001) : source;
  let response: ServerResponse | undefined;
  let written = 0;
  let released = false;

  function chunk() {
    if (!response || response.destroyed || released) return;
    const next = Math.min(written + 65_536, wire.length);
    response.write(wire.subarray(written, next));
    written = next;
  }

  function release() {
    released = true;
    if (!response || response.destroyed || response.writableEnded) return;
    if (mode === 'interrupted') response.destroy();
    else response.end(wire.subarray(written));
  }

  function serve(url: string, res: ServerResponse) {
    response = res;
    res.once('close', () => {
      response = undefined;
      closed.resolve(res.writableFinished ? 'complete' : 'aborted');
    });
    res.statusCode = mode === 'status' ? 503 : 200;
    res.setHeader('Content-Type', mode === 'wrong-mime' ? 'text/plain' : 'image/webp');
    if (mode === 'compressed') res.setHeader('Content-Encoding', 'gzip');
    // Explicit chunked framing prevents end(buffer) synthesizing a length.
    if (mode === 'unknown' || mode === 'truncated' || mode === 'oversized')
      res.setHeader('Transfer-Encoding', 'chunked');
    else res.setHeader('Content-Length', wire.length);
    requested.resolve(url);
    if (released) release();
  }

  function discard() {
    // A test can fail before it ever awaits the queued request.
    void requested.promise.catch(() => {});
    requested.reject(new Error('Fixture closed before the selected media was requested'));
    closed.resolve('aborted');
  }

  return { serve, discard, controls: { requested: requested.promise, closed: closed.promise, chunk, release } };
}

// The spec supplies SHA-256-checked contact_after originals. Keep this server
// local to one test and one review build; never expose a control route in Astro.
export async function phaseStream(baseURL: string, os: OS, original: Buffer, other?: Buffer) {
  if (process.env.VIXIE_REVIEW !== '1' || process.env.VIXIE_PUBLIC === '1' ||
      process.env.VERCEL === '1' || Object.hasOwn(process.env, 'VERCEL_URL') ||
      !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/.test(baseURL))
    throw new Error('Phase streams require a local review preview');
  const port = new URL(baseURL).port;
  const sources = { android: os === 'android' ? original : other, windows: os === 'windows' ? original : other };
  const pending: Record<OS, ReturnType<typeof transfer>[]> = { android: [], windows: [] };
  const requests: string[] = [];
  let origin: string;
  let closing: Promise<void> | undefined;

  const server = createServer((req, res) => {
    const path = req.url ?? '';
    const site = req.headers['sec-fetch-site'];
    res.setHeader('Cache-Control', 'no-store');
    if (closing || req.method !== 'GET' || 'http://' + req.headers.host !== origin ||
        (site && site !== 'none' && site !== 'same-origin') ||
        !/^\/(?!\/)[\w./-]*(?:\?[^#\\]*)?$/.test(path) || path.includes('/../')) {
      res.writeHead(403).end();
      return;
    }
    const full = /^\/_astro\/(android|windows)_contact_after\.[\w-]{8}\.webp(?:\?|$)/.exec(path);
    if (full) {
      const url = origin + path;
      requests.push(url);
      const next = !path.includes('?') && pending[full[1] as OS].shift();
      if (next) next.serve(url, res);
      else res.writeHead(409).end();
      return;
    }

    // Serve the real built document and its light assets. Never forward a
    // caller-supplied origin, cookies, credentials, redirects or preload links.
    res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; base-uri 'self'");
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    const upstream = get({ hostname: '127.0.0.1', port, path, agent: false }, incoming => {
      res.statusCode = incoming.statusCode ?? 502;
      for (const key of ['content-type', 'content-length', 'content-encoding']) {
        const value = incoming.headers[key];
        if (value !== undefined) res.setHeader(key, value);
      }
      incoming.on('error', () => res.destroy());
      incoming.pipe(res);
    });
    upstream.on('error', () => res.destroy());
    res.once('close', () => upstream.destroy());
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a loopback TCP listener');
  origin = 'http://127.0.0.1:' + address.port;

  function hold(mode: StreamMode = 'known', platform: OS = os) {
    const source = sources[platform];
    if (closing || !source) throw new Error('No active fixture for ' + platform);
    const item = transfer(mode, source);
    pending[platform].push(item);
    return item.controls;
  }

  function close() {
    return closing ??= new Promise<void>(resolve => {
      for (const queue of Object.values(pending))
        for (const item of queue.splice(0)) item.discard();
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }

  return { origin, requests, hold, close };
}
