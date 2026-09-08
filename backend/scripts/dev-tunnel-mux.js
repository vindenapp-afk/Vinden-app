#!/usr/bin/env node
/*
 * dev-tunnel-mux -- one public hostname, two local services.
 *
 * WHY THIS EXISTS
 * ---------------
 * A compiled APK needs BOTH the API (:3000) and MinIO (:9000) reachable from the
 * phone. ngrok's free plan grants exactly one static domain and no longer issues
 * random URLs, so starting two tunnels silently binds BOTH to that one hostname.
 * ngrok then pools them and load-balances -- so roughly half of every request
 * lands on the wrong service. The symptom is maddening: MinIO answers API calls
 * with `403 AccessDenied` XML (it reads /api/v1/auth/me as bucket "api"), the app
 * reports "Api request failed", and yet curl-ing /health returns perfect JSON
 * because that request happened to be routed the other way.
 *
 * This proxy removes the ambiguity. ngrok tunnels only this port, and we route by
 * path -- which is unambiguous here because the API serves nothing outside
 * /api/* (global prefix api/v1, Swagger at api/docs) and /socket.io/*.
 *
 * TWO THINGS THAT MUST NOT CHANGE, or the whole point is lost:
 *
 * 1. THE PATH IS FORWARDED VERBATIM. MinIO presigned URLs are path-style
 *    (forcePathStyle in storage.service.ts), e.g. /hatch-uploads/<key>, and SigV4
 *    signs the path. Strip or rewrite a prefix and every upload fails signature
 *    validation rather than merely 404ing.
 *
 * 2. THE HOST HEADER IS FORWARDED VERBATIM. SigV4 signs `host` too, and the
 *    backend presigns against S3_ENDPOINT (the ngrok domain). Rewriting Host to
 *    localhost:9000 here would invalidate every signature.
 *
 * Because both are preserved, EXPO_PUBLIC_API_URL and S3_ENDPOINT keep the exact
 * values they already have -- an installed APK does not need rebuilding.
 *
 * Env: MUX_PORT (4100), MUX_API_PORT (3000), MUX_MINIO_PORT (9000), MUX_QUIET.
 */

'use strict';

const http = require('http');
const net = require('net');

const PORT = Number(process.env.MUX_PORT || 4100);
const API_PORT = Number(process.env.MUX_API_PORT || 3000);
const MINIO_PORT = Number(process.env.MUX_MINIO_PORT || 9000);
const QUIET = process.env.MUX_QUIET === '1';

const UPSTREAM_HOST = '127.0.0.1';

/**
 * Anything the NestJS app owns. Matched on the raw request target, so the
 * query string never affects routing. Everything else belongs to MinIO --
 * default-to-storage is the safe side, since bucket paths are open-ended
 * while the API's surface is a closed, known set of prefixes.
 */
function isApiPath(url) {
  const path = url.split('?')[0];
  return (
    path === '/api' ||
    path.startsWith('/api/') ||
    path === '/socket.io' ||
    path.startsWith('/socket.io/')
  );
}

function targetPort(url) {
  return isApiPath(url) ? API_PORT : MINIO_PORT;
}

function label(port) {
  return port === API_PORT ? 'api  ' : 'minio';
}

function log(line) {
  if (!QUIET) console.log(line);
}

const server = http.createServer((req, res) => {
  const port = targetPort(req.url);

  const upstream = http.request(
    {
      host: UPSTREAM_HOST,
      port,
      method: req.method,
      path: req.url,
      // Verbatim -- see note 2 above. Node lowercases names but preserves values.
      headers: req.headers,
    },
    (upRes) => {
      log(`  ${label(port)} ${String(upRes.statusCode).padEnd(3)} ${req.method} ${req.url}`);
      res.writeHead(upRes.statusCode, upRes.headers);
      upRes.pipe(res);
    },
  );

  upstream.on('error', (err) => {
    const who = port === API_PORT ? 'API' : 'MinIO';
    log(`  ${label(port)} ERR ${req.method} ${req.url} -- ${err.code || err.message}`);
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json' });
    }
    res.end(
      JSON.stringify({
        error: 'bad_gateway',
        message: `dev-tunnel-mux could not reach ${who} on :${port} (${err.code || err.message}). Is it running?`,
      }),
    );
  });

  req.pipe(upstream);
});

/*
 * Socket.IO upgrades to a raw WebSocket, which http.createServer will not proxy
 * on its own -- without this the handshake 101s and then hangs. Replay the
 * request line and headers byte-for-byte, then let the two sockets talk.
 */
server.on('upgrade', (req, socket, head) => {
  const port = targetPort(req.url);
  const upstream = net.connect(port, UPSTREAM_HOST, () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(lines.join('\r\n') + '\r\n\r\n');
    if (head && head.length) upstream.write(head);
    log(`  ${label(port)} UPG     ${req.url}`);
    socket.pipe(upstream).pipe(socket);
  });

  const drop = () => socket.destroy();
  upstream.on('error', drop);
  socket.on('error', () => upstream.destroy());
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`dev-tunnel-mux listening on http://127.0.0.1:${PORT}`);
  console.log(`  /api/*, /socket.io/*  ->  :${API_PORT}   (NestJS)`);
  console.log(`  everything else       ->  :${MINIO_PORT}   (MinIO, path-style)`);
  console.log('');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`dev-tunnel-mux: port ${PORT} is already in use.`);
    console.error('Another mux is probably still running -- close its window, or set MUX_PORT.');
  } else {
    console.error(`dev-tunnel-mux: ${err.message}`);
  }
  process.exit(1);
});
