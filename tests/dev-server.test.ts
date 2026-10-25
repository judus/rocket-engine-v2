import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

void test('development server serves the built checkout without caching modules', async () => {
  const server = spawn(
    'python3',
    ['-u', 'scripts/dev-server.py', '--port', '0'],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  try {
    const url = await new Promise<string>((resolve, reject) => {
      let output = '';
      server.once('error', reject);
      server.once('exit', (code) =>
        reject(
          new Error(`Development server exited before readiness: ${code}`),
        ),
      );
      server.stdout.on('data', (chunk) => {
        output += String(chunk);
        const match = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(output);
        if (match) resolve(match[0]);
      });
    });
    for (const path of [
      'games/farwake/',
      'dist/games/farwake/input/FlightInput.js',
    ]) {
      const response = await fetch(new URL(path, url));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.ok((await response.text()).length > 100);
    }
  } finally {
    const closed = once(server, 'close');
    server.kill('SIGTERM');
    await closed;
  }
});
