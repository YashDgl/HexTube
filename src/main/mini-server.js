'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

/**
 * Serve the mini-player renderer from a loopback HTTP origin. YouTube's embed
 * player rejects `file://` parents with error 153 because they have no usable
 * referrer; a plain http://127.0.0.1 origin fixes that without exposing the
 * renderer to the network.
 */
function createMiniServer(rendererDir) {
  const root = path.resolve(rendererDir);
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;

  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        res.end();
        return;
      }

      const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname;
      try {
        pathname = decodeURIComponent(requestUrl.pathname);
      } catch {
        res.writeHead(400);
        res.end();
        return;
      }

      if (pathname === '/' || pathname === '') pathname = '/mini/index.html';
      if (pathname.includes('\0')) {
        res.writeHead(400);
        res.end();
        return;
      }

      const target = path.resolve(root, '.' + pathname);
      if (target !== root && !target.startsWith(rootPrefix)) {
        res.writeHead(403);
        res.end();
        return;
      }

      fs.stat(target, (err, stat) => {
        if (err || !stat.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }

        const type = MIME_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Length': stat.size,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(target);
        stream.on('error', () => res.destroy());
        stream.pipe(res);
      });
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });

  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      resolve({
        port,
        url: `http://127.0.0.1:${port}/mini/index.html`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(0, '127.0.0.1');
  });
}

module.exports = { createMiniServer };
