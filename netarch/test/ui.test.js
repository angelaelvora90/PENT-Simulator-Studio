// Test de bout en bout du front : charge public/index.html dans un DOM réel,
// exécute app.js et vérifie le rendu SVG, les panneaux et les interactions.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  test('front-end (ignoré : jsdom absent, lancer `npm install`)', { skip: true }, () => {});
}

if (JSDOM) {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  var dom = new JSDOM(html, {
    url: 'http://localhost:3000/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  after(() => { try { dom.window.close(); } catch { /* déjà fermée */ } });

  // API navigateur absentes de jsdom mais nécessaires au canvas.
  window.Element.prototype.setPointerCapture = function noop() {};
  window.Element.prototype.releasePointerCapture = function noop() {};
  window.document.elementFromPoint = () => null;
  window.confirm = () => true;
  window.alert = () => {};

  for (const key of [
    'window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node',
    'SVGElement', 'Event', 'MouseEvent', 'CustomEvent', 'Image', 'XMLSerializer',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Blob',
  ]) {
    if (window[key] === undefined) continue;
    try {
      globalThis[key] = window[key];
    } catch {
      Object.defineProperty(globalThis, key, { value: window[key], configurable: true, writable: true });
    }
  }
  globalThis.window = window;
  globalThis.document = window.document;

  const { state, addNode, makeNode, addLink, makeLink, undo, redo, select, emit, loadProject, normalizeProject } =
    await import('../public/js/state.js');
  const { render } = await import('../public/js/render.js');
  const { refresh, setTab } = await import('../public/js/panels.js');
  const { presetPme } = await import('../public/js/presets.js');
  const { DEVICES } = await import('../public/js/devices.js');
  const { buildMarkdown, buildSvgString } = await import('../public/js/export.js');
  const { buildVisualReportMarkup, buildVisualReportHtml } = await import('../public/js/report.js');
  const { buildDeviceDetailsMarkup } = await import('../public/js/device-details.js');
  const { simulateNetworkFlow } = await import('../public/js/audit.js');
  const { auditProject } = await import('../public/js/audit.js');
  await import('../public/js/app.js');

  const $ = (sel) => window.document.querySelector(sel);
  const $$ = (sel) => [...window.document.querySelectorAll(sel)];
  const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  // Laisse passer le requestAnimationFrame de démarrage.
  await new Promise((r) => setTimeout(r, 30));

  test('l’accueil est épuré et propose de découvrir un modèle', async () => {
    assert.ok(document.body.classList.contains('welcome-mode'));
    assert.equal(state.project.nodes.length, 0);
    assert.equal(state.project.author, 'NTACE');
    assert.ok($('#welcome-create'));
    assert.ok($('#welcome-demo'));
    assert.ok($('#welcome-templates'));
    assert.ok($('#welcome-import'));
    assert.ok($('#welcome-resume').hidden);
    click($('#welcome-templates'));
    assert.ok($('#menu-preset').classList.contains('open'));
    click(document.body);
    assert.ok(!$('#menu-preset').classList.contains('open'));

    click($('#welcome-demo'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    const expected = presetPme();
    assert.ok(!document.body.classList.contains('welcome-mode'));
    assert.equal(state.project.nodes.length, expected.nodes.length);
    assert.equal($$('#canvas-svg .node').length, expected.nodes.length);
    assert.equal($$('#canvas-svg .link').length, expected.links.length);
    assert.equal($$('#canvas-svg .zone').length, expected.zones.length);
  });

  test('chaque équipement affiche son nom, son IP et son port de liaison', () => {
    const node = $$('#canvas-svg .node').find((g) => g.dataset.id === 'n-web');
    assert.ok(node, 'le nœud WEB-01 doit être rendu');
    assert.equal(node.querySelector('.nd-name').textContent, 'WEB-01');
    assert.match(node.querySelector('.nd-sub').textContent, /10\.0\.3\.10/);
    assert.ok(node.querySelector('.nd-port'), 'poignée de liaison présente');
    assert.match(node.getAttribute('transform'), /translate\(/);
  });

  test('la palette propose tout le catalogue', () => {
    assert.equal($$('#palette-items .pal-item').length, DEVICES.length);
    assert.ok($('#palette-items [data-device="firewall"]'));
    assert.match($('.palette-heading').textContent, /Équipements/);
    assert.match($('.palette-heading').textContent, /cliquez dans le schéma/);
    assert.match($('#palette-count').textContent, new RegExp(`${DEVICES.length} types`));
  });

  test('la recherche de la palette filtre le catalogue', () => {
    const input = $('#palette-search');
    input.value = 'pare-feu';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal($$('#palette-items .pal-item').length, 1);
    input.value = '';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal($$('#palette-items .pal-item').length, DEVICES.length);
  });

  test('le support choisi sur le schéma est utilisé pour la nouvelle liaison', () => {
    loadProject({
      nodes: [
        { id: 'link-a', type: 'switch', x: 40, y: 40, name: 'SW-A' },
        { id: 'link-b', type: 'server', x: 260, y: 40, name: 'SRV-B' },
      ],
      links: [],
    });
    render();
    setTab('props');

    const picker = $('#link-media-select');
    for (const media of ['copper', 'fiber-mm', 'fiber-sm', 'wifi', 'vpn', 'serial']) {
      assert.ok([...picker.options].some((option) => option.value === media), `support ${media} proposé`);
    }
    picker.value = 'wifi';
    picker.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(state.ui.linkMedia, 'wifi');

    const svg = $('#canvas-svg');
    const sourcePort = svg.querySelector('[data-id="link-a"] .nd-port');
    const destination = svg.querySelector('[data-id="link-b"]');
    document.elementFromPoint = () => destination;
    sourcePort.dispatchEvent(new window.MouseEvent('pointerdown', {
      bubbles: true, button: 0, clientX: 100, clientY: 130,
    }));
    svg.dispatchEvent(new window.MouseEvent('pointermove', {
      bubbles: true, button: 0, clientX: 300, clientY: 100,
    }));
    svg.dispatchEvent(new window.MouseEvent('pointerup', {
      bubbles: true, button: 0, clientX: 300, clientY: 100,
    }));
    document.elementFromPoint = () => null;

    assert.equal(state.project.links.length, 1);
    assert.equal(state.project.links[0].media, 'wifi');
    assert.equal(state.selection.kind, 'link');
    assert.equal($('#panel-body [data-f="media"]').value, 'wifi');

    document.elementFromPoint = () => null;
    picker.value = 'copper';
    picker.dispatchEvent(new window.Event('change', { bubbles: true }));
    loadProject(presetPme());
  });

  test('sélectionner un équipement alimente l’inspecteur', () => {
    select('node', 'n-fw');
    emit('selection');
    const nameField = $('#panel-body [data-f="name"]');
    assert.equal(nameField.value, 'FW-BORDURE');
    assert.ok($('#panel-body [data-f="ip"]'));
    assert.ok($('#panel-body [data-act="goto-firewall"]'), 'bouton vers les règles de pare-feu');
    assert.ok($('#panel-body .panel-head [data-act="delete"]'), 'suppression visible en haut des propriétés');
  });

  test('configurer une liaison et ouvrir les détails d’un équipement au double-clic', () => {
    const migrated = normalizeProject({
      nodes: [{ id: 'legacy-a', type: 'switch', x: 0, y: 0 }, { id: 'legacy-b', type: 'switch', x: 200, y: 0 }],
      links: [{ id: 'legacy-trunk', a: 'legacy-a', b: 'legacy-b', media: 'trunk', vlan: 'trunk' }],
    });
    assert.equal(migrated.author, 'NTACE');
    assert.equal(migrated.links[0].media, 'copper');
    assert.equal(migrated.links[0].vlanMode, 'trunk');
    assert.equal(migrated.links[0].vlan, '');
    loadProject(presetPme());
    setTab('props');
    const link = state.project.links.find((candidate) => candidate.media === 'copper');
    select('link', link.id);
    emit('selection');
    assert.ok($('#panel-body [data-f="media"]'));
    assert.ok($('#panel-body [data-f="vlanMode"]'));
    assert.match($('#panel-body [data-media-description]').textContent, /Support physique/);
    const media = $('#panel-body [data-f="media"]');
    media.value = 'fiber-sm';
    media.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(link.media, 'fiber-sm');
    assert.match($('#panel-body [data-media-description]').textContent, /longues distances/);
    const vlanMode = $('#panel-body [data-f="vlanMode"]');
    vlanMode.value = 'trunk';
    vlanMode.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(link.vlanMode, 'trunk');
    assert.ok($('#panel-body [data-f="mtu"]'));
    assert.ok($('#panel-body [data-f="latencyMs"]'));

    state.project.nodes.find((node) => node.id === 'n-web').services = 'tcp/443, udp/53';
    state.ui.simulationMeta = { from: 'n-pc1', to: 'n-web', service: 'tcp/443', mode: 'service', at: state.project.scenario.at };
    state.ui.simulation = simulateNetworkFlow(state.project, 'n-pc1', 'n-web', 'tcp/443');
    const node = $('#canvas-svg [data-kind="node"][data-id="n-web"]');
    node.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    assert.equal($('#device-details-overlay').hidden, false);
    assert.match($('#device-details-content').textContent, /WEB-01/);
    assert.match($('#device-details-content').textContent, /TCP \/ 443/);
    click($('#device-details-content [data-device-page="traffic"]'));
    assert.equal($('#device-details-content [data-device-content="traffic"]').hidden, false);
    assert.match($('#device-details-content [data-device-content="traffic"]').textContent, /aucun paquet n’est réellement émis/);
    click($('#device-details-content [data-device-page="config"]'));
    click($('#device-details-content [data-detail-config]'));
    assert.equal($('#device-details-overlay').hidden, true);
    assert.equal(state.selection.id, 'n-web');
    const services = $('#panel-body [data-services-config]');
    assert.ok(services);
    services.value = 'tcp/https';
    services.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(state.project.nodes.find((item) => item.id === 'n-web').services, 'tcp/443, udp/53');
    services.value = 'tcp/22, udp/53';
    services.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(state.project.nodes.find((item) => item.id === 'n-web').services, 'tcp/22, udp/53');
  });

  test('le projet guide vers la palette pour ajouter un équipement', () => {
    setTab('props');
    select(null, null);
    emit('selection');
    assert.match($('#panel-body').textContent, /choisissez un équipement dans la palette/);
    click($('#panel-body [data-act="focus-palette"]'));
    assert.equal(window.document.activeElement, $('#palette-search'));
    select('node', 'n-fw');
    emit('selection');
  });

  test('créer des réseaux nommés depuis les formulaires Projet et Adressage', () => {
    setTab('props');
    select(null, null);
    emit('selection');
    const before = state.project.zones.length;
    const projectForm = $('#panel-body [data-zone-create]:not([data-cidr-source])');
    projectForm.querySelector('[name="zone-name"]').value = 'Test réseau';
    projectForm.querySelector('[name="zone-cidr"]').value = '10.0.1.0/24';
    projectForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(state.project.zones.length, before, 'un préfixe chevauché est refusé');

    projectForm.querySelector('[name="zone-cidr"]').value = '172.31.240.0/24';
    projectForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(state.project.zones.length, before + 1);
    assert.deepEqual(
      [state.project.zones.at(-1).name, state.project.zones.at(-1).cidr],
      ['Test réseau', '172.31.240.0/24'],
    );
    assert.equal(undo(), true);
    assert.equal(state.project.zones.length, before);

    setTab('subnet');
    $('#subnet-input').value = '172.31.241.0/24';
    $('#subnet-input').dispatchEvent(new window.Event('input', { bubbles: true }));
    const subnetForm = $('#panel-body [data-zone-create][data-cidr-source="subnet"]');
    subnetForm.querySelector('[name="zone-name"]').value = 'Atelier';
    subnetForm.querySelector('[name="zone-vlan"]').value = '41';
    subnetForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.deepEqual(
      [state.project.zones.at(-1).name, state.project.zones.at(-1).cidr, state.project.zones.at(-1).vlan],
      ['Atelier', '172.31.241.0/24', '41'],
    );
    assert.equal(undo(), true);
    assert.equal(state.project.zones.length, before);
    loadProject(presetPme());
    setTab('props');
    select('node', 'n-fw');
    emit('selection');
  });

  test('ajouter un équipement nommé et le raccorder au réseau depuis le formulaire', () => {
    loadProject(presetPme());
    setTab('props');
    select(null, null);
    emit('selection');
    const dmz = state.project.zones.find((zone) => zone.id === 'z-dmz');
    const originalHeight = dmz.h;
    const form = $('#panel-body [data-equipment-create]');
    form.querySelector('[name="asset-name"]').value = 'Serveur-finance-01';
    form.querySelector('[name="asset-type"]').value = 'server';
    form.querySelector('[name="asset-zone"]').value = 'z-dmz';
    form.querySelector('[name="asset-ip"]').value = '10.0.3.50';
    form.querySelector('[name="asset-parent"]').value = 'n-sw-dmz';
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

    assert.equal(state.project.nodes.some((node) => node.name === 'Serveur-finance-01'), false);
    assert.equal(dmz.h, originalHeight, 'une zone pleine ne doit pas déborder sur le réseau voisin');
    assert.match($('#toast').textContent, /manque de place/);

    form.querySelector('[name="asset-name"]').value = 'CAM-AJOUTEE';
    form.querySelector('[name="asset-type"]').value = 'camera';
    form.querySelector('[name="asset-zone"]').value = 'z-iot';
    form.querySelector('[name="asset-ip"]').value = '10.0.7.50';
    form.querySelector('[name="asset-parent"]').value = 'n-core';
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

    const added = state.project.nodes.find((node) => node.name === 'CAM-AJOUTEE');
    assert.ok(added);
    assert.equal(added.ip, '10.0.7.50');
    assert.equal(added.vlan, '70');
    assert.equal(auditProject(state.project).findings.some((finding) =>
      finding.rule === 'ip-out-of-zone' && finding.targets.includes(added.id),
    ), false, 'le nouvel équipement doit rester dans le plan d’adressage de sa zone');
    assert.equal(state.project.links.some((link) =>
      (link.a === added.id && link.b === 'n-core') || (link.b === added.id && link.a === 'n-core'),
    ), true);
    assert.equal(undo(), true, 'un seul annuler retire l’équipement et sa liaison');
    assert.equal(state.project.nodes.some((node) => node.id === added.id), false);
    assert.equal(state.project.links.some((link) => link.a === added.id || link.b === added.id), false);
    select('node', 'n-fw');
    emit('selection');
  });

  test('modifier un champ met à jour l’équipement et le canvas', () => {
    const input = $('#panel-body [data-f="name"]');
    input.value = 'FW-EDGE-01';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(state.project.nodes.find((n) => n.id === 'n-fw').name, 'FW-EDGE-01');
    const node = $$('#canvas-svg .node').find((g) => g.dataset.id === 'n-fw');
    assert.equal(node.querySelector('.nd-name').textContent, 'FW-EDGE-01');
  });

  test('annuler restaure la valeur précédente', () => {
    assert.equal(undo(), true);
    assert.equal(state.project.nodes.find((n) => n.id === 'n-fw').name, 'FW-BORDURE');
    assert.equal(redo(), true);
    assert.equal(state.project.nodes.find((n) => n.id === 'n-fw').name, 'FW-EDGE-01');
    undo();
  });

  test('l’onglet Pare-feu liste les règles et refuse par défaut', () => {
    setTab('firewall');
    assert.equal($$('#panel-body .rule').length, 9);
    assert.ok($('#panel-body [data-act="analyze"]'));
    // Analyseur de trajet : Internet → WEB-01 en SSH doit être bloqué.
    const from = $('#panel-body [data-path="from"]');
    const to = $('#panel-body [data-path="to"]');
    const service = $('#panel-body [data-path="service"]');
    from.value = 'n-int';
    to.value = 'n-web';
    service.value = 'tcp/22';
    click($('#panel-body [data-act="analyze"]'));
    assert.match($('#path-result').textContent, /Trajet bloqué/);
    assert.match($('#path-result').textContent, /refus par défaut/);
  });

  test('le laboratoire simule un ping et met le chemin en évidence', () => {
    setTab('simulation');
    const source = $('#panel-body [data-sim-source]');
    const destination = $('#panel-body [data-sim-destination]');
    source.value = 'n-pc1';
    destination.value = 'n-db';
    click($('#panel-body [data-sim-mode="ping"]'));
    assert.match($('#simulation-result').textContent, /Flux autorisé/);
    assert.match($('#simulation-result').textContent, /SW-COEUR/);
    assert.ok($('#canvas-svg .link.simulation-allowed'), 'les liaisons du chemin sont mises en évidence');
  });

  test('le laboratoire indique un refus du pare-feu', () => {
    setTab('simulation');
    $('#panel-body [data-sim-source]').value = 'n-int';
    $('#panel-body [data-sim-destination]').value = 'n-db';
    $('#panel-body [data-sim-service]').value = 'tcp/445';
    click($('#panel-body [data-sim-mode="service"]'));
    assert.match($('#simulation-result').textContent, /Flux bloqué/);
    assert.match($('#simulation-result').textContent, /refus par défaut/);
    assert.ok($('#canvas-svg .node.simulation-denied'));
  });

  test('les tests de sécurité simulés restent locaux et limités au modèle', () => {
    loadProject(presetPme());
    setTab('simulation');
    const scope = $('#panel-body [data-pentest-target]');
    scope.value = 'n-web';
    click($('#panel-body [data-run-pentest]'));
    assert.ok($('#panel-body #pentest-result').textContent.includes('Équipement : WEB-01'));
    assert.match($('#panel-body #pentest-result').textContent, /Aucun système externe n’a été contacté/);
    assert.ok($('#panel-body #pentest-result').querySelector('.pentest-findings'));
  });

  test('le scénario daté applique les périodes planifiées sur les équipements', () => {
    loadProject(presetPme());
    setTab('props');
    select('node', 'n-db');
    emit('selection');
    click($('#panel-body [data-act="add-availability"]'));
    const start = $('#panel-body [data-availability-field="start"]');
    const end = $('#panel-body [data-availability-field="end"]');
    const availabilityState = $('#panel-body [data-availability-field="state"]');
    start.value = '2026-03-10T09:00';
    start.dispatchEvent(new window.Event('change', { bubbles: true }));
    end.value = '2026-03-10T10:00';
    end.dispatchEvent(new window.Event('change', { bubbles: true }));
    availabilityState.value = 'down';
    availabilityState.dispatchEvent(new window.Event('change', { bubbles: true }));

    setTab('simulation');
    $('#panel-body [data-sim-source]').value = 'n-pc1';
    $('#panel-body [data-sim-destination]').value = 'n-db';
    const location = $('#panel-body [data-scenario-field="location"]');
    location.value = 'Siège de Douala';
    location.dispatchEvent(new window.Event('change', { bubbles: true }));
    const at = $('#panel-body [data-scenario-field="at"]');
    at.value = '2026-03-10T09:30';
    at.dispatchEvent(new window.Event('change', { bubbles: true }));
    click($('#panel-body [data-sim-mode="ping"]'));
    assert.match($('#simulation-result').textContent, /hors service à la date simulée/);
    assert.match($('#simulation-result').textContent, /Siège de Douala/);

    at.value = '2026-03-10T10:00';
    at.dispatchEvent(new window.Event('change', { bubbles: true }));
    click($('#panel-body [data-sim-mode="ping"]'));
    assert.match($('#simulation-result').textContent, /Flux autorisé/);
  });

  test('configurer et supprimer une route statique dans l’inspecteur', () => {
    setTab('props');
    select('node', 'n-core');
    emit('selection');
    assert.ok($('#panel-body .route-config'));
    click($('#panel-body [data-act="add-route"]'));

    const destination = $('#panel-body [data-route-field="destination"]');
    const nextHop = $('#panel-body [data-route-field="nextHop"]');
    const metric = $('#panel-body [data-route-field="metric"]');
    destination.value = '10.20.0.0/16';
    destination.dispatchEvent(new window.Event('input', { bubbles: true }));
    nextHop.value = '10.0.0.1';
    nextHop.dispatchEvent(new window.Event('input', { bubbles: true }));
    metric.value = '5';
    metric.dispatchEvent(new window.Event('change', { bubbles: true }));

    const core = state.project.nodes.find((node) => node.id === 'n-core');
    assert.deepEqual(core.routes.map(({ destination: cidr, nextHop: gateway, metric: cost }) => [cidr, gateway, cost]), [
      ['10.20.0.0/16', '10.0.0.1', 5],
    ]);
    click($('#panel-body [data-act="remove-route"]'));
    assert.equal(core.routes.length, 0);
  });

  test('le terminal IOS configure une route utilisée par la simulation et accepte annuler', () => {
    setTab('props');
    select('node', 'n-core');
    emit('selection');
    const run = (command) => {
      const input = $('#panel-body [data-cli-command]');
      input.value = command;
      $('#panel-body [data-cli-form]').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    };

    run('enable');
    run('configure terminal');
    run('ip route 0.0.0.0 0.0.0.0 10.0.0.1');
    run('show ip route');
    const core = state.project.nodes.find((node) => node.id === 'n-core');
    assert.deepEqual(core.routes.map(({ destination, nextHop }) => [destination, nextHop]), [['0.0.0.0/0', '10.0.0.1']]);
    assert.match($('#panel-body [data-cli-output]').textContent, /S\s+0\.0\.0\.0\/0 \[1\/1\] via 10\.0\.0\.1/);

    setTab('simulation');
    $('#panel-body [data-sim-source]').value = 'n-pc1';
    $('#panel-body [data-sim-destination]').value = 'n-int';
    click($('#panel-body [data-sim-mode="service"]'));
    assert.match($('#simulation-result').textContent, /Flux autorisé/);
    assert.ok(state.ui.simulation.pathNodes.includes('n-core'));

    setTab('props');
    run('no ip route 0.0.0.0 0.0.0.0 10.0.0.1');
    assert.equal(core.routes.length, 0);
    assert.equal(undo(), true);
    assert.equal(state.project.nodes.find((node) => node.id === 'n-core').routes.length, 1);
    assert.ok($('#panel-body [data-route-field="destination"]'));
  });

  test('l’onglet Adressage calcule un préfixe CIDR', () => {
    setTab('subnet');
    const input = $('#subnet-input');
    input.value = '172.16.4.0/22';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    const text = $('#subnet-out').textContent;
    assert.match(text, /172\.16\.4\.0/);
    assert.match(text, /255\.255\.252\.0/);
    assert.match(text, /1022 utiles/);
    assert.ok($$('#split-out .kv span').length >= 4);
    const gateway = $('#subnet-gateway');
    gateway.value = '172.16.4.1';
    gateway.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.match($('#subnet-out').textContent, /Valide dans 172\.16\.4\.0\/22/);
    state.project.nodes.find((node) => node.id === 'n-core').routes = [
      { id: 'rt-address-test', destination: '10.20.0.0/16', nextHop: '10.0.0.1', metric: 2 },
    ];
    setTab('subnet');
    assert.match($('#route-summary').textContent, /10\.20\.0\.0\/16/);
    assert.match($('#route-summary').textContent, /SW-COEUR/);
    assert.match($('#route-summary').textContent, /Actif/);
  });

  test('l’onglet Audit affiche un score et des constats cliquables', () => {
    setTab('audit');
    const score = Number($('.score-txt b').textContent);
    assert.ok(score > 0 && score <= 100, `score = ${score}`);
    assert.ok($$('#panel-body .finding').length >= 1);
    const first = $('#panel-body .finding');
    assert.ok(first.dataset.target !== undefined);
  });

  test('ajouter puis supprimer un équipement met à jour le rendu', () => {
    setTab('props');
    const before = state.project.nodes.length;
    const node = addNode(makeNode('printer', 40, 900, { name: 'MFP-TEST', ip: '10.0.1.200' }));
    render();
    assert.equal(state.project.nodes.length, before + 1);
    assert.equal($$('#canvas-svg .node').length, before + 1);

    const link = addLink(makeLink('n-sw1', node.id, { vlan: '10' }));
    render();
    assert.ok(link);
    assert.equal($$('#canvas-svg .link').length, presetPme().links.length + 1);

    select('node', node.id);
    emit('selection');
    click($('#panel-body [data-act="delete"]'));
    assert.equal(state.project.nodes.length, before);
    assert.equal($$('#canvas-svg .link').length, presetPme().links.length);
  });

  test('le projet se recharge et l’export Markdown est complet', () => {
    loadProject(presetPme());
    state.project.scenario = { environment: 'datacenter', location: 'Douala', at: '2026-03-10T09:30' };
    state.project.nodes.find((node) => node.id === 'n-web').availability = [
      { start: '2026-03-10T09:00', end: '2026-03-10T10:00', state: 'down' },
    ];
    state.project.nodes.find((node) => node.id === 'n-core').routes = [
      { id: 'rt-export', destination: '10.20.0.0/16', nextHop: '10.0.0.1', metric: 5 },
    ];
    render();
    const md = buildMarkdown();
    assert.match(md, /# PME — Siège 40 postes/);
    assert.match(md, /\*\*Auteur :\*\* NTACE/);
    assert.match(md, /\*\*Scénario :\*\* Centre de données · Douala · 2026-03-10T09:30/);
    assert.match(md, /## 2\. Inventaire des équipements/);
    assert.match(md, /\| WEB-01 \| Serveur \| DMZ \| 10\.0\.3\.10 \| 30 \|/);
    assert.match(md, /Services simulés/);
    assert.match(md, /Mode VLAN/);
    assert.match(md, /## 4\. Routage statique/);
    assert.match(md, /10\.20\.0\.0\/16 \| 10\.0\.0\.1 \| 5/);
    assert.match(md, /## 5\. Politique de filtrage/);
    assert.match(md, /## 6\. Audit de conformité — score \d+\/100/);
    assert.match(md, /## Disponibilités planifiées/);
    assert.match(md, /WEB-01 \| 2026-03-10T09:00 \| 2026-03-10T10:00 \| Hors service/);

    const svg = buildSvgString();
    assert.match(svg, /<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.equal((svg.match(/xmlns=/g) || []).length, 1, 'une seule déclaration xmlns (XML valide)');
    assert.equal((svg.match(/class="node /g) || []).length, state.project.nodes.length);
    assert.equal((svg.match(/class="link /g) || []).length, state.project.links.length);
    assert.equal((svg.match(/class="zone"/g) || []).length, state.project.zones.length);
    assert.match(svg, /viewBox="0 0 \d+ \d+"/);
    assert.match(svg, /feDropShadow/, 'la casse du filtre SVG est préservée');
    assert.doesNotMatch(svg, /class="nd-port"/, 'les poignées d’interface ne doivent pas être exportées');
  });

  test('la barre d’état reflète le contenu du schéma', () => {
    refresh('project');
    const text = $('#status-bar').textContent;
    assert.match(text, /21 équipements/);
    assert.match(text, /20 liaisons/);
    assert.match(text, /5 zones/);
  });

  test('Enregistrer ouvre la synthèse visuelle du projet et offre le retour éditeur', () => {
    loadProject(presetPme());
    state.project.nodes.find((node) => node.id === 'n-core').routes = [
      { id: 'rt-report-test', destination: '10.20.0.0/16', nextHop: '10.0.0.1', metric: 2 },
    ];
    render();
    click($('#btn-save'));

    assert.ok($('#app').classList.contains('report-mode'));
    assert.equal($('#report-view').hidden, false);
    assert.ok(JSON.parse(window.localStorage.getItem('bantucrea.netarch.project.v1')).nodes.length > 0);
    assert.match($('#report-view').textContent, /Topologie du réseau/);
    assert.match($('#report-view').textContent, /Table des routes statiques/);
    assert.match($('#report-view').textContent, /Équipements et connexions/);
    assert.ok($('#report-view svg'), 'la topologie SVG est intégrée au rapport');
    assert.equal($$('#report-view [data-report-page]').length, 4);
    assert.equal($('#report-view [data-report-content="addressing"]').hidden, true);
    click($('#report-view [data-report-page="addressing"]'));
    assert.equal($('#report-view [data-report-content="overview"]').hidden, true);
    assert.equal($('#report-view [data-report-content="addressing"]').hidden, false);
    assert.equal($('#report-view [data-report-page="addressing"]').getAttribute('aria-pressed'), 'true');
    assert.match($('#report-view [data-report-content="addressing"]').textContent, /10\.20\.0\.0\/16/);
    click($('#report-view [data-report-page="inventory"]'));
    assert.equal($('#report-view [data-report-content="inventory"]').hidden, false);
    assert.match($('#report-view [data-report-content="inventory"]').textContent, /WEB-01/);

    const standalone = buildVisualReportHtml(state.project, buildSvgString());
    assert.match(standalone, /<!doctype html>/i);
    assert.match(standalone, /Constats par gravité/);
    assert.match(standalone, /@media print/);
    assert.match(standalone, /data-report-content="audit"/);
    assert.match(standalone, /document\.addEventListener\('click'/);
    assert.match(standalone, /\.visual-report\{[^}]*font:16px/);
    const standaloneDom = new JSDOM(standalone, { runScripts: 'dangerously' });
    const standaloneDocument = standaloneDom.window.document;
    const standaloneAddressTab = standaloneDocument.querySelector('[data-report-page="addressing"]');
    standaloneAddressTab.click();
    assert.equal(standaloneDocument.querySelector('[data-report-content="addressing"]').hidden, false);
    assert.equal(standaloneDocument.querySelector('[data-report-content="overview"]').hidden, true);
    standaloneDom.window.close();
    click($('#report-view [data-report-action="edit"]'));
    assert.ok(!$('#app').classList.contains('report-mode'));
    assert.equal($('#report-view').hidden, true);
  });
}
