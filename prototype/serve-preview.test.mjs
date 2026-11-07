import assert from 'node:assert/strict';
import test from 'node:test';
import {createPreviewServer} from './serve-preview.mjs';

test('preview serves the new runtime modules without opening arbitrary paths', async () => {
  const server = createPreviewServer();
  server.address = () => ({port: 4174});
  const request = (url, {method = 'GET', host = '127.0.0.1:4174'} = {}) =>
    new Promise(resolve => {
      let status, headers;
      server.emit('request', {url, method, headers: {host}}, {
        setHeader() {},
        writeHead(code, fields) { status = code; headers = fields; },
        end(body) { resolve({status, headers, body}); }
      });
    });

  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(page.headers['Content-Type'], /^text\/html\b/);
  for (const name of ['metal-physical-ui', 'metal-physical-draft', 'project-raw-backup']) {
    const path = '/prototype/' + name + '.mjs';
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers['Content-Type'], 'text/javascript; charset=utf-8');
    assert.ok(response.body.length > 0, path);
  }

  for (const path of ['/README.md', '/.git/HEAD', '/verification/projects/verification.md',
    '/prototype/../README.md', '/prototype/%2e%2e/README.md',
    '/prototype/serve-preview.test.mjs', '/delivery/pwa-client.mjs']) {
    assert.equal((await request(path)).status, 404, path);
  }
  assert.equal((await request('/', {host: 'example.test:4174'})).status, 403);
  assert.equal((await request('/', {method: 'POST'})).status, 405);
  const head = await request('/', {method: 'HEAD'});
  assert.equal(head.status, 200);
  assert.equal(head.body, undefined);
});
