// ─────────────────────────────────────────────────────────────────────────────
// panels.js — Palette d'équipements, inspecteur, pare-feu, calculateur CIDR,
// rapport d'audit, barre d'état.
// ─────────────────────────────────────────────────────────────────────────────
import { CATEGORIES, DEVICES, MEDIA, MEDIA_MAP, deviceMeta, iconMarkup } from './devices.js';
import {
  state, select, selected, emit, patch, pushHistory, removeSelected,
  duplicateSelected, addZone, makeZone, addConnectedNode, makeNode, markDirty, uid,
} from './state.js';
import { escapeHtml, fitToContent } from './render.js';
import {
  auditProject, analyzeReachability, simulateNetworkFlow, validateAvailabilitySchedule,
  zoneOf, SEVERITY, categoryOf,
} from './audit.js';
import { cidrInfo, cidrOverlaps, splitCidr, ipToInt, isValidIPv4, ipInCidr, firstFreeIp } from './net.js';
import { cliPrompt, executeCliCommand } from './cli.js';
import { parseServiceList } from './services.js';

let inspectorKey = '';
let lastAudit = null;
const cliSessions = new Map();

function notify(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(el.__timer);
  el.__timer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ── Palette ──────────────────────────────────────────────────────────────────
export function renderPalette() {
  const host = document.getElementById('palette-items');
  if (!host) return;
  const q = state.ui.paletteQuery.trim().toLowerCase();
  const count = document.getElementById('palette-count');
  if (count) count.textContent = `${DEVICES.length} types`;
  // Ne reconstruire la palette que si la recherche ou le placement a changé :
  // elle est sinon régénérée à chaque modification de l'inspecteur.
  const sig = `${q}|${state.ui.placing || ''}`;
  if (host.__sig === sig) return;
  host.__sig = sig;
  const items = DEVICES.filter((d) => !q || `${d.label} ${d.hint}`.toLowerCase().includes(q));
  host.innerHTML = CATEGORIES
    .map((cat) => {
      const list = items.filter((d) => d.category === cat.id);
      if (!list.length) return '';
      return `<div class="pal-group">
        <div class="pal-title">${cat.label}</div>
        <div class="pal-grid">
          ${list.map((d) => `
            <button class="pal-item${state.ui.placing === d.type ? ' active' : ''}" data-device="${d.type}"
              title="${escapeHtml(d.hint)}" style="--c:${d.color}">
              <span class="pi-icon">${iconMarkup(d.type, 24)}</span>
              <span class="pi-label">${d.label}</span>
            </button>`).join('')}
        </div>
      </div>`;
    })
    .join('') || '<div class="empty">Aucun équipement ne correspond.</div>';
}

// ── Inspecteur ───────────────────────────────────────────────────────────────
export function renderInspector(force = false) {
  const host = document.getElementById('panel-body');
  if (!host) return;
  const tab = state.ui.activeTab;
  const { kind, id } = state.selection;
  const key = `${tab}|${kind}|${id}`;
  if (!force && key === inspectorKey) return;
  inspectorKey = key;

  if (tab === 'firewall') { host.innerHTML = firewallPanel(); wireFirewall(host); return; }
  if (tab === 'simulation') { host.innerHTML = simulationPanel(); wireSimulation(host); return; }
  if (tab === 'subnet') { host.innerHTML = subnetPanel(); wireSubnet(host); return; }
  if (tab === 'audit') { host.innerHTML = auditPanel(); wireAudit(host); return; }

  const sel = selected();
  if (!sel) { host.innerHTML = projectPanel(); wireProject(host); return; }
  if (kind === 'node') { host.innerHTML = nodePanel(sel); wireNode(host, sel); return; }
  if (kind === 'zone') { host.innerHTML = zonePanel(sel); wireZone(host, sel); return; }
  if (kind === 'link') { host.innerHTML = linkPanel(sel); wireLink(host, sel); return; }
  host.innerHTML = projectPanel();
  wireProject(host);
}

const field = (label, inner, hint = '') => `
  <label class="field">
    <span class="field-label">${label}</span>
    ${inner}
    ${hint ? `<span class="field-hint">${hint}</span>` : ''}
  </label>`;

function projectPanel() {
  const p = state.project;
  return `
    <div class="panel-head">
      <h3>Projet</h3>
      <p class="muted">Pour construire : choisissez un équipement dans la palette, puis cliquez sur le schéma.</p>
    </div>
    ${field('Nom de l’architecture', `<input data-f="name" value="${escapeHtml(p.name)}">`)}
    ${field('Entreprise / client', `<input data-f="company" value="${escapeHtml(p.company || '')}" placeholder="Ex. Groupe Bantu SA">`)}
    ${field('Auteur', `<input data-f="author" value="${escapeHtml(p.author || '')}" placeholder="Nom du concepteur">`)}
    <div class="stat-grid">
      <div class="stat"><b>${p.nodes.length}</b><span>équipements</span></div>
      <div class="stat"><b>${p.links.length}</b><span>liaisons</span></div>
      <div class="stat"><b>${p.zones.length}</b><span>zones</span></div>
      <div class="stat"><b>${new Set(p.nodes.map((n) => n.vlan).filter(Boolean)).size}</b><span>VLAN</span></div>
    </div>
    <div class="btn-row">
      <button class="btn primary" data-act="focus-palette">＋ Choisir un équipement</button>
      <button class="btn" data-act="new-zone">+ Ajouter une zone</button>
      <button class="btn" data-act="fit">Cadrer le schéma</button>
    </div>
    <details class="zone-create">
      <summary>Créer un réseau / sous-réseau avec un formulaire</summary>
      <form data-zone-create>
        ${field('Nom du réseau', `<input name="zone-name" value="Réseau ${p.zones.length + 1}" required maxlength="48">`)}
        ${field('Préfixe CIDR', '<input name="zone-cidr" placeholder="10.0.1.0/24" required spellcheck="false">')}
        <div class="two-col">
          ${field('VLAN (facultatif)', '<input name="zone-vlan" placeholder="10" inputmode="numeric">')}
          <div class="field"><span class="field-label">&nbsp;</span><button class="btn primary" type="submit">Créer la zone</button></div>
        </div>
      </form>
    </details>
    ${equipmentCreateForm(p)}
    ${equipmentInventory(p)}
    <div class="hint-box">
      <b>Astuces</b>
      <ul>
        <li>Glissez un équipement de la palette vers le canvas.</li>
        <li>Choisissez le support dans « Type de liaison à créer », puis tirez le petit cercle sous un équipement vers l’autre.</li>
        <li>Double-cliquez sur un équipement pour ouvrir sa fiche détaillée.</li>
        <li><kbd>Maj</kbd> + glisser sur le fond = sélection multiple · molette = zoom · <kbd>F</kbd> = cadrer.</li>
      </ul>
    </div>`;
}

function availabilityPanel(entity) {
  const periods = Array.isArray(entity.availability) ? entity.availability : [];
  return `
    <details class="availability-config">
      <summary>Disponibilité par période <span>${periods.length}</span></summary>
      <p class="muted small">Ces plages remplacent l’état habituel pendant la période (début inclus, fin exclue).</p>
      ${periods.map((period, index) => `
        <div class="availability-period" data-availability-index="${index}">
          <div class="availability-period-head">
            <b>Période ${index + 1}</b>
            <button type="button" class="btn danger" data-act="remove-availability" data-index="${index}">Retirer</button>
          </div>
          <div class="two-col">
            ${field('Du', `<input type="datetime-local" data-availability-field="start" data-index="${index}" value="${escapeHtml(period.start || '')}" required>`)}
            ${field('Au (exclus)', `<input type="datetime-local" data-availability-field="end" data-index="${index}" value="${escapeHtml(period.end || '')}" required>`)}
          </div>
          ${field('État pendant cette période', `<select data-availability-field="state" data-index="${index}">
            <option value="down"${period.state === 'down' ? ' selected' : ''}>Hors service</option>
            <option value="up"${period.state === 'up' ? ' selected' : ''}>Actif</option>
          </select>`)}
        </div>`).join('') || '<p class="empty">Aucune période planifiée : l’état habituel s’applique.</p>'}
      <button type="button" class="btn" data-act="add-availability">+ Ajouter une période</button>
    </details>`;
}

function equipmentCreateForm(project) {
  const canConnect = project.zones.length > 0 && project.nodes.length > 0;
  return `
    <details class="zone-create asset-create">
      <summary>＋ Ajouter un équipement au réseau</summary>
      ${canConnect ? `
        <form data-equipment-create>
          ${field('Nom personnalisé', '<input name="asset-name" placeholder="Ex. Serveur-compta-01" required maxlength="48">')}
          <div class="two-col">
            ${field('Type', `<select name="asset-type">${DEVICES.map((device) => `<option value="${escapeHtml(device.type)}">${escapeHtml(device.label)}</option>`).join('')}</select>`)}
            ${field('Réseau / sous-réseau', `<select name="asset-zone" required>${project.zones.map((zone) => `<option value="${escapeHtml(zone.id)}">${escapeHtml(zone.name)}${zone.cidr ? ` · ${escapeHtml(zone.cidr)}` : ''}</option>`).join('')}</select>`)}
          </div>
          <div class="two-col">
            ${field('Adresse IP (facultative)', '<input name="asset-ip" placeholder="Attribuée automatiquement" inputmode="decimal" spellcheck="false">')}
            ${field('Raccorder à', `<select name="asset-parent" required><option value="">Choisir un équipement…</option>${project.nodes.map((node) => `<option value="${escapeHtml(node.id)}">${escapeHtml(node.name)}${node.ip ? ` · ${escapeHtml(node.ip)}` : ''}</option>`).join('')}</select>`)}
          </div>
          <div class="two-col">
            ${field('Type de liaison', `<select name="asset-media">${MEDIA.map((media) => `<option value="${escapeHtml(media.id)}">${escapeHtml(media.label)}</option>`).join('')}</select>`)}
            ${field('Mode VLAN', '<select name="asset-vlan-mode"><option value="access">Access</option><option value="trunk">Trunk 802.1Q</option></select>')}
          </div>
          <p class="field-hint">Le trunk est un mode VLAN, pas un type de câble. La protection radio ou VPN doit être configurée séparément.</p>
          <button class="btn primary" type="submit">Ajouter et raccorder</button>
          <p class="field-hint">L’équipement sera placé dans le réseau et une liaison sera créée vers l’équipement choisi.</p>
        </form>` : `<p class="field-hint">${project.zones.length ? 'Ajoutez d’abord un équipement au schéma pour choisir le point de raccordement.' : 'Créez un réseau / sous-réseau avant d’y ajouter des équipements.'}</p>`}
    </details>`;
}

function equipmentInventory(project) {
  if (!project.nodes.length) return '<section class="asset-inventory"><h4>Inventaire connecté</h4><p class="empty">Aucun équipement : ajoutez-en avec le formulaire ou la palette.</p></section>';
  const rows = project.nodes.map((node) => {
    const zone = zoneOf(node, project.zones);
    const peer = project.links
      .filter((link) => link.a === node.id || link.b === node.id)
      .map((link) => project.nodes.find((other) => other.id === (link.a === node.id ? link.b : link.a))?.name)
      .filter(Boolean);
    return `<tr><td><strong>${escapeHtml(node.name)}</strong><small>${escapeHtml(deviceMeta(node.type).label)}</small></td><td>${escapeHtml(zone?.name || 'Hors réseau')}</td><td>${escapeHtml(node.ip || '—')}</td><td>${escapeHtml(peer.join(', ') || 'Non raccordé')}</td><td><button type="button" class="btn" data-inventory-node="${escapeHtml(node.id)}">Détails</button></td></tr>`;
  }).join('');
  return `<section class="asset-inventory"><h4>Inventaire connecté · ${project.nodes.length}</h4>
    <div class="asset-table-wrap"><table><thead><tr><th>Équipement</th><th>Réseau</th><th>Adresse IP</th><th>Raccordé à</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  </section>`;
}

function nodePanel(n) {
  const meta = deviceMeta(n.type);
  const zone = zoneOf(n, state.project.zones);
  const zoneInfo = zone?.cidr ? cidrInfo(zone.cidr) : null;
  const ipOk = !n.ip || !zoneInfo?.valid || isValidIPv4(n.ip) === false ? null : (
    zoneInfo.range[0] <= (ipToIntSafe(n.ip) ?? -1) && (ipToIntSafe(n.ip) ?? 0) <= zoneInfo.range[1]
  );
  return `
    <div class="panel-head" style="--c:${meta.color}">
      <div class="ph-icon">${iconMarkup(n.type, 26)}</div>
      <div>
        <h3>${escapeHtml(n.name)}</h3>
        <p class="muted">${meta.label}${zone ? ` · zone ${escapeHtml(zone.name)}` : ' · hors zone'}</p>
      </div>
      <button class="btn danger node-delete" data-act="delete" aria-label="Supprimer l’équipement ${escapeHtml(n.name)}">Supprimer</button>
    </div>
    ${field('Nom', `<input data-f="name" value="${escapeHtml(n.name)}">`)}
    ${field('Type', `<select data-f="type">${DEVICES.map((d) => `<option value="${d.type}"${d.type === n.type ? ' selected' : ''}>${d.label}</option>`).join('')}</select>`)}
    <div class="two-col">
      ${field('Adresse IP', `<input data-f="ip" value="${escapeHtml(n.ip)}" placeholder="10.0.2.20" spellcheck="false">`)}
      ${field('VLAN', `<input data-f="vlan" value="${escapeHtml(n.vlan)}" placeholder="20">`)}
    </div>
    <div class="two-col">
      ${field('Préfixe CIDR / masque', `<input data-f="cidr" value="${escapeHtml(n.cidr || '')}" placeholder="10.0.2.0/24" spellcheck="false">`)}
      ${field('Interface principale', `<input data-f="interfaceName" value="${escapeHtml(n.interfaceName || 'eth0')}" placeholder="Gi0/1, eth0, wlan0">`)}
    </div>
    ${field('Adresse MAC (facultative)', `<input data-f="mac" value="${escapeHtml(n.mac || '')}" placeholder="00:11:22:33:44:55" spellcheck="false">`)}
    <div class="two-col">
      ${field('Passerelle IPv4', `<input data-f="gateway" value="${escapeHtml(n.gateway || '')}" placeholder="10.0.2.1" spellcheck="false">`)}
      ${field('Serveur DNS', `<input data-f="dns" value="${escapeHtml(n.dns || '')}" placeholder="10.0.2.53" spellcheck="false">`)}
    </div>
    ${n.ip && zoneInfo?.valid ? `<div class="chip ${ipOk ? 'ok' : 'bad'}">${ipOk
      ? `Dans ${zoneInfo.cidr}`
      : `Hors de ${zoneInfo.cidr} (zone ${escapeHtml(zone.name)})`}</div>` : ''}
    <div class="two-col">
      ${field('Statut', `<select data-f="status">
        <option value="up"${n.status === 'up' ? ' selected' : ''}>Actif</option>
        <option value="alert"${n.status === 'alert' ? ' selected' : ''}>Dégradé</option>
        <option value="down"${n.status === 'down' ? ' selected' : ''}>Hors service</option>
      </select>`)}
      ${field('Modèle', `<input data-f="model" value="${escapeHtml(n.model || '')}" placeholder="Référence">`)}
    </div>
      ${availabilityPanel(n)}
    ${field('Système', `<input data-f="os" value="${escapeHtml(n.os || '')}" placeholder="Linux, Windows Server…">`)}
    ${categoryOf(n.type) === 'server' ? field('Ports exposés', `<input data-f="exposedPorts" value="${escapeHtml(n.exposedPorts || '')}" placeholder="443, 8443" spellcheck="false">`, 'Utilisé par l’audit d’exposition.') : ''}
    ${field('Services simulés (TCP/UDP)', `<input data-services-config value="${escapeHtml(n.services || '')}" placeholder="tcp/443, udp/53" spellcheck="false">`, 'Déclare les ports en écoute dans la maquette. Cette déclaration ne vérifie aucun service réel.')}
    ${field('Notes', `<textarea data-f="notes" rows="3" placeholder="Rôle, contraintes, contacts…">${escapeHtml(n.notes || '')}</textarea>`)}
    ${n.type === 'firewall' ? `
      <div class="btn-row">
        <button class="btn primary" data-act="goto-firewall">Règles de filtrage (${(n.rules || []).length})</button>
      </div>` : ''}
    ${['router', 'switchL3'].includes(n.type) ? `${staticRoutesPanel(n)}${cliPanel(n)}` : ''}
    <div class="btn-row">
      <button class="btn" data-act="auto-ip">IP libre suivante</button>
      <button class="btn" data-act="duplicate">Dupliquer</button>
    </div>`;
}

function staticRoutesPanel(node) {
  const routes = Array.isArray(node.routes) ? node.routes : [];
  const listId = `route-next-hop-${node.id}`;
  const nextHops = state.project.links
    .filter((link) => link.state !== 'down' && (link.a === node.id || link.b === node.id))
    .map((link) => state.project.nodes.find((candidate) => candidate.id === (link.a === node.id ? link.b : link.a)))
    .filter((neighbor) => neighbor && ['router', 'switchL3', 'firewall'].includes(neighbor.type) && neighbor.ip);
  return `
    <section class="route-config">
      <h4>Routage statique</h4>
      <p class="muted">Les routes configurées contrôlent le prochain saut. Celui-ci doit être un voisin actif directement relié.</p>
      <datalist id="${escapeHtml(listId)}">
        ${nextHops.map((neighbor) => `<option value="${escapeHtml(neighbor.ip)}">${escapeHtml(neighbor.name)}</option>`).join('')}
      </datalist>
      ${routes.map((route, index) => `
        <div class="route-entry" data-route-index="${index}">
          ${field('Réseau destination', `<input data-route-field="destination" data-route-index="${index}" value="${escapeHtml(route.destination || '')}" placeholder="10.20.0.0/16" spellcheck="false">`)}
          ${field('Prochain saut (IPv4)', `<input data-route-field="nextHop" data-route-index="${index}" value="${escapeHtml(route.nextHop || '')}" list="${escapeHtml(listId)}" placeholder="10.0.0.2" spellcheck="false">`)}
          <div class="route-entry-footer">
            ${field('Métrique', `<input type="number" min="1" step="1" data-route-field="metric" data-route-index="${index}" value="${escapeHtml(route.metric ?? 1)}">`)}
            <button class="btn danger" data-act="remove-route" data-route-index="${index}" aria-label="Supprimer cette route">Supprimer</button>
          </div>
        </div>`).join('') || '<p class="empty">Aucune route statique configurée.</p>'}
      <button class="btn" data-act="add-route">+ Ajouter une route</button>
    </section>`;
}

function cliPanel(node) {
  const session = cliSessions.get(node.id) || { mode: 'user', lines: [] };
  cliSessions.set(node.id, session);
  return `
    <section class="cli-panel">
      <h4>Terminal IOS pédagogique</h4>
      <p class="muted">Commandes simulées localement. Tapez <code>help</code> pour voir le sous-ensemble disponible.</p>
      <pre class="cli-output" data-cli-output aria-live="polite">${session.lines.map(escapeHtml).join('\n')}</pre>
      <form class="cli-form" data-cli-form>
        <label class="cli-prompt" for="cli-command">${escapeHtml(cliPrompt(node, session.mode))}</label>
        <input id="cli-command" data-cli-command autocomplete="off" spellcheck="false" aria-label="Commande IOS">
        <button class="btn primary" type="submit">Exécuter</button>
      </form>
    </section>`;
}

function zonePanel(z) {
  const info = z.cidr ? cidrInfo(z.cidr) : null;
  const members = state.project.nodes.filter((n) => zoneOf(n, state.project.zones)?.id === z.id);
  return `
    <div class="panel-head" style="--c:${z.color}">
      <div class="ph-dot" style="background:${z.color}"></div>
      <div>
        <h3>${escapeHtml(z.name)}</h3>
        <p class="muted">Zone · ${members.length} équipement(s)</p>
      </div>
    </div>
    ${field('Nom de la zone', `<input data-f="name" value="${escapeHtml(z.name)}">`)}
    ${field('Préfixe CIDR', `<input data-f="cidr" value="${escapeHtml(z.cidr)}" placeholder="10.0.2.0/24" spellcheck="false">`, 'Sert au contrôle d’adressage et au pare-feu.')}
    ${info?.valid ? `<div class="kv">
        <span>Réseau</span><b>${info.network}</b>
        <span>Masque</span><b>${info.mask}</b>
        <span>Diffusion</span><b>${info.broadcast}</b>
        <span>Hôtes</span><b>${info.firstHost} → ${info.lastHost}</b>
        <span>Adresses utiles</span><b>${info.usable}</b>
      </div>` : (z.cidr ? '<div class="chip bad">Préfixe CIDR invalide</div>' : '')}
    ${field('VLAN associé', `<input data-f="vlan" value="${escapeHtml(z.vlan || '')}" placeholder="20">`)}
    ${field('Couleur', `<div class="swatches">
        ${['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899']
        .map((c) => `<button class="swatch${c === z.color ? ' on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
      </div>`)}
    ${field('Note', `<textarea data-f="note" rows="2">${escapeHtml(z.note || '')}</textarea>`)}
    <div class="btn-row">
      <button class="btn" data-act="fit-zone">Ajuster aux équipements</button>
      <button class="btn danger" data-act="delete">Supprimer la zone</button>
    </div>`;
}

function linkPanel(l) {
  const a = state.project.nodes.find((n) => n.id === l.a);
  const b = state.project.nodes.find((n) => n.id === l.b);
  const media = MEDIA_MAP[l.media] || MEDIA_MAP.copper;
  const securityOptions = media.securityOptions || [];
  return `
    <div class="panel-head" style="--c:${media.color}">
      <div class="ph-line" style="background:${media.color}"></div>
      <div>
        <h3>Liaison</h3>
        <p class="muted">${escapeHtml(a?.name || '?')} ⇄ ${escapeHtml(b?.name || '?')}</p>
      </div>
    </div>
    ${field('Support physique ou logique', `<select data-f="media">${MEDIA.map((m) => `<option value="${m.id}"${m.id === l.media ? ' selected' : ''}>${m.label}</option>`).join('')}</select>`)}
    <div class="media-explainer" data-media-description>${escapeHtml(media.detail)}<br><b>Sécurité :</b> ${escapeHtml(media.security)}</div>
    <div class="two-col">
      ${field('Débit nominal', `<input data-f="speed" value="${escapeHtml(l.speed || '')}" placeholder="1 Gb/s">`)}
      ${field('Mode VLAN', `<select data-f="vlanMode">
        <option value="access"${(l.vlanMode || 'access') === 'access' ? ' selected' : ''}>Access (un VLAN)</option>
        <option value="trunk"${l.vlanMode === 'trunk' ? ' selected' : ''}>Trunk 802.1Q</option>
      </select>`)}
    </div>
    ${field(l.vlanMode === 'trunk' ? 'VLAN autorisés (vide = tous)' : 'VLAN access (facultatif)', `<input data-f="vlan" value="${escapeHtml(l.vlan || '')}" placeholder="${l.vlanMode === 'trunk' ? '10,20,30' : '10'}">`, 'Le trunk est un paramètre de couche 2, indépendant du type de câble.')}
    <div class="two-col">
      ${field('MTU (octets)', `<input type="number" min="576" max="9216" step="1" data-f="mtu" value="${escapeHtml(l.mtu ?? 1500)}">`)}
      ${field('Latence aller simple (ms)', `<input type="number" min="0" max="10000" step="1" data-f="latencyMs" value="${escapeHtml(l.latencyMs ?? 1)}">`)}
    </div>
    ${field('Protection documentée', `<select data-f="security">
      <option value=""${!l.security ? ' selected' : ''}>Non renseignée</option>
      ${securityOptions.map(([value, label]) => `<option value="${value}"${l.security === value ? ' selected' : ''}>${label}</option>`).join('')}
    </select>`, 'Indication documentaire uniquement : aucune négociation ni chiffrement réel n’est exécuté.')}
    ${field('État', `<select data-f="state">
      <option value="up"${l.state !== 'down' ? ' selected' : ''}>Up</option>
      <option value="down"${l.state === 'down' ? ' selected' : ''}>Down</option>
    </select>`)}
    ${availabilityPanel(l)}
    ${field('Note', `<textarea data-f="note" rows="2" placeholder="Câble, gaine, contrat…">${escapeHtml(l.note || '')}</textarea>`)}
    <div class="btn-row">
      <button class="btn" data-act="invert">Inverser A/B</button>
      <button class="btn danger" data-act="delete">Supprimer la liaison</button>
    </div>`;
}

function ipToIntSafe(ip) {
  const parts = String(ip).split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    n = n * 256 + Number(p);
  }
  return n >>> 0;
}

// ── Simulation de flux ────────────────────────────────────────────────────────
const SCENARIO_ENVIRONMENTS = [
  ['office', 'Bureau'],
  ['campus', 'Campus'],
  ['datacenter', 'Centre de données'],
  ['industrial', 'Site industriel'],
  ['cloud', 'Cloud'],
  ['other', 'Autre'],
];

function simulationPanel() {
  const nodes = state.project.nodes;
  const scenario = state.project.scenario || {};
  const defaultAt = scenario.at || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const options = nodes.map((node) =>
    `<option value="${escapeHtml(node.id)}">${escapeHtml(node.name)}${node.ip ? ` · ${escapeHtml(node.ip)}` : ''}</option>`,
  ).join('');
  return `
    <div class="panel-head"><h3>Laboratoire de simulation</h3>
      <p class="muted">Testez les flux dans votre maquette réseau.</p></div>
    <section class="scenario-config">
      <h4>Contexte du scénario</h4>
      <div class="two-col">
        ${field('Environnement', `<select data-scenario-field="environment">${SCENARIO_ENVIRONMENTS.map(([value, label]) => `<option value="${value}"${(scenario.environment || 'office') === value ? ' selected' : ''}>${label}</option>`).join('')}</select>`)}
        ${field('Lieu / site', `<input data-scenario-field="location" value="${escapeHtml(scenario.location || '')}" placeholder="Ex. Siège de Douala">`)}
      </div>
      ${field('Date et heure simulées', `<input type="datetime-local" data-scenario-field="at" value="${escapeHtml(defaultAt)}" required>`)}
      <p class="muted small">Les périodes définies sur les équipements et liaisons s’appliquent à cette date. En dehors de leurs plages, leur état habituel est conservé.</p>
    </section>
    <div class="hint-box">
      <b>Simulation pédagogique</b>
      <span>Aucun paquet ne quitte votre navigateur. Le résultat est calculé à partir des liaisons, états, IP, VLAN et règles de pare-feu du schéma.</span>
    </div>
    ${nodes.length < 2
      ? '<div class="empty">Ajoutez au moins deux équipements et reliez-les pour tester un flux.</div>'
      : `
        <div class="two-col">
          ${field('Source', `<select data-sim-source><option value="">Choisir…</option>${options}</select>`)}
          ${field('Destination', `<select data-sim-destination><option value="">Choisir…</option>${options}</select>`)}
        </div>
        ${field('Service à tester', `<select data-sim-service>
          <option value="tcp/443">HTTPS — TCP 443</option>
          <option value="udp/53">DNS — UDP 53</option>
          <option value="tcp/22">SSH — TCP 22</option>
          <option value="tcp/3389">RDP — TCP 3389</option>
          <option value="tcp/445">SMB — TCP 445</option>
          <option value="udp/33434">Traceroute — UDP 33434</option>
          <option value="any">Autre / tous services</option>
        </select>`)}
        <div class="simulation-actions">
          <button class="btn primary" data-sim-mode="ping">⌁ Simuler ping</button>
          <button class="btn" data-sim-mode="traceroute">↗ Traceroute</button>
          <button class="btn" data-sim-mode="service">Tester le service</button>
        </div>
        <div id="simulation-result" aria-live="polite">
          ${state.ui.simulation ? simulationResultMarkup(state.ui.simulation, scenario, state.ui.simulationAt || defaultAt) : '<div class="empty">Choisissez deux équipements puis lancez un test.</div>'}
        </div>`}
    <section class="pentest-panel">
      <h4>Tests de sécurité simulés</h4>
      <p class="muted small">Évalue la configuration du schéma sauvegardé (segmentation, adressage, exposition, filtrage et résilience). Aucun scan, paquet ou exploitation réelle n’est lancé.</p>
      ${field('Périmètre', `<select data-pentest-target><option value="">Toute l’architecture</option>${nodes.map((node) => `<option value="${escapeHtml(node.id)}">${escapeHtml(node.name)} · ${escapeHtml(deviceMeta(node.type).label)}</option>`).join('')}</select>`)}
      <button class="btn primary" type="button" data-run-pentest>Exécuter les vérifications simulées</button>
      <div id="pentest-result" aria-live="polite"></div>
    </section>`;
}

function simulationResultMarkup(result, scenario, at) {
  const title = result.verdict === 'allowed'
    ? '✓ Flux autorisé'
    : result.verdict === 'denied' ? '✕ Flux bloqué' : '∅ Destination injoignable';
  const environment = SCENARIO_ENVIRONMENTS.find(([value]) => value === scenario?.environment)?.[1] || 'Autre';
  const date = Number.isFinite(Date.parse(at || '')) ? new Date(at).toLocaleString('fr-FR') : 'date invalide';
  return `
    <div class="simulation-result ${result.verdict}">
      <div class="chip ${result.verdict === 'allowed' ? 'ok' : result.verdict === 'denied' ? 'bad' : 'muted'}">${title}</div>
      <p class="simulation-message">${escapeHtml(result.message)}</p>
      <p class="simulation-context">Scénario : ${escapeHtml(environment)} · ${escapeHtml(scenario?.location || 'lieu non renseigné')} · ${escapeHtml(date)}</p>
      ${result.hops.length ? `
        <h4>Chemin simulé · ${result.hops.length} équipement(s)</h4>
        <ol class="simulation-hops">
          ${result.hops.map((hop, index) => `
            <li class="${hop.decision === 'deny' ? 'deny' : ''}">
              <span class="hop-index">${index + 1}</span>
              <span><b>${escapeHtml(hop.node.name)}</b>
                <small>${escapeHtml([hop.node.ip, hop.zone, hop.node.vlan ? `VLAN ${hop.node.vlan}` : ''].filter(Boolean).join(' · '))}
                ${hop.node.type === 'firewall' ? ` · ${hop.decision === 'allow' ? `autorisé par « ${escapeHtml(hop.rule?.name || '—')} »` : hop.defaultDeny ? 'refus par défaut' : `refusé par « ${escapeHtml(hop.rule?.name || '—')} »`}` : ''}
                </small>
              </span>
            </li>`).join('')}
        </ol>` : ''}
    </div>`;
}

function wireSimulation(host) {
  host.querySelectorAll('[data-scenario-field]').forEach((input) => {
    const update = () => {
      const fieldName = input.dataset.scenarioField;
      if (!['environment', 'location', 'at'].includes(fieldName)) return;
      patch(state.project.scenario, { [fieldName]: input.value }, 'Contexte de simulation');
      markDirty();
      clearSimulationResult();
    };
    input.addEventListener('input', update);
    input.addEventListener('change', update);
  });
  host.querySelectorAll('[data-sim-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      const from = host.querySelector('[data-sim-source]')?.value;
      const to = host.querySelector('[data-sim-destination]')?.value;
      const at = host.querySelector('[data-scenario-field="at"]')?.value || '';
      if (!from || !to) {
        notify('Choisissez une source et une destination pour lancer le test.');
        return;
      }
      const errors = validateAvailabilitySchedule(state.project, at);
      if (errors.length) {
        const output = host.querySelector('#simulation-result');
        if (output) output.innerHTML = `<div class="chip bad">${escapeHtml(errors[0])}</div>`;
        notify(errors[0]);
        return;
      }
      const mode = button.dataset.simMode;
      const service = mode === 'ping' ? 'icmp'
        : mode === 'traceroute' ? 'udp/33434'
          : host.querySelector('[data-sim-service]')?.value || 'any';
      state.ui.simulationAt = at;
      state.ui.simulationMeta = { from, to, service, mode, at };
      state.ui.simulation = simulateNetworkFlow(state.project, from, to, service, at);
      const output = host.querySelector('#simulation-result');
      if (output) output.innerHTML = simulationResultMarkup(state.ui.simulation, state.project.scenario, at);
      emit('simulation');
      notify(state.ui.simulation.message);
    });
  });
  host.querySelector('[data-run-pentest]')?.addEventListener('click', () => {
    const audit = auditProject(state.project);
    const targetId = host.querySelector('[data-pentest-target]')?.value || '';
    const findings = targetId
      ? audit.findings.filter((finding) => !finding.targets?.length || finding.targets.includes(targetId))
      : audit.findings;
    const counts = Object.fromEntries(['critical', 'high', 'medium', 'low', 'info'].map((level) => [
      level,
      findings.filter((finding) => finding.severity === level).length,
    ]));
    const result = host.querySelector('#pentest-result');
    if (!result) return;
    const target = state.project.nodes.find((node) => node.id === targetId);
    result.innerHTML = `
      <div class="pentest-summary ${findings.length ? 'has-findings' : 'no-findings'}">
        <strong>${findings.length ? `${findings.length} point(s) à vérifier` : 'Aucun constat sur ce périmètre'}</strong>
        <span>${target ? `Équipement : ${escapeHtml(target.name)}` : `Architecture : ${audit.score}/100`}</span>
      </div>
      <div class="pentest-severities">${['critical', 'high', 'medium', 'low'].map((level) =>
        `<span class="severity-${level}">${counts[level]} ${level === 'critical' ? 'critique(s)' : level === 'high' ? 'élevé(s)' : level === 'medium' ? 'moyen(s)' : 'faible(s)'}</span>`,
      ).join('')}</div>
      <ul class="pentest-findings">${findings.slice(0, 12).map((finding) => {
        const label = SEVERITY[finding.severity]?.label || finding.severity;
        return `<li><b>${escapeHtml(label)} · ${escapeHtml(finding.title)}</b><small>${escapeHtml(finding.detail)}</small></li>`;
      }).join('') || '<li>Ce résultat ne garantit pas la sécurité d’un réseau réel.</li>'}</ul>
      <p class="field-hint">Simulation pédagogique sur le modèle local uniquement. Aucun système externe n’a été contacté.</p>`;
  });
}

// ── Pare-feu ─────────────────────────────────────────────────────────────────
function firewallPanel() {
  const firewalls = state.project.nodes.filter((n) => n.type === 'firewall');
  if (!firewalls.length) {
    return `<div class="panel-head"><h3>Pare-feu</h3><p class="muted">Aucun pare-feu dans le schéma.</p></div>
      <div class="empty">Ajoutez un équipement <b>Pare-feu</b> depuis la palette pour définir une politique de filtrage.</div>`;
  }
  const currentId = state.ui.fwId && firewalls.some((f) => f.id === state.ui.fwId)
    ? state.ui.fwId
    : firewalls[0].id;
  state.ui.fwId = currentId;
  const fw = firewalls.find((f) => f.id === currentId);
  const zoneOptions = ['', 'any', 'hors zone', ...state.project.zones.map((z) => z.name)];
  const zoneOpts = (value) => zoneOptions
    .map((z) => `<option value="${escapeHtml(z)}"${z === value ? ' selected' : ''}>${z === 'any' ? 'Toutes zones' : z === 'hors zone' ? 'Internet / hors zone' : z === '' ? '— choisir —' : escapeHtml(z)}</option>`)
    .join('');

  return `
    <div class="panel-head"><h3>Politique de filtrage</h3>
      <p class="muted">Règles évaluées de haut en bas, refus par défaut.</p></div>
    ${field('Pare-feu', `<select data-fw-select>${firewalls
      .map((f) => `<option value="${f.id}"${f.id === currentId ? ' selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}</select>`)}
    <div class="rules">
      ${(fw.rules || []).map((r, i) => `
        <div class="rule ${r.action === 'deny' ? 'deny' : 'allow'}${r.enabled === false ? ' off' : ''}" data-rule="${r.id}">
          <div class="rule-top">
            <input class="rule-name" data-r="name" value="${escapeHtml(r.name || '')}" placeholder="Nom de la règle">
            <span class="pill ${r.action === 'deny' ? 'p-deny' : 'p-allow'}">${r.action === 'deny' ? 'REFUSER' : 'AUTORISER'}</span>
          </div>
          <div class="rule-row">
            <select data-r="src">${zoneOpts(r.src)}</select>
            <span class="arrow">→</span>
            <select data-r="dst">${zoneOpts(r.dst)}</select>
          </div>
          <div class="rule-row">
            <input data-r="service" value="${escapeHtml(r.service || 'any')}" placeholder="tcp/443" spellcheck="false">
            <select data-r="action">
              <option value="allow"${r.action !== 'deny' ? ' selected' : ''}>Autoriser</option>
              <option value="deny"${r.action === 'deny' ? ' selected' : ''}>Refuser</option>
            </select>
            <button class="icon-btn" data-r-act="toggle" title="${r.enabled === false ? 'Activer' : 'Désactiver'}">${r.enabled === false ? '⊘' : '●'}</button>
            <button class="icon-btn danger" data-r-act="del" title="Supprimer">✕</button>
          </div>
        </div>`).join('') || '<div class="empty">Aucune règle : tout est refusé par défaut.</div>'}
    </div>
    <div class="btn-row">
      <button class="btn primary" data-act="add-rule">+ Ajouter une règle</button>
    </div>
    <hr class="sep">
    <h4>Analyseur de trajet</h4>
    <p class="muted small">Simule un flux à travers le schéma et montre où il est filtré.</p>
    <div class="two-col">
      ${field('Source', `<select data-path="from">${state.project.nodes.map((n) => `<option value="${n.id}">${escapeHtml(n.name)}</option>`).join('')}</select>`)}
      ${field('Destination', `<select data-path="to">${state.project.nodes.map((n) => `<option value="${n.id}">${escapeHtml(n.name)}</option>`).join('')}</select>`)}
    </div>
    ${field('Service', `<input data-path="service" value="tcp/443" spellcheck="false">`, 'Ex. tcp/443, udp/53, any')}
    <div class="btn-row"><button class="btn" data-act="analyze">Analyser le trajet</button></div>
    <div id="path-result"></div>`;
}

// ── Calculateur de sous-réseau ───────────────────────────────────────────────
function subnetPanel() {
  const nextName = `Sous-réseau ${state.project.zones.length + 1}`;
  return `
    <div class="panel-head"><h3>Plan d’adressage</h3><p class="muted">Calcul IPv4, capacité, passerelle, sous-réseaux et routes du projet.</p></div>
    ${field('Adresse réseau (CIDR ou IP + masque)', `<input id="subnet-input" value="192.168.10.0/24" spellcheck="false">`, 'Ex. 192.168.10.0/24 ou 192.168.10.12 255.255.255.0')}
    <div class="two-col">
      ${field('Passerelle / routeur (facultatif)', '<input id="subnet-gateway" placeholder="192.168.10.1" inputmode="decimal" spellcheck="false">')}
      ${field('Nombre de sous-réseaux égaux', '<input id="split-count" type="number" min="2" max="64" value="4">')}
    </div>
    <div id="subnet-out"></div>
    <details class="formula-reminders">
      <summary>Rappels des formules d’adressage</summary>
      <ul>
        <li><b>Réseau</b> = adresse IP ET masque de sous-réseau.</li>
        <li><b>Diffusion</b> = adresse réseau OU masque générique (wildcard).</li>
        <li><b>Bits hôte</b> = 32 − préfixe IPv4.</li>
        <li><b>Hôtes utilisables</b> = 2<sup>bits hôte</sup> − 2 (sauf /31 et /32).</li>
        <li><b>Préfixe découpé</b> = préfixe initial + ⌈log₂(nombre demandé)⌉.</li>
        <li><b>Route choisie</b> = préfixe correspondant le plus long, puis métrique la plus faible.</li>
      </ul>
    </details>
    <form class="zone-create subnet-zone-create" data-zone-create data-cidr-source="subnet">
      <h4>Ajouter ce réseau au schéma</h4>
      ${field('Nom du réseau', `<input name="zone-name" value="${escapeHtml(nextName)}" required maxlength="48">`)}
      <div class="two-col">
        ${field('VLAN (facultatif)', '<input name="zone-vlan" placeholder="10" inputmode="numeric">')}
        <div class="field"><span class="field-label">&nbsp;</span><button class="btn primary" type="submit">Créer le réseau</button></div>
      </div>
    </form>
    <hr class="sep">
    <h4>Découpage</h4>
    <div id="split-out"></div>
    <hr class="sep">
    <h4>Table de routage du projet</h4>
    <p class="muted small">Routes statiques des routeurs et switches L3; configurez-les dans leurs propriétés ou le terminal IOS simulé.</p>
    <div id="route-summary"></div>
    <hr class="sep">
    <h4>Zones du schéma</h4>
    <div id="zone-summary"></div>`;
}

function computeSubnet() {
  const input = document.getElementById('subnet-input');
  const out = document.getElementById('subnet-out');
  if (!input || !out) return;
  const info = cidrInfo(input.value);
  const gateway = document.getElementById('subnet-gateway')?.value.trim() || '';
  if (!info.valid) {
    out.innerHTML = `<div class="chip bad">${escapeHtml(info.error)}</div>`;
  } else {
    let gatewayState = 'Non renseignée';
    if (gateway) {
      if (!isValidIPv4(gateway)) gatewayState = 'Adresse invalide';
      else if (!ipInCidr(gateway, info.cidr)) gatewayState = `Hors de ${info.cidr}`;
      else {
        const numeric = ipToInt(gateway);
        gatewayState = numeric < ipToInt(info.firstHost) || numeric > ipToInt(info.lastHost)
          ? 'Adresse réseau / diffusion non attribuable'
          : `Valide dans ${info.cidr}`;
      }
    }
    out.innerHTML = `<div class="kv">
      <span>Adresse réseau</span><b>${info.network}</b>
      <span>Masque</span><b>${info.mask}</b>
      <span>Masque générique</span><b>${info.wildcard}</b>
      <span>Diffusion</span><b>${info.broadcast}</b>
      <span>Plage utilisable</span><b>${info.firstHost} → ${info.lastHost}</b>
      <span>Adresses totales</span><b>${info.hostCount}</b>
      <span>Hôtes utilisables</span><b>${info.usable} utiles</b>
      <span>Préfixe / bits hôte</span><b>/${info.prefix} · ${32 - info.prefix} bits</b>
      <span>Classe</span><b>${info.class}</b>
      <span>Portée</span><b>${info.isPrivate ? 'Privée (RFC 1918)' : 'Publique'}</b>
      <span>Passerelle</span><b>${escapeHtml(gatewayState)}</b>
    </div>
    <div class="btn-row">
      <button class="btn" data-act="apply-zone">Appliquer à la zone sélectionnée</button>
    </div>`;
  }
  computeSplit();
}

function computeSplit() {
  const input = document.getElementById('subnet-input');
  const count = document.getElementById('split-count');
  const out = document.getElementById('split-out');
  if (!input || !out) return;
  const parts = splitCidr(input.value, Number(count?.value || 4));
  out.innerHTML = parts.length
    ? `<div class="kv compact">${parts.map((p) => `<span>${escapeHtml(p.cidr)}</span><b>${p.usable} hôtes</b>`).join('')}</div>`
    : '<div class="chip bad">Découpage impossible.</div>';
}

function renderZoneSummary() {
  const host = document.getElementById('zone-summary');
  if (!host) return;
  const zones = state.project.zones;
  host.innerHTML = zones.length ? zones.map((z) => {
    const info = z.cidr ? cidrInfo(z.cidr) : null;
    const members = state.project.nodes.filter((n) => zoneOf(n, zones)?.id === z.id);
    const ips = members.map((m) => m.ip).filter(Boolean);
    return `<div class="zone-card" style="--c:${z.color}" data-zone="${z.id}">
      <div class="zc-head"><b>${escapeHtml(z.name)}</b><span>${members.length} équip.</span></div>
      <div class="zc-body">
        <span>${z.cidr ? escapeHtml(z.cidr) : 'pas de préfixe'}</span>
        <span>${info?.valid ? `${info.usable} adresses · ${ips.length} utilisées` : '—'}</span>
        ${info?.valid ? `<span>IP libre : <b>${firstFreeIp(info.cidr, ips) || 'aucune'}</b></span>` : ''}
      </div>
    </div>`;
  }).join('') : '<div class="empty">Aucune zone : dessinez-en une sur le canvas.</div>';
}

function renderRouteSummary() {
  const host = document.getElementById('route-summary');
  if (!host) return;
  const routes = state.project.nodes.flatMap((router) =>
    (Array.isArray(router.routes) ? router.routes : []).map((route) => {
      const subnet = cidrInfo(route.destination || '');
      const neighbor = state.project.links
        .filter((link) => link.state !== 'down' && (link.a === router.id || link.b === router.id))
        .map((link) => state.project.nodes.find((node) => node.id === (link.a === router.id ? link.b : link.a)))
        .find((node) => node?.ip === route.nextHop && node.status !== 'down');
      return { router, route, valid: subnet.valid && isValidIPv4(route.nextHop) && Boolean(neighbor) };
    }),
  );
  host.innerHTML = routes.length
    ? `<div class="route-summary-table"><table><thead><tr><th>Équipement</th><th>Destination</th><th>Prochain saut</th><th>Métrique</th><th>État</th></tr></thead><tbody>${routes.map(({ router, route, valid }) => `
      <tr><td>${escapeHtml(router.name)}</td><td><code>${escapeHtml(route.destination || '—')}</code></td><td><code>${escapeHtml(route.nextHop || '—')}</code></td><td>${escapeHtml(route.metric ?? 1)}</td><td><span class="route-state ${valid ? 'valid' : 'invalid'}">${valid ? 'Actif' : 'À vérifier'}</span></td></tr>`).join('')}</tbody></table></div>`
    : '<div class="empty">Aucune route statique : sélectionnez un routeur ou switch L3 pour en ajouter.</div>';
}

// ── Audit ────────────────────────────────────────────────────────────────────
export function runAudit() {
  lastAudit = auditProject(state.project);
  state.ui.auditTargets = new Set();
  for (const f of lastAudit.findings) {
    for (const t of f.targets || []) state.ui.auditTargets.add(t);
  }
  return lastAudit;
}

function auditPanel() {
  const audit = runAudit();
  const c = audit.counts;
  const tone = audit.score >= 85 ? 'good' : audit.score >= 60 ? 'warn' : 'bad';
  return `
    <div class="panel-head"><h3>Audit de l’architecture</h3>
      <p class="muted">${c.nodes} équipements · ${c.links} liaisons · ${c.zones} zones</p></div>
    <div class="score ${tone}">
      <svg viewBox="0 0 120 120" class="ring">
        <circle cx="60" cy="60" r="52" class="ring-bg"/>
        <circle cx="60" cy="60" r="52" class="ring-fg"
          stroke-dasharray="${(audit.score / 100) * 326.7} 326.7"/>
      </svg>
      <div class="score-txt"><b>${audit.score}</b><span>/100</span></div>
    </div>
    <div class="sev-grid">
      <div class="sev s-critical"><b>${c.critical}</b><span>critiques</span></div>
      <div class="sev s-high"><b>${c.high}</b><span>élevées</span></div>
      <div class="sev s-medium"><b>${c.medium}</b><span>moyennes</span></div>
      <div class="sev s-low"><b>${c.low}</b><span>faibles</span></div>
    </div>
    <div class="findings">
      ${audit.findings.map((f) => `
        <button class="finding ${f.severity}" data-target="${(f.targets || [])[0] || ''}">
          <span class="dot"></span>
          <span class="f-body">
            <b>${escapeHtml(f.title)}</b>
            <small>${escapeHtml(f.detail)}</small>
            <em>${SEVERITY[f.severity].label}</em>
          </span>
        </button>`).join('') || '<div class="empty ok">Aucune anomalie détectée. Beau travail.</div>'}
    </div>
    <div class="btn-row">
      <button class="btn" data-act="export-report">Exporter le rapport (Markdown)</button>
    </div>`;
}

// ── Câblage des panneaux ─────────────────────────────────────────────────────
function bindFields(host, onChange) {
  host.querySelectorAll('[data-f]').forEach((input) => {
    const handler = () => onChange(input.dataset.f, input.value, input.tagName === 'SELECT');
    input.addEventListener('input', handler);
    input.addEventListener('change', handler);
  });
}

function wireProject(host) {
  bindFields(host, (f, v) => { patch(state.project, { [f]: v }, 'Projet'); markDirty(); });
  bindZoneCreation(host);
  host.querySelector('[data-equipment-create]')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.querySelector('[name="asset-name"]').value.trim();
    const type = form.querySelector('[name="asset-type"]').value;
    const zone = state.project.zones.find((candidate) => candidate.id === form.querySelector('[name="asset-zone"]').value);
    const parentId = form.querySelector('[name="asset-parent"]').value;
    const parent = state.project.nodes.find((candidate) => candidate.id === parentId);
    let ip = form.querySelector('[name="asset-ip"]').value.trim();
    if (!name || !zone || !parent || !DEVICES.some((device) => device.type === type)) {
      notify('Renseignez le nom, le type, le réseau et l’équipement de raccordement.');
      return;
    }
    if (state.project.nodes.some((node) => node.name.trim().toLowerCase() === name.toLowerCase())) {
      notify('Ce nom d’équipement est déjà utilisé.');
      return;
    }
    const subnet = zone.cidr ? cidrInfo(zone.cidr) : null;
    if (zone.cidr && !subnet.valid) {
      notify(`Le préfixe du réseau « ${zone.name} » doit être corrigé avant d’y attribuer une IP.`);
      return;
    }
    if (!ip && subnet?.valid) ip = firstFreeIp(subnet.cidr, state.project.nodes.map((node) => node.ip).filter(Boolean)) || '';
    if (ip && !isValidIPv4(ip)) {
      notify('L’adresse IP indiquée est invalide.');
      return;
    }
    if (ip && state.project.nodes.some((node) => node.ip === ip)) {
      notify('Cette adresse IP est déjà attribuée à un équipement.');
      return;
    }
    if (ip && subnet?.valid) {
      const value = ipToInt(ip);
      const first = ipToInt(subnet.firstHost);
      const last = ipToInt(subnet.lastHost);
      if (!ipInCidr(ip, subnet.cidr) || value < first || value > last) {
        notify(`L’adresse ${ip} doit être une adresse hôte utilisable dans ${subnet.cidr}.`);
        return;
      }
    }
    const index = state.project.nodes.filter((node) => zoneOf(node, state.project.zones)?.id === zone.id).length;
    const node = makeNode(type, zone.x + 16, zone.y + 16 + index * 120, {
      name,
      ip,
      cidr: zone.cidr || '',
      vlan: zone.vlan || '',
    });
    try {
      addConnectedNode(node, parent.id, {
        vlan: zone.vlan || '',
        media: form.querySelector('[name="asset-media"]').value,
        vlanMode: form.querySelector('[name="asset-vlan-mode"]').value,
      }, zone);
    } catch (error) {
      notify(error.message);
      return;
    }
    markDirty();
    emit('update');
    notify(`« ${name} » a été ajouté et raccordé à ${parent.name}.`);
  });
  host.addEventListener('click', (ev) => {
    const inventoryNode = ev.target.closest('[data-inventory-node]')?.dataset.inventoryNode;
    if (inventoryNode) {
      select('node', inventoryNode);
      document.getElementById('canvas-svg')?.dispatchEvent(new CustomEvent('netarch:device-details', {
        bubbles: true,
        detail: { id: inventoryNode },
      }));
      return;
    }
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'focus-palette') {
      document.getElementById('palette-search')?.focus();
      document.getElementById('palette-items')?.scrollTo?.({ top: 0, behavior: 'smooth' });
    }
    if (act === 'new-zone') { addZone(makeZone(80, 80, 420, 300, { name: `Zone ${state.project.zones.length + 1}` })); markDirty(); emit('update'); }
    if (act === 'fit') { fitToContent(); emit('update'); }
  });
}

function bindZoneCreation(host) {
  host.querySelectorAll('[data-zone-create]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const cidr = form.dataset.cidrSource === 'subnet'
        ? host.querySelector('#subnet-input')?.value
        : form.querySelector('[name="zone-cidr"]')?.value;
      createZoneFromForm(form, cidr || '');
    });
  });
}

function createZoneFromForm(form, cidr) {
  const name = form.querySelector('[name="zone-name"]')?.value.trim() || '';
  const vlan = form.querySelector('[name="zone-vlan"]')?.value.trim() || '';
  const info = cidrInfo(cidr);
  if (!name) { notify('Donnez un nom au réseau ou sous-réseau.'); return false; }
  if (!info.valid) { notify(info.error); return false; }
  if (state.project.zones.some((zone) => zone.name.trim().toLowerCase() === name.toLowerCase())) {
    notify('Ce nom de réseau est déjà utilisé.');
    return false;
  }
  if (state.project.zones.some((zone) => zone.cidr && cidrInfo(zone.cidr).valid && cidrOverlaps(zone.cidr, info.cidr))) {
    notify('Ce préfixe chevauche un réseau déjà présent dans le schéma.');
    return false;
  }
  const index = state.project.zones.length;
  const x = 80 + (index % 3) * 460;
  const y = 80 + Math.floor(index / 3) * 350;
  addZone(makeZone(x, y, 420, 300, { name, cidr: info.cidr, vlan }));
  markDirty();
  emit('update');
  notify(`Réseau « ${name} » ajouté au schéma.`);
  return true;
}

function clearSimulationResult() {
  const output = document.getElementById('simulation-result');
  if (output) output.innerHTML = '<div class="empty">La configuration a changé : relancez un test pour actualiser le résultat.</div>';
}

function wireAvailability(host, entity) {
  host.querySelectorAll('[data-availability-field]').forEach((input) => {
    const update = () => {
      const index = Number(input.dataset.index);
      const fieldName = input.dataset.availabilityField;
      const periods = Array.isArray(entity.availability) ? [...entity.availability] : [];
      if (!Number.isInteger(index) || !periods[index] || !['start', 'end', 'state'].includes(fieldName)) return;
      periods[index] = { ...periods[index], [fieldName]: input.value };
      patch(entity, { availability: periods }, 'Plage de disponibilité');
      markDirty();
      clearSimulationResult();
    };
    input.addEventListener('input', update);
    input.addEventListener('change', update);
  });
  host.querySelector('.availability-config')?.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-act]');
    if (!button) return;
    if (button.dataset.act === 'add-availability') {
      const start = state.project.scenario?.at || '';
      const startTime = Date.parse(start);
      const end = Number.isFinite(startTime) ? new Date(startTime + 60 * 60 * 1000) : new Date(Date.now() + 60 * 60 * 1000);
      const localEnd = new Date(end.getTime() - end.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const localStart = Number.isFinite(startTime)
        ? start
        : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const availability = [...(Array.isArray(entity.availability) ? entity.availability : []), {
        start: localStart,
        end: localEnd,
        state: 'down',
      }];
      patch(entity, { availability }, 'Plage de disponibilité');
      markDirty();
      renderInspector(true);
      emit('update');
      clearSimulationResult();
    } else if (button.dataset.act === 'remove-availability') {
      const index = Number(button.dataset.index);
      const availability = Array.isArray(entity.availability) ? [...entity.availability] : [];
      if (!Number.isInteger(index) || !availability[index]) return;
      availability.splice(index, 1);
      patch(entity, { availability }, 'Suppression période de disponibilité');
      markDirty();
      renderInspector(true);
      emit('update');
      clearSimulationResult();
    }
  });
}

function wireNode(host, node) {
  wireAvailability(host, node);
  bindFields(host, (f, v) => {
    if (f === 'vlan' && link.vlanMode !== 'trunk' && v.split(/[,;\s]+/).filter(Boolean).length > 1) {
      notify('En mode access, indiquez un seul VLAN. Passez en trunk pour autoriser une liste.');
      renderInspector(true);
      return;
    }
    if (f === 'type') {
      const meta = deviceMeta(v);
      patch(node, { type: v, w: meta.w, h: meta.h, ...meta.defaults }, 'Type');
      markDirty();
      emit('update');
      renderInspector(true);
    } else {
      patch(node, { [f]: v }, 'Propriété');
      markDirty();
      emit('update');
    }
  });
  host.querySelector('[data-services-config]')?.addEventListener('change', (event) => {
    const input = event.currentTarget;
    const value = input.value.trim();
    if (!parseServiceList(value).valid) {
      input.value = node.services || '';
      notify('Format invalide. Utilisez tcp/443, udp/53 (ports de 1 à 65535).');
      return;
    }
    patch(node, { services: value }, 'Services simulés');
    markDirty();
    emit('update');
  });
  host.querySelectorAll('[data-route-field]').forEach((input) => {
    const handler = () => {
      const route = node.routes?.[Number(input.dataset.routeIndex)];
      if (!route) return;
      const key = input.dataset.routeField;
      if (key === 'metric' && (!Number.isInteger(Number(input.value)) || Number(input.value) < 1)) {
        notify('La métrique doit être un entier supérieur ou égal à 1.');
        return;
      }
      patch(route, { [key]: key === 'metric' ? Number(input.value) : input.value.trim() }, 'Route statique');
      markDirty();
      emit('update');
    };
    input.addEventListener(input.dataset.routeField === 'metric' ? 'change' : 'input', handler);
  });
  const cliForm = host.querySelector('[data-cli-form]');
  cliForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = cliForm.querySelector('[data-cli-command]');
    const command = input.value.trim();
    if (!command) return;
    const session = cliSessions.get(node.id) || { mode: 'user', lines: [] };
    const prompt = cliPrompt(node, session.mode);
    const result = executeCliCommand(node, command, session.mode);
    session.lines.push(`${prompt} ${command}`);
    session.mode = result.mode;
    if (result.error) session.lines.push(`% ${result.error}`);
    if (result.output) session.lines.push(result.output);
    session.lines = session.lines.slice(-80);
    cliSessions.set(node.id, session);
    if (result.changes && JSON.stringify(Object.fromEntries(
      Object.keys(result.changes).map((key) => [key, node[key]]),
    )) !== JSON.stringify(result.changes)) {
      pushHistoryLocal('Commande CLI');
      Object.assign(node, result.changes);
      if (result.changes.name !== undefined) {
        const heading = host.querySelector('.panel-head h3');
        const nameInput = host.querySelector('[data-f="name"]');
        if (heading) heading.textContent = node.name;
        if (nameInput) nameInput.value = node.name;
      }
      markDirty();
      emit('update');
    }
    const output = host.querySelector('[data-cli-output]');
    if (output) {
      output.textContent = session.lines.join('\n');
      output.scrollTop = output.scrollHeight;
    }
    const promptLabel = host.querySelector('.cli-prompt');
    if (promptLabel) promptLabel.textContent = cliPrompt(node, session.mode);
    input.value = '';
    input.focus();
  });
  host.querySelector('[data-act="add-route"]')?.addEventListener('click', () => {
    pushHistoryLocal('Ajout route statique');
    node.routes = Array.isArray(node.routes) ? node.routes : [];
    node.routes.push({ id: uid('rt'), destination: '', nextHop: '', metric: 1 });
    markDirty();
    renderInspector(true);
    emit('update');
  });
  host.querySelectorAll('[data-act="remove-route"]').forEach((button) => {
    button.addEventListener('click', () => {
      const index = Number(button.dataset.routeIndex);
      if (!Number.isInteger(index) || !node.routes?.[index]) return;
      pushHistoryLocal('Suppression route statique');
      node.routes.splice(index, 1);
      markDirty();
      renderInspector(true);
      emit('update');
    });
  });
  host.addEventListener('click', (ev) => {
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'delete') { removeSelected(); markDirty(); emit('update'); }
    if (act === 'duplicate') { duplicateSelected(); markDirty(); emit('update'); }
    if (act === 'goto-firewall') { state.ui.fwId = node.id; setTab('firewall'); }
    if (act === 'auto-ip') {
      const zone = zoneOf(node, state.project.zones);
      if (!zone?.cidr) { notify('Cette zone n’a pas de préfixe CIDR : renseignez-le d’abord.'); return; }
      const used = state.project.nodes.map((n) => n.ip).filter(Boolean);
      const ip = firstFreeIp(zone.cidr, used);
      if (ip) { patch(node, { ip }, 'IP automatique'); markDirty(); emit('update'); notify(`Adresse attribuée : ${ip}`); }
      else notify('Aucune adresse libre dans ce préfixe.');
    }
  });
}

function wireZone(host, zone) {
  bindFields(host, (f, v) => { patch(zone, { [f]: v }, 'Zone'); markDirty(); emit('update'); });
  host.addEventListener('click', (ev) => {
    const swatch = ev.target.closest('[data-color]');
    if (swatch) { patch(zone, { color: swatch.dataset.color }, 'Couleur'); markDirty(); emit('update'); return; }
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'delete') { removeSelected(); markDirty(); emit('update'); }
    if (act === 'fit-zone') {
      const members = state.project.nodes.filter((n) => zoneOf(n, state.project.zones)?.id === zone.id);
      if (!members.length) return;
      const pad = 40;
      const x = Math.min(...members.map((m) => m.x)) - pad;
      const y = Math.min(...members.map((m) => m.y)) - pad;
      const w = Math.max(...members.map((m) => m.x + m.w)) - x + pad;
      const h = Math.max(...members.map((m) => m.y + m.h)) - y + pad;
      patch(zone, { x, y, w, h }, 'Ajustement zone');
      markDirty();
      emit('update');
    }
  });
}

function wireLink(host, link) {
  wireAvailability(host, link);
  bindFields(host, (f, v) => {
    if (f === 'mtu' && (!Number.isInteger(Number(v)) || Number(v) < 576 || Number(v) > 9216)) {
      notify('La MTU doit être un entier compris entre 576 et 9216 octets.');
      renderInspector(true);
      return;
    }
    if (f === 'latencyMs' && (!Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 10000)) {
      notify('La latence doit être un entier compris entre 0 et 10000 ms.');
      renderInspector(true);
      return;
    }
    const value = ['mtu', 'latencyMs'].includes(f) ? Number(v) : v;
    const changes = { [f]: value };
    if (f === 'media') {
      const options = MEDIA_MAP[value]?.securityOptions || [];
      if (link.security && !options.some(([security]) => security === link.security)) changes.security = '';
    }
    patch(link, changes, 'Liaison');
    markDirty();
    emit('update');
    if (f === 'media') {
      renderInspector(true);
    }
    if (f === 'vlanMode') renderInspector(true);
  });
  host.addEventListener('click', (ev) => {
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'delete') { removeSelected(); markDirty(); emit('update'); }
    if (act === 'invert') { patch(link, { a: link.b, b: link.a }, 'Inversion'); markDirty(); emit('update'); }
  });
}

function wireFirewall(host) {
  const sel = host.querySelector('[data-fw-select]');
  sel?.addEventListener('change', () => { state.ui.fwId = sel.value; renderInspector(true); });

  host.querySelectorAll('[data-rule]').forEach((ruleEl) => {
    const id = ruleEl.dataset.rule;
    const fw = state.project.nodes.find((n) => n.id === state.ui.fwId);
    const rule = fw?.rules?.find((r) => r.id === id);
    if (!rule) return;
    ruleEl.querySelectorAll('[data-r]').forEach((input) => {
      const handler = () => {
        const f = input.dataset.r;
        patch(rule, { [f]: f === 'service' ? (input.value.trim() || 'any') : input.value }, 'Règle');
        markDirty();
        emit('update');
        if (['action', 'src', 'dst'].includes(f)) renderInspector(true);
      };
      input.addEventListener('input', handler);
      input.addEventListener('change', handler);
    });
    ruleEl.querySelectorAll('[data-r-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.rAct === 'del') {
          pushHistoryLocal('Suppression règle');
          fw.rules = fw.rules.filter((r) => r.id !== id);
        } else {
          pushHistoryLocal('Règle activée/désactivée');
          rule.enabled = rule.enabled === false;
        }
        markDirty();
        renderInspector(true);
        emit('update');
      });
    });
  });

  host.addEventListener('click', (ev) => {
    const act = ev.target.closest('[data-act]')?.dataset.act;
    const fw = state.project.nodes.find((n) => n.id === state.ui.fwId);
    if (act === 'add-rule' && fw) {
      pushHistoryLocal('Ajout règle');
      fw.rules = fw.rules || [];
      fw.rules.push({ id: uid('r'), name: `Règle ${fw.rules.length + 1}`, src: 'any', dst: 'any', service: 'any', action: 'allow', enabled: true });
      markDirty();
      renderInspector(true);
      emit('update');
    }
    if (act === 'analyze') analyzePath(host);
  });
}

function pushHistoryLocal(label) {
  pushHistory(label);
}

function analyzePath(host) {
  const from = host.querySelector('[data-path="from"]')?.value;
  const to = host.querySelector('[data-path="to"]')?.value;
  const service = host.querySelector('[data-path="service"]')?.value || 'any';
  const out = host.querySelector('#path-result');
  if (!from || !to || !out) return;
  const res = analyzeReachability(state.project, from, to, service);
  const tone = res.verdict === 'allowed' ? 'ok' : res.verdict === 'denied' ? 'bad' : 'muted';
  out.innerHTML = `
    <div class="chip ${tone}">${res.verdict === 'allowed' ? '✓ Trajet autorisé' : res.verdict === 'denied' ? '✕ Trajet bloqué' : '∅ Injoignable'} — ${escapeHtml(res.message)}</div>
    <ol class="path">
      ${res.hops.map((h) => `
        <li class="${h.decision === 'deny' ? 'deny' : ''}">
          <b>${escapeHtml(h.node.name)}</b>
          <small>${escapeHtml(h.zone)}${h.node.type === 'firewall'
            ? ` · ${h.decision === 'allow' ? `autorisé par « ${h.rule?.name || '—'} »` : h.defaultDeny ? 'refus par défaut' : `refusé par « ${h.rule?.name || '—'} »`}`
            : ''}</small>
        </li>`).join('')}
    </ol>`;
}

function wireSubnet(host) {
  bindZoneCreation(host);
  const input = host.querySelector('#subnet-input');
  const count = host.querySelector('#split-count');
  input?.addEventListener('input', computeSubnet);
  host.querySelector('#subnet-gateway')?.addEventListener('input', computeSubnet);
  count?.addEventListener('input', computeSplit);
  host.addEventListener('click', (ev) => {
    const card = ev.target.closest('[data-zone]');
    if (card) { select('zone', card.dataset.zone); return; }
    const act = ev.target.closest('[data-act]')?.dataset.act;
    const value = host.querySelector('#subnet-input')?.value || '';
    if (act === 'apply-zone') {
      const zone = state.selection.kind === 'zone' ? selected() : null;
      if (!zone) { notify('Sélectionnez d’abord une zone sur le canvas.'); return; }
      patch(zone, { cidr: value }, 'Préfixe de zone');
      markDirty();
      emit('update');
    }
  });
  computeSubnet();
  renderRouteSummary();
  renderZoneSummary();
}

function wireAudit(host) {
  host.querySelectorAll('[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.target;
      if (!id) return;
      select('node', id);
      centerOnNode(id);
    });
  });
  host.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-act="export-report"]')) emit('export-report');
  });
}

function centerOnNode(id) {
  const node = state.project.nodes.find((n) => n.id === id);
  if (!node) return;
  const svg = document.getElementById('canvas-svg');
  const rect = svg.getBoundingClientRect();
  state.ui.tx = rect.width / 2 - (node.x + node.w / 2) * state.ui.zoom;
  state.ui.ty = rect.height / 2 - (node.y + node.h / 2) * state.ui.zoom;
  emit('update');
}

// ── Onglets & barre d'état ───────────────────────────────────────────────────
export function setTab(tab) {
  state.ui.activeTab = tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  renderInspector(true);
  emit('update');
}

export function updateTabs() {
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.tab === state.ui.activeTab);
    if (t.dataset.tab === 'audit') {
      const audit = lastAudit || runAudit();
      const badge = t.querySelector('.tab-badge');
      const count = audit.findings.filter((f) => f.severity !== 'low').length;
      if (badge) {
        badge.textContent = count;
        badge.hidden = count === 0;
        badge.className = `tab-badge ${audit.counts.critical ? 'crit' : audit.counts.high ? 'high' : 'ok'}`;
      }
    }
  });
}

export function updateStatus() {
  const el = document.getElementById('status-bar');
  if (!el) return;
  const p = state.project;
  const saved = state.ui.lastSaved
    ? state.ui.lastSaved.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : '—';
  el.innerHTML = `
    <span>${p.nodes.length} équipements</span>
    <span>${p.links.length} liaisons</span>
    <span>${p.zones.length} zones</span>
    <span>${new Set(p.nodes.map((n) => n.vlan).filter(Boolean)).size} VLAN</span>
    <span class="spacer"></span>
    <span class="${state.ui.dirty ? 'warn' : 'ok'}">${state.ui.dirty ? '● modifications non enregistrées' : `✓ enregistré à ${saved}`}</span>
    <span>zoom ${Math.round(state.ui.zoom * 100)} %</span>`;
}

export function refresh(reason) {
  if (reason === 'selection' || reason === 'project' || reason === 'placed' || reason === 'history') {
    renderInspector(true);
  } else {
    renderInspector(false);
  }
  if (state.ui.activeTab === 'subnet') { renderZoneSummary(); renderRouteSummary(); }
  if (state.ui.activeTab === 'audit') renderInspector(true);
  runAudit();
  updateTabs();
  updateStatus();
  renderPalette();
}
