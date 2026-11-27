import { auditProject, zoneOf } from './audit.js';
import { deviceMeta, MEDIA_MAP } from './devices.js';
import { escapeHtml } from './render.js';
import { parseServiceList } from './services.js';

const value = (entry) => escapeHtml(entry || 'Non renseigné');

function connectionRows(node, project) {
  const links = project.links.filter((link) => link.a === node.id || link.b === node.id);
  return links.map((link, index) => {
    const peerId = link.a === node.id ? link.b : link.a;
    const peer = project.nodes.find((candidate) => candidate.id === peerId);
    const media = MEDIA_MAP[link.media] || MEDIA_MAP.copper;
    const vlans = link.vlan ? `VLAN ${link.vlan}` : link.vlanMode === 'trunk' ? 'Trunk non restreint' : 'Pas de VLAN associé';
    const status = link.state === 'down' ? 'Hors service' : 'Actif';
    const localInterface = node.interfaceName || `Interface ${index + 1} (modèle)`;
    return `<tr>
      <td>${value(localInterface)}</td><td>${value(peer?.name)}</td>
      <td>${escapeHtml(media.label)}</td>
      <td>${value(link.speed)} · MTU ${escapeHtml(link.mtu ?? 1500)} · ${escapeHtml(link.latencyMs ?? 1)} ms</td>
      <td>${escapeHtml(vlans)}</td><td>${escapeHtml(status)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6">Aucune liaison configurée.</td></tr>';
}

function serviceRows(node) {
  const parsed = parseServiceList(node.services || '');
  if (!parsed.valid) return '<p class="device-warning">Déclaration de services invalide ; corrigez-la dans les propriétés.</p>';
  const configured = parsed.services.map(({ protocol, port }) => `<span class="device-chip">${protocol.toUpperCase()} / ${port}</span>`);
  const legacy = String(node.exposedPorts || '').split(/[\s,;]+/).filter((port) => /^\d{1,5}$/.test(port))
    .map((port) => `<span class="device-chip muted">Port ${escapeHtml(port)} · protocole non précisé</span>`);
  return configured.concat(legacy).join('') || '<p class="device-muted">Aucun service ou port déclaré dans la maquette.</p>';
}

function flowDetails(node, simulation, meta, project) {
  if (!simulation || !meta) {
    return '<div class="device-empty"><b>Aucun flux simulé pour le moment.</b><p>Ouvrez l’onglet Laboratoire, choisissez une source, une destination et un service, puis lancez une simulation locale.</p></div>';
  }
  const path = simulation.pathNodes || simulation.hops?.map((hop) => hop.node.id) || [];
  if (!path.includes(node.id)) {
    return `<div class="device-empty"><b>Le dernier flux n’est pas passé par ${value(node.name)}.</b><p>${value(simulation.message)} — Le résultat reste une simulation du schéma, pas une capture du réseau.</p></div>`;
  }
  const source = project.nodes.find((candidate) => candidate.id === meta.from);
  const destination = project.nodes.find((candidate) => candidate.id === meta.to);
  const serviceLabel = meta.service === 'icmp' ? 'ICMP Echo (ping)'
    : meta.service === 'any' ? 'Service non spécifié'
      : meta.service.toUpperCase();
  const hops = simulation.hops || [];
  const entries = [];
  entries.push(`<li><b>Demande</b><span>${value(source?.name)} → ${value(destination?.name)} · ${escapeHtml(serviceLabel)}</span><small>Requête de test synthétique ; aucun paquet n’est réellement émis.</small></li>`);
  const links = simulation.pathLinks || [];
  for (const [index, hop] of hops.entries()) {
    const decision = hop.node.type === 'firewall'
      ? hop.decision === 'allow'
        ? `Autorisé par ${hop.rule?.name || 'une règle correspondante'}`
        : hop.defaultDeny ? 'Refus par défaut' : `Refusé par ${hop.rule?.name || 'la politique'}`
      : hop.decision === 'deny' ? 'Arrêté par la simulation' : 'Transit simulé';
    entries.push(`<li class="${hop.decision === 'deny' ? 'blocked' : ''}"><b>Étape ${index + 1} · ${value(hop.node.name)}</b><span>${escapeHtml([hop.node.ip, hop.zone, hop.node.vlan ? `VLAN ${hop.node.vlan}` : ''].filter(Boolean).join(' · ') || 'Pas d’adresse documentée')}</span><small>${escapeHtml(decision)}</small></li>`);
    const link = links[index];
    if (!link) continue;
    const media = MEDIA_MAP[link.media] || MEDIA_MAP.copper;
    const left = project.nodes.find((candidate) => candidate.id === (simulation.pathNodes || [])[index]);
    const right = project.nodes.find((candidate) => candidate.id === (simulation.pathNodes || [])[index + 1]);
    entries.push(`<li><b>Liaison ${index + 1} · ${value(left?.name)} ↔ ${value(right?.name)}</b><span>${escapeHtml(media.label)} · ${value(link.speed)} · MTU ${escapeHtml(link.mtu ?? 1500)} · ${escapeHtml(link.latencyMs ?? 1)} ms</span><small>${escapeHtml(link.vlanMode === 'trunk' ? `Trunk 802.1Q · VLAN ${link.vlan || 'non restreints'}` : link.vlan ? `Mode access · VLAN ${link.vlan}` : 'Mode access · VLAN non renseigné')} · Protection : ${escapeHtml(link.security || 'non documentée')}</small></li>`);
  }
  return `<div class="device-flow-summary ${simulation.verdict}">
      <b>${simulation.verdict === 'allowed' ? 'Flux autorisé par le modèle' : simulation.verdict === 'denied' ? 'Flux bloqué par le modèle' : 'Destination injoignable'}</b>
      <p>${value(simulation.message)}</p>
      <small>${value(meta.at ? new Date(meta.at).toLocaleString('fr-FR') : 'Date non renseignée')} · ${escapeHtml(meta.mode || 'test')} · Résultat local pédagogique</small>
    </div>
    <ol class="device-timeline">${entries.join('')}</ol>
    <p class="device-disclaimer">Ce journal décrit les décisions calculées à partir de la maquette. Il ne contient ni capture, ni payload, ni mesure provenant d’un réseau réel.</p>`;
}

export function buildDeviceDetailsMarkup(node, project, simulation, simulationMeta) {
  const meta = deviceMeta(node.type);
  const zone = zoneOf(node, project.zones);
  const links = project.links.filter((link) => link.a === node.id || link.b === node.id);
  const audit = auditProject(project);
  const findings = audit.findings.filter((finding) => finding.targets?.includes(node.id));
  const routes = Array.isArray(node.routes) ? node.routes : [];
  const rules = Array.isArray(node.rules) ? node.rules : [];
  const vlan = node.vlan || zone?.vlan || '';
  return `
    <header class="device-detail-heading">
      <div><p class="device-kicker">INSPECTION LOCALE · ${escapeHtml(meta.label)}</p><h2 id="device-details-title">${value(node.name)}</h2>
        <p>${escapeHtml([meta.hint, node.model, zone?.name].filter(Boolean).join(' · ') || 'Configuration partielle')}</p></div>
      <button class="btn" type="button" data-detail-close aria-label="Fermer les détails">Fermer</button>
    </header>
    <nav class="device-detail-tabs" aria-label="Sections des détails">
      <button type="button" data-device-page="summary" aria-pressed="true">Vue d’ensemble</button>
      <button type="button" data-device-page="config" aria-pressed="false">Configuration</button>
      <button type="button" data-device-page="traffic" aria-pressed="false">Trafic simulé</button>
      <button type="button" data-device-page="audit" aria-pressed="false">Sécurité / audit</button>
    </nav>
    <section class="device-detail-page" data-device-content="summary">
      <div class="device-detail-stats">
        <article><span>État</span><b class="${node.status === 'down' ? 'bad' : node.status === 'alert' ? 'warn' : 'good'}">${node.status === 'down' ? 'Hors service' : node.status === 'alert' ? 'Dégradé' : 'Actif'}</b></article>
        <article><span>Interfaces liées</span><b>${links.length}</b></article>
        <article><span>Services déclarés</span><b>${parseServiceList(node.services || '').services.length}</b></article>
        <article><span>VLAN</span><b>${value(vlan)}</b></article>
      </div>
      <div class="device-detail-grid">
        <section class="device-detail-card"><h3>Adressage et système</h3><dl>
          <dt>Interface principale</dt><dd>${value(node.interfaceName || 'eth0')}</dd>
          <dt>Adresse MAC</dt><dd>${value(node.mac)}</dd>
          <dt>Adresse IPv4</dt><dd>${value(node.ip)}</dd><dt>Préfixe</dt><dd>${value(node.cidr)}</dd>
          <dt>Passerelle</dt><dd>${value(node.gateway)}</dd><dt>DNS</dt><dd>${value(node.dns)}</dd>
          <dt>Système</dt><dd>${value(node.os)}</dd><dt>Modèle</dt><dd>${value(node.model)}</dd>
        </dl></section>
        <section class="device-detail-card"><h3>Ports et services déclarés</h3><div class="device-chip-list">${serviceRows(node)}</div>
          <p class="device-muted">Inventaire déclaré par l’utilisateur ; aucun scan n’est lancé pour confirmer l’ouverture réelle des ports.</p></section>
      </div>
      <section class="device-detail-card"><h3>Liaisons connectées · ${links.length}</h3>
        <div class="device-table-wrap"><table><thead><tr><th>Interface modèle</th><th>Voisin</th><th>Support</th><th>Débit / MTU / délai</th><th>VLAN</th><th>État</th></tr></thead><tbody>${connectionRows(node, project)}</tbody></table></div>
      </section>
      ${node.notes ? `<section class="device-detail-card"><h3>Notes</h3><p>${value(node.notes)}</p></section>` : ''}
    </section>
    <section class="device-detail-page" data-device-content="config" hidden>
      <div class="device-detail-card"><h3>Configuration enregistrée</h3>
        <p>Les propriétés du panneau inspecteur pilotent l’IP, l’interface, la passerelle, le DNS, le système, les routes, les règles de filtrage et les services simulés.</p>
        ${node.type === 'firewall' ? `<p><b>Règles présentes :</b> ${rules.length} · ${rules.filter((rule) => rule.enabled !== false).length} actives</p>
          <div class="device-table-wrap"><table><thead><tr><th>Règle</th><th>Source → destination</th><th>Service</th><th>Décision</th><th>État</th></tr></thead><tbody>${rules.map((rule) => `<tr><td>${value(rule.name)}</td><td>${escapeHtml(rule.src || 'any')} → ${escapeHtml(rule.dst || 'any')}</td><td>${escapeHtml(rule.service || 'any')}</td><td>${rule.action === 'allow' ? 'Autoriser' : 'Refuser'}</td><td>${rule.enabled === false ? 'Désactivée' : 'Active'}</td></tr>`).join('') || '<tr><td colspan="5">Aucune règle configurée ; le refus par défaut s’applique.</td></tr>'}</tbody></table></div>` : ''}
        ${routes.length ? `<h4>Routes statiques</h4><div class="device-table-wrap"><table><thead><tr><th>Destination</th><th>Prochain saut</th><th>Métrique</th></tr></thead><tbody>${routes.map((route) => `<tr><td>${escapeHtml(route.destination || '—')}</td><td>${escapeHtml(route.nextHop || '—')}</td><td>${escapeHtml(route.metric ?? 1)}</td></tr>`).join('')}</tbody></table></div>` : ''}
        <button class="btn primary" type="button" data-detail-config>Configurer dans l’inspecteur</button>
      </div>
      <p class="device-disclaimer">Les paramètres sont ceux du modèle local ; ils ne sont pas envoyés vers l’équipement et ne modifient aucune configuration réelle.</p>
    </section>
    <section class="device-detail-page" data-device-content="traffic" hidden>
      ${flowDetails(node, simulation, simulationMeta, project)}
    </section>
    <section class="device-detail-page" data-device-content="audit" hidden>
      <div class="device-detail-card"><h3>Constats concernant cet équipement</h3>
        ${findings.map((finding) => `<article class="device-audit-item ${escapeHtml(finding.severity)}"><b>${escapeHtml(finding.severity.toUpperCase())} · ${escapeHtml(finding.title)}</b><p>${escapeHtml(finding.detail)}</p></article>`).join('') || '<p class="device-muted">Aucun constat ciblé sur cet équipement dans l’audit de la maquette.</p>'}
      </div>
      <p class="device-disclaimer">Un résultat sans constat ne certifie pas la sécurité d’un système réel.</p>
    </section>`;
}
