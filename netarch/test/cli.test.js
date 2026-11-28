import test from 'node:test';
import assert from 'node:assert/strict';
import { cliPrompt, executeCliCommand } from '../public/js/cli.js';

const router = {
  id: 'r1',
  type: 'router',
  name: 'R1',
  routes: [{ id: 'rt1', destination: '10.2.0.0/16', nextHop: '192.0.2.2', metric: 2 }],
};

test('CLI : modes IOS simulés et consultation des routes', () => {
  assert.equal(cliPrompt(router, 'user'), 'R1>');
  const enabled = executeCliCommand(router, 'enable');
  assert.equal(enabled.mode, 'privileged');
  const config = executeCliCommand(router, 'configure terminal', enabled.mode);
  assert.equal(config.mode, 'config');
  const routes = executeCliCommand(router, 'show ip route', config.mode);
  assert.match(routes.output, /S\s+10\.2\.0\.0\/16 \[1\/2\] via 192\.0\.2\.2/);
  assert.match(executeCliCommand(router, 'show running-config', 'privileged').output, /ip route 10\.2\.0\.0 255\.255\.0\.0 192\.0\.2\.2 2/);
});

test('CLI : ajoute, met à jour et retire une route statique', () => {
  const add = executeCliCommand(router, 'ip route 10.20.0.0 255.255.0.0 192.0.2.3 5', 'config');
  assert.equal(add.changes.routes.length, 2);
  assert.equal(add.changes.routes[1].destination, '10.20.0.0/16');
  assert.equal(add.changes.routes[1].nextHop, '192.0.2.3');
  assert.equal(add.changes.routes[1].metric, 5);

  const update = executeCliCommand({ ...router, routes: add.changes.routes },
    'ip route 10.20.0.0 255.255.0.0 192.0.2.3 7', 'config');
  assert.equal(update.changes.routes.length, 2);
  assert.equal(update.changes.routes[1].metric, 7);

  const remove = executeCliCommand({ ...router, routes: update.changes.routes },
    'no ip route 10.20.0.0 255.255.0.0 192.0.2.3', 'config');
  assert.deepEqual(remove.changes.routes, router.routes);
});

test('CLI : refuse les masques invalides, routes non canoniques et mauvaises métriques', () => {
  assert.match(executeCliCommand(router, 'ip route 10.20.0.0 255.0.255.0 192.0.2.3', 'config').error, /masque contigu/);
  assert.match(executeCliCommand(router, 'ip route 10.20.1.1 255.255.0.0 192.0.2.3', 'config').error, /adresse réseau canonique/);
  assert.match(executeCliCommand(router, 'ip route 10.20.0.0 255.255.0.0 192.0.2.3 0', 'config').error, /métrique/);
  assert.match(executeCliCommand(router, 'show ip route', 'user').error, /mode user/);
  assert.match(executeCliCommand(router, 'reload', 'privileged').error, /non prise en charge/);
});
