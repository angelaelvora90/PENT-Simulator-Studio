import test from 'node:test';
import assert from 'node:assert/strict';
import { parseServiceList } from '../public/js/services.js';

test('parseServiceList normalizes TCP/UDP services and removes duplicates', () => {
  assert.deepEqual(parseServiceList('TCP/443, udp/53 tcp/443'), {
    valid: true,
    services: [{ protocol: 'tcp', port: 443 }, { protocol: 'udp', port: 53 }],
  });
  assert.deepEqual(parseServiceList(''), { valid: true, services: [] });
});

test('parseServiceList rejects unsupported protocols and invalid ports', () => {
  for (const value of ['icmp/8', 'tcp/0', 'udp/65536', 'tcp/https', 'tcp/80;bogus']) {
    assert.equal(parseServiceList(value).valid, false, value);
  }
});
