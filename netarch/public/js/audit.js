// ─────────────────────────────────────────────────────────────────────────────
// audit.js — Analyse de l'architecture : adressage, segmentation, résilience,
// exposition et règles de pare-feu. Fonctions pures (testables hors navigateur).
// ─────────────────────────────────────────────────────────────────────────────
import { cidrInfo, ipInCidr, ipToInt, cidrOverlaps, isValidIPv4, isValidIPv6 } from './net.js';
import { parseServiceList } from './services.js';

export const SEVERITY = {
  critical: { label: 'Critique', weight: 100 },
  high: { label: 'Élevée', weight: 40 },
  medium: { label: 'Moyenne', weight: 12 },
  low: { label: 'Faible', weight: 3 },
  info: { label: 'Info', weight: 0 },
};

const NODES_BY_CATEGORY = {
  security: ['firewall', 'bastion', 'proxy'],
  edge: ['internet', 'cloud', 'vpn', 'site'],
  network: ['router', 'switch', 'switchL3', 'lb', 'ap', 'ups'],
  server: ['server', 'vm', 'nas', 'db', 'dns', 'ad', 'mail'],
  endpoint: ['desktop', 'laptop', 'printer', 'camera', 'phone', 'iot'],
};

export function categoryOf(type) {
  for (const [cat, list] of Object.entries(NODES_BY_CATEGORY)) {
    if (list.includes(type)) return cat;
  }
  return 'other';
}

/** Construit l'index du projet : voisinages, zone de chaque nœud, etc. */
export function indexProject(project) {
  const nodes = project.nodes || [];
  const links = project.links || [];
  const zones = project.zones || [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const adjacency = new Map(nodes.map((n) => [n.id, []]));

  for (const l of links) {
    if (!byId.has(l.a) || !byId.has(l.b) || l.a === l.b) continue;
    adjacency.get(l.a).push({ to: l.b, link: l });
    adjacency.get(l.b).push({ to: l.a, link: l });
  }

  const zoneOfNode = new Map();
  for (const n of nodes) zoneOfNode.set(n.id, zoneOf(n, zones)?.name || null);

  return { nodes, links, zones, byId, adjacency, zoneOfNode };
}

/** Zone (rectangle) contenant le centre d'un nœud — la plus petite surface gagne. */
export function zoneOf(node, zones) {
  const cx = node.x + (node.w || 128) / 2;
  const cy = node.y + (node.h || 92) / 2;
  let best = null;
  let bestArea = Infinity;
  for (const z of zones) {
    if (cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h) {
      const area = z.w * z.h;
      if (area < bestArea) { bestArea = area; best = z; }
    }
  }
  return best;
}

/** Composantes connexes : Map id → indice de composante. */
export function connectedComponents(index) {
  const comp = new Map();
  let current = 0;
  for (const n of index.nodes) {
    if (comp.has(n.id)) continue;
    const stack = [n.id];
    comp.set(n.id, current);
    while (stack.length) {
      const id = stack.pop();
      for (const edge of index.adjacency.get(id) || []) {
        if (!comp.has(edge.to)) { comp.set(edge.to, current); stack.push(edge.to); }
      }
    }
    current++;
  }
  return comp;
}

/**
 * Arêtes critiques (ponts) au sens de Tarjan : les supprimer déconnecte le réseau.
 * Renvoie une liste de liens.
 */
export function findBridges(index) {
  const disc = new Map();
  const low = new Map();
  const bridges = [];
  let time = 0;

  const visit = (start) => {
    const stack = [{ id: start, iter: 0, via: null }];
    disc.set(start, time); low.set(start, time); time++;
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const edges = index.adjacency.get(frame.id) || [];
      if (frame.iter < edges.length) {
        const { to, link } = edges[frame.iter++];
        // On ne remonte jamais par l'arête d'où l'on vient (identité de l'arête,
        // et non du sommet : deux liaisons parallèles restent distinctes).
        if (link === frame.via) continue;
        if (!disc.has(to)) {
          disc.set(to, time); low.set(to, time); time++;
          stack.push({ id: to, iter: 0, via: link });
        } else {
          low.set(frame.id, Math.min(low.get(frame.id), disc.get(to)));
        }
      } else {
        stack.pop();
        if (stack.length) {
          const p = stack[stack.length - 1];
          if (low.get(frame.id) > disc.get(p.id) && frame.via) bridges.push(frame.via);
          low.set(p.id, Math.min(low.get(p.id), low.get(frame.id)));
        }
      }
    }
  };

  for (const n of index.nodes) if (!disc.has(n.id)) visit(n.id);
  return bridges;
}

/** Plus court chemin (BFS) entre deux nœuds, en ignorant les liens marqués "down". */
export function shortestPath(index, fromId, toId) {
  if (!index.byId.has(fromId) || !index.byId.has(toId)) return null;
  if (fromId === toId) return [fromId];
  const prev = new Map([[fromId, null]]);
  const queue = [fromId];
  while (queue.length) {
    const id = queue.shift();
    for (const edge of index.adjacency.get(id) || []) {
      if (edge.link.state === 'down') continue;
      if (prev.has(edge.to)) continue;
      prev.set(edge.to, { from: id, link: edge.link });
      if (edge.to === toId) {
        const path = [];
        let cur = toId;
        while (cur !== null && cur !== undefined) {
          path.unshift(cur);
          const p = prev.get(cur);
          cur = p ? p.from : null;
        }
        return path;
      }
      queue.push(edge.to);
    }
  }
  return null;
}

/**
 * Évalue une liste de règles de pare-feu (ordre = priorité, défaut = deny).
 * @returns {{decision:'allow'|'deny', rule:object|null, defaultDeny:boolean}}
 */
export function evaluateRules(rules = [], srcZone, dstZone, service) {
  for (const rule of rules) {
    if (rule.enabled === false) continue;
    const srcOk = rule.src === 'any' || !rule.src || rule.src === srcZone;
    const dstOk = rule.dst === 'any' || !rule.dst || rule.dst === dstZone;
    const svcOk = !rule.service || rule.service === 'any'
      || String(rule.service).toLowerCase() === String(service || '').toLowerCase();
    if (srcOk && dstOk && svcOk) {
      return { decision: rule.action === 'deny' ? 'deny' : 'allow', rule, defaultDeny: false };
    }
  }
  return { decision: 'deny', rule: null, defaultDeny: true };
}

function effectiveState(entity, field, at) {
  const timestamp = Date.parse(at || '');
  if (!Number.isFinite(timestamp)) return entity[field] || 'up';
  const active = (Array.isArray(entity.availability) ? entity.availability : [])
    .map((period, index) => ({ period, index, start: Date.parse(period.start || ''), end: Date.parse(period.end || '') }))
    .filter(({ period, start, end }) =>
      Number.isFinite(start) && Number.isFinite(end) && start <= timestamp && timestamp < end
        && ['up', 'down'].includes(period.state))
    .sort((a, b) => a.start - b.start || a.index - b.index)
    .at(-1);
  return active?.period.state || entity[field] || 'up';
}

/** Vérifie le contexte temporel et les plages avant de lancer une simulation. */
export function validateAvailabilitySchedule(project, at) {
  const errors = [];
  if (!at || !Number.isFinite(Date.parse(at))) errors.push('Choisissez une date et une heure valides pour la simulation.');
  const entities = [
    ...(project.nodes || []).map((entity) => ({ entity, label: entity.name || 'Équipement' })),
    ...(project.links || []).map((entity) => ({ entity, label: 'Liaison' })),
  ];
  for (const { entity, label } of entities) {
    const periods = Array.isArray(entity.availability) ? entity.availability : [];
    const parsed = [];
    for (const [index, period] of periods.entries()) {
      const start = Date.parse(period.start || '');
      const end = Date.parse(period.end || '');
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
        errors.push(`${label} : la période ${index + 1} doit avoir un début et une fin valides, dans cet ordre.`);
        continue;
      }
      if (!['up', 'down'].includes(period.state)) {
        errors.push(`${label} : l’état de la période ${index + 1} est invalide.`);
        continue;
      }
      parsed.push({ start, end, index });
    }
    parsed.sort((a, b) => a.start - b.start);
    for (let i = 1; i < parsed.length; i++) {
      if (parsed[i].start < parsed[i - 1].end) {
        errors.push(`${label} : les périodes ${parsed[i - 1].index + 1} et ${parsed[i].index + 1} se chevauchent.`);
      }
    }
  }
  return errors;
}

function bestStaticRoute(node, destinationIp) {
  const routes = Array.isArray(node.routes) ? node.routes : [];
  const metric = (route) => {
    const value = Number(route.metric);
    return Number.isInteger(value) && value >= 1 ? value : 1;
  };
  return routes
    .filter((route) => {
      const subnet = cidrInfo(route.destination || '');
      return subnet.valid && isValidIPv4(route.nextHop) && ipInCidr(destinationIp, subnet.cidr);
    })
    .sort((a, b) => {
      const prefixDiff = cidrInfo(b.destination).prefix - cidrInfo(a.destination).prefix;
      return prefixDiff || metric(a) - metric(b);
    })[0] || null;
}

/**
 * Analyse de traversée : que se passe-t-il entre deux nœuds pour un service donné ?
 * Chaque pare-feu rencontré applique ses règles selon les zones d'origine et de
 * destination du flux (telles qu'elles sont décrites dans la politique).
 */
export function analyzeReachability(project, fromId, toId, service = 'any') {
  const index = indexProject(project);
  const path = shortestPath(index, fromId, toId);
  if (!path) {
    return {
      reachable: false,
      verdict: 'unreachable',
      hops: [],
      message: 'Aucun chemin actif entre ces deux équipements.',
    };
  }

  const srcNode = index.byId.get(fromId);
  const dstNode = index.byId.get(toId);
  const srcZone = index.zoneOfNode.get(fromId) || 'hors zone';
  const dstZone = index.zoneOfNode.get(toId) || 'hors zone';

  const hops = [];
  let blocked = null;
  for (const id of path) {
    const node = index.byId.get(id);
    const zone = index.zoneOfNode.get(id) || 'hors zone';
    const hop = { node, zone, decision: 'allow', rule: null, defaultDeny: false, srcZone, dstZone };

    if (node.type === 'firewall' && path.length > 1) {
      const res = evaluateRules(node.rules || [], srcZone, dstZone, service);
      hop.decision = res.decision;
      hop.rule = res.rule;
      hop.defaultDeny = res.defaultDeny;
      if (res.decision === 'deny' && !blocked) {
        blocked = { node, rule: res.rule, defaultDeny: res.defaultDeny, srcZone, dstZone };
      }
    }
    hops.push(hop);
  }

  return {
    reachable: !blocked,
    verdict: blocked ? 'denied' : 'allowed',
    hops,
    blocked,
    srcZone,
    dstZone,
    message: blocked
      ? `Bloqué par « ${blocked.node.name} »`
        + (blocked.rule ? ` (règle ${blocked.rule.name})` : ' — aucune règle ne correspond, le refus par défaut s’applique')
        + ` pour ${blocked.srcZone} → ${blocked.dstZone}.`
      : (srcNode && dstNode)
        ? `Trajet ${srcZone} → ${dstZone} autorisé de bout en bout.`
        : 'Trajet autorisé de bout en bout.',
  };
}

/**
 * Simulates an end-to-end flow using the drawn links, endpoint state,
 * addressing, VLAN labels and firewall policy. This is a teaching model,
 * not a packet-level emulator. Routers with configured static routes use
 * longest-prefix matching and require the selected next hop to be a neighbor.
 */
export function simulateNetworkFlow(project, fromId, toId, service = 'icmp', at = project.scenario?.at || '') {
  const index = indexProject(project);
  const srcNode = index.byId.get(fromId);
  const dstNode = index.byId.get(toId);
  if (!srcNode || !dstNode) {
    return { reachable: false, verdict: 'unreachable', hops: [], pathLinks: [], message: 'Choisissez une source et une destination existantes.' };
  }
  const unavailableEndpoint = [srcNode, dstNode]
    .find((node) => effectiveState(node, 'status', at) === 'down');
  if (unavailableEndpoint) {
    const hop = {
      node: unavailableEndpoint,
      zone: index.zoneOfNode.get(unavailableEndpoint.id) || 'hors zone',
      decision: 'deny',
      rule: null,
      defaultDeny: false,
    };
    return {
      reachable: false,
      verdict: 'denied',
      hops: [hop],
      pathNodes: [unavailableEndpoint.id],
      pathLinks: [],
      blocked: { node: unavailableEndpoint, link: null },
      message: `${unavailableEndpoint.name} est hors service à la date simulée.`,
    };
  }

  const previous = new Map([[fromId, null]]);
  const queue = [fromId];
  let routeFailure = null;
  while (queue.length) {
    const id = queue.shift();
    const node = index.byId.get(id);
    const routes = Array.isArray(node.routes) ? node.routes : [];
    let nextHopId = null;
    if (id !== toId && ['router', 'switchL3'].includes(node.type) && routes.length && isValidIPv4(dstNode.ip)) {
      const route = bestStaticRoute(node, dstNode.ip || '');
      if (!route) {
        routeFailure = { id, message: `${node.name} n’a aucune route statique vers ${dstNode.ip || 'la destination'}.` };
        continue;
      }
      const nextHop = (index.adjacency.get(id) || []).find(({ to, link }) => {
        const neighbor = index.byId.get(to);
        return effectiveState(link, 'state', at) !== 'down'
          && (!neighbor || effectiveState(neighbor, 'status', at) !== 'down')
          && neighbor?.ip === route.nextHop;
      });
      if (!nextHop) {
        routeFailure = { id, message: `Le prochain saut ${route.nextHop} configuré sur ${node.name} n’est pas un voisin actif directement connecté.` };
        continue;
      }
      nextHopId = nextHop.to;
    }
    for (const edge of index.adjacency.get(id) || []) {
      const next = index.byId.get(edge.to);
      if (effectiveState(edge.link, 'state', at) === 'down'
        || (next && effectiveState(next, 'status', at) === 'down')
        || previous.has(edge.to)) continue;
      if (nextHopId && edge.to !== nextHopId) continue;
      previous.set(edge.to, { from: id, link: edge.link });
      if (edge.to === toId) break;
      queue.push(edge.to);
    }
    if (previous.has(toId)) break;
  }

  if (!previous.has(toId)) {
    if (routeFailure) {
      const pathNodes = [];
      const pathLinks = [];
      for (let id = routeFailure.id; id !== null;) {
        pathNodes.unshift(id);
        const step = previous.get(id);
        if (!step) break;
        pathLinks.unshift(step.link);
        id = step.from;
      }
      const hops = pathNodes.map((id) => ({
        node: index.byId.get(id),
        zone: index.zoneOfNode.get(id) || 'hors zone',
        decision: id === routeFailure.id ? 'deny' : 'allow',
        rule: null,
        defaultDeny: false,
      }));
      return {
        reachable: false,
        verdict: 'denied',
        hops,
        pathNodes,
        pathLinks,
        blocked: { node: index.byId.get(routeFailure.id), link: null },
        message: routeFailure.message,
      };
    }
    return { reachable: false, verdict: 'unreachable', hops: [], pathLinks: [], message: 'Aucun chemin actif entre ces équipements : vérifiez les liaisons et les états.' };
  }

  const path = [];
  const pathLinks = [];
  for (let id = toId; id !== null;) {
    path.unshift(id);
    const step = previous.get(id);
    if (!step) break;
    pathLinks.unshift(step.link);
    id = step.from;
  }
  const hops = path.map((id) => {
    const node = index.byId.get(id);
    return { node, zone: index.zoneOfNode.get(id) || 'hors zone', decision: 'allow', rule: null, defaultDeny: false };
  });
  const result = {
    reachable: true,
    verdict: 'allowed',
    hops,
    pathNodes: path,
    pathLinks,
    srcZone: index.zoneOfNode.get(fromId) || 'hors zone',
    dstZone: index.zoneOfNode.get(toId) || 'hors zone',
    message: '',
  };
  const blocked = (message, nodeId = null, linkId = null) => {
    result.reachable = false;
    result.verdict = 'denied';
    result.message = message;
    result.blocked = { node: nodeId ? index.byId.get(nodeId) : null, link: linkId ? pathLinks.find((link) => link.id === linkId) : null };
    if (nodeId) {
      const hop = hops.find((item) => item.node.id === nodeId);
      if (hop) hop.decision = 'deny';
    }
    return result;
  };

  for (const hop of hops) {
    const { node } = hop;
    if (effectiveState(node, 'status', at) === 'down') return blocked(`${node.name} est hors service à la date simulée.`, node.id);
    if (node.ip && !isValidIPv4(node.ip)) return blocked(`L’adresse IP de ${node.name} est invalide.`, node.id);
    const zone = zoneOf(node, index.zones);
    if (node.ip && zone?.cidr) {
      const subnet = cidrInfo(zone.cidr);
      if (subnet.valid && !ipInCidr(node.ip, subnet.cidr)) {
        return blocked(`${node.name} (${node.ip}) est hors du réseau ${subnet.cidr}.`, node.id);
      }
    }
  }

  const hasLayer3Hop = hops.some(({ node }, i) => i > 0 && i < hops.length - 1
    && ['router', 'switchL3', 'firewall'].includes(node.type));
  if (srcNode.vlan && dstNode.vlan && srcNode.vlan !== dstNode.vlan && !hasLayer3Hop) {
    return blocked(`VLAN ${srcNode.vlan} et VLAN ${dstNode.vlan} sont isolés : aucun routeur ou switch L3 ne se trouve sur le chemin.`, dstNode.id);
  }

  for (let i = 0; i < pathLinks.length; i++) {
    const link = pathLinks[i];
    const left = index.byId.get(path[i]);
    const right = index.byId.get(path[i + 1]);
    const routedAtEdge = ['router', 'switchL3', 'firewall'].includes(left.type)
      || ['router', 'switchL3', 'firewall'].includes(right.type);
    const linkVlans = link.vlan === 'trunk' ? [] : String(link.vlan || '').split(/[,;\s]+/).filter(Boolean);
    const vlanMode = link.vlanMode || (link.media === 'trunk' || link.vlan === 'trunk' ? 'trunk' : 'access');
    if (vlanMode === 'trunk' && linkVlans.length) {
      const disallowed = [left.vlan, right.vlan].filter(Boolean).find((vlan) => !linkVlans.includes(vlan));
      if (disallowed) {
        return blocked(`La liaison trunk « ${link.id} » ne transporte pas le VLAN ${disallowed}.`, right.id, link.id);
      }
    } else if (vlanMode !== 'trunk' && link.vlan && link.vlan !== 'trunk' && !routedAtEdge) {
      const endpointVlans = [left.vlan, right.vlan].filter(Boolean);
      if (endpointVlans.some((vlan) => vlan !== link.vlan)) {
        return blocked(`La liaison « ${link.id} » transporte le VLAN ${link.vlan}, incompatible avec un équipement du chemin.`, right.id, link.id);
      }
    }
  }

  const l3Index = hops.findIndex(({ node }, i) => i > 0 && i < hops.length - 1
    && ['router', 'switchL3', 'firewall'].includes(node.type));
  if (l3Index < 0) {
    const sourceZone = zoneOf(srcNode, index.zones);
    const targetZone = zoneOf(dstNode, index.zones);
    if (sourceZone?.cidr && targetZone?.cidr && sourceZone.cidr !== targetZone.cidr) {
      return blocked(`Le trafic doit être routé entre ${sourceZone.name} (${sourceZone.cidr}) et ${targetZone.name} (${targetZone.cidr}), mais aucun équipement L3 n’est sur le chemin.`, dstNode.id);
    }
  }

  for (const hop of hops) {
    if (hop.node.type !== 'firewall' || path.length < 2) continue;
    const decision = evaluateRules(hop.node.rules || [], result.srcZone, result.dstZone, service);
    hop.decision = decision.decision;
    hop.rule = decision.rule;
    hop.defaultDeny = decision.defaultDeny;
    if (decision.decision === 'deny') {
      const reason = decision.rule
        ? `refusé par la règle « ${decision.rule.name} »`
        : 'refusé par défaut (aucune règle correspondante)';
      return blocked(`${hop.node.name} ${reason} pour ${service}.`, hop.node.id);
    }
  }

  if (service !== 'icmp' && service !== 'any') {
    const targetServices = parseServiceList(dstNode.services || '');
    if (!targetServices.valid) {
      return blocked(`${dstNode.name} contient une déclaration de service invalide.`, dstNode.id);
    }
    const requested = /^(tcp|udp)\/(\d{1,5})$/i.exec(service);
    const declaredPorts = String(dstNode.exposedPorts || '').split(/[\s,;]+/).filter((port) => /^\d{1,5}$/.test(port));
    if (requested && targetServices.services.length
      && !targetServices.services.some((entry) => entry.protocol === requested[1].toLowerCase() && entry.port === Number(requested[2]))) {
      return blocked(`${dstNode.name} ne déclare pas le service ${service} en écoute dans la maquette.`, dstNode.id);
    }
    if (requested && !targetServices.services.length && declaredPorts.length
      && !declaredPorts.includes(requested[2])) {
      return blocked(`${dstNode.name} ne déclare pas le port ${requested[2]} dans l’inventaire.`, dstNode.id);
    }
  }

  result.message = `${srcNode.name} → ${dstNode.name} : trajet ${service} autorisé (${hops.length} équipements).`;
  return result;
}

// ── Audit complet ────────────────────────────────────────────────────────────

/** Accord en nombre : pl(2, 'liaison') → 'liaisons'. */
function pl(count, singular, plural = `${singular}s`) {
  return count > 1 ? plural : singular;
}

const RISKY_SERVICES = [
  { ports: ['22'], name: 'SSH' },
  { ports: ['3389'], name: 'RDP' },
  { ports: ['3306', '5432', '1433'], name: 'base de données' },
  { ports: ['135', '139', '445'], name: 'SMB/RPC Windows' },
  { ports: ['23'], name: 'Telnet (clair)' },
  { ports: ['21'], name: 'FTP (clair)' },
];

/**
 * Lance l'audit complet du schéma.
 * @returns {{score:number, maxScore:number, findings:Array, counts:object}}
 */
export function auditProject(project) {
  const index = indexProject(project);
  const { nodes, links, zones } = index;
  const findings = [];
  const add = (f) => findings.push({ id: cryptoId(), ...f });

  if (!nodes.length) {
    return { score: 100, maxScore: 100, findings: [], counts: { nodes: 0, links: 0, zones: 0 } };
  }

  // 1. Équipements isolés
  for (const n of nodes) {
    const degree = (index.adjacency.get(n.id) || []).length;
    if (degree === 0 && n.type !== 'internet' && n.type !== 'cloud') {
      add({
        severity: 'medium',
        title: `« ${n.name} » n’est raccordé à rien`,
        detail: 'Un équipement sans liaison physique est inexploitable : vérifiez le câblage ou le plan.',
        targets: [n.id],
        rule: 'orphan',
      });
    }
  }

  // 2. Adresses IP dupliquées
  const seenIp = new Map();
  for (const n of nodes) {
    const ip = (n.ip || '').trim();
    if (!ip) continue;
    if (!seenIp.has(ip)) seenIp.set(ip, []);
    seenIp.get(ip).push(n);
  }
  for (const [ip, list] of seenIp) {
    if (list.length > 1) {
      add({
        severity: 'critical',
        title: `Adresse IP dupliquée : ${ip}`,
        detail: `${list.map((n) => n.name).join(', ')} utilisent la même adresse → conflit ARP et coupures aléatoires.`,
        targets: list.map((n) => n.id),
        rule: 'duplicate-ip',
      });
    }
  }

  // 3. Adresses invalides / hors plage de la zone
  for (const n of nodes) {
    const zone = zoneOf(n, zones);
    if (n.gateway && !isValidIPv4(n.gateway)) {
      add({
        severity: 'medium',
        title: `Passerelle invalide sur « ${n.name} »`,
        detail: `« ${n.gateway} » n’est pas une adresse IPv4 valide.`,
        targets: [n.id],
        rule: 'invalid-gateway',
      });
    } else if (n.gateway && zone?.cidr && !['router', 'switchL3', 'firewall'].includes(n.type)
      && isValidIPv4(n.gateway) && !ipInCidr(n.gateway, zone.cidr)) {
      add({
        severity: 'medium',
        title: `Passerelle hors zone sur « ${n.name} »`,
        detail: `${n.gateway} n’appartient pas au réseau ${zone.cidr} de « ${zone.name} ».`,
        targets: [n.id],
        rule: 'gateway-out-of-zone',
      });
    }
    const ip = (n.ip || '').trim();
    if (!ip) continue;
    if (!isValidIPv4(ip) && !isValidIPv6(ip)) {
      add({
        severity: 'high',
        title: `Adresse invalide sur « ${n.name} »`,
        detail: `« ${ip} » n’est ni une IPv4 ni une IPv6 valide.`,
        targets: [n.id],
        rule: 'invalid-ip',
      });
      continue;
    }
    if (zone?.cidr && isValidIPv4(ip) && !ipInCidr(ip, zone.cidr)) {
      const info = cidrInfo(zone.cidr);
      add({
        severity: 'high',
        title: `« ${n.name} » sort du plan d’adressage de sa zone`,
        detail: `${ip} n’appartient pas à ${info.valid ? info.cidr : zone.cidr} (zone ${zone.name}).`,
        targets: [n.id],
        rule: 'ip-out-of-zone',
      });
    }
    // Adresse réseau ou de diffusion attribuée à un hôte
    if (zone?.cidr && isValidIPv4(ip)) {
      const info = cidrInfo(zone.cidr);
      if (info.valid && (ip === info.network || ip === info.broadcast)) {
        add({
          severity: 'high',
          title: `Adresse réservée attribuée à « ${n.name} »`,
          detail: `${ip} est l’adresse ${ip === info.network ? 'réseau' : 'de diffusion'} du préfixe ${info.cidr}.`,
          targets: [n.id],
          rule: 'reserved-ip',
        });
      }
    }
  }

  // 4. Zones : préfixes valides et non chevauchants
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (!z.cidr) continue;
    const info = cidrInfo(z.cidr);
    if (!info.valid) {
      add({
        severity: 'medium',
        title: `Zone « ${z.name} » : préfixe invalide`,
        detail: `« ${z.cidr} » n’est pas un préfixe CIDR valide.`,
        targets: [],
        rule: 'zone-cidr',
        zone: z.id,
      });
      continue;
    }
    for (let j = i + 1; j < zones.length; j++) {
      const other = zones[j];
      if (!other.cidr) continue;
      if (cidrOverlaps(z.cidr, other.cidr)) {
        add({
          severity: 'high',
          title: `Chevauchement d’adressage : ${z.name} ↔ ${other.name}`,
          detail: `${z.cidr} et ${other.cidr} se recouvrent : le routage entre ces zones sera ambigu.`,
          targets: [],
          rule: 'zone-overlap',
          zone: z.id,
        });
      }
    }
  }

  const firewalls = nodes.filter((n) => n.type === 'firewall');
  const hasInternet = nodes.some((n) => n.type === 'internet' || n.type === 'cloud');

  // 5. Présence d'un pare-feu en bordure
  if (hasInternet && firewalls.length === 0) {
    add({
      severity: 'critical',
      title: 'Aucun pare-feu entre le réseau et l’extérieur',
      detail: 'Toute liaison vers Internet traverse un équipement de filtrage : ajoutez un pare-feu en bordure.',
      targets: nodes.filter((n) => n.type === 'internet').map((n) => n.id),
      rule: 'no-firewall',
    });
  }

  // 6. Règles de pare-feu
  for (const fw of firewalls) {
    const rules = fw.rules || [];
    if (!rules.length) {
      add({
        severity: 'medium',
        title: `« ${fw.name} » n’a aucune règle définie`,
        detail: 'Le refus par défaut s’appliquera à tout : documentez au minimum les flux autorisés.',
        targets: [fw.id],
        rule: 'fw-empty',
      });
      continue;
    }
    for (const r of rules) {
      if (r.enabled === false) continue;
      const wide = (r.src === 'any' || !r.src) && (r.dst === 'any' || !r.dst)
        && (!r.service || r.service === 'any') && r.action === 'allow';
      if (wide) {
        add({
          severity: 'high',
          title: `Règle trop permissive sur « ${fw.name} »`,
          detail: `« ${r.name} » autorise tout, de partout vers partout, sur tous les services.`,
          targets: [fw.id],
          rule: 'fw-any-any',
        });
      }
    }
  }

  // 7. Exposition directe de serveurs depuis Internet
  for (const n of nodes) {
    const services = parseServiceList(n.services || '');
    if (!services.valid) {
      add({
        severity: 'medium',
        title: `Déclaration de services invalide sur « ${n.name} »`,
        detail: 'Utilisez des services au format tcp/443 ou udp/53 pour que les tests de flux les interprètent.',
        targets: [n.id],
        rule: 'invalid-service-declaration',
      });
    }
    if (categoryOf(n.type) !== 'server') continue;
    const exposed = (n.exposedPorts || '').split(/[\s,;]+/).filter(Boolean);
    const declaredPorts = [...exposed, ...(services.valid ? services.services.map((entry) => String(entry.port)) : [])];
    if (!declaredPorts.length) continue;
    const risky = [...new Set(declaredPorts.filter((p) => RISKY_SERVICES.some((s) => s.ports.includes(p))))];
    if (!risky.length) continue;
    const path = hasInternet
      ? shortestPath(index, nodes.find((x) => x.type === 'internet')?.id, n.id)
      : null;
    const crossesFw = (path || []).some((id) => index.byId.get(id).type === 'firewall');
    if (!crossesFw) {
      const names = risky.map((p) => RISKY_SERVICES.find((s) => s.ports.includes(p)).name);
      add({
        severity: 'critical',
        title: `« ${n.name} » expose ${names.join(', ')} sans filtrage`,
        detail: `Ports ${risky.join(', ')} joignables depuis l’extérieur sans pare-feu sur le trajet. Placez l’équipement en DMZ filtrée.`,
        targets: [n.id],
        rule: 'exposed-service',
      });
    }
  }

  // 8. Segmentation Wi-Fi / IoT
  const aps = nodes.filter((n) => n.type === 'ap');
  const iot = nodes.filter((n) => n.type === 'iot' || n.type === 'camera');
  const serverVlans = new Set(
    nodes.filter((n) => categoryOf(n.type) === 'server' && n.vlan).map((n) => String(n.vlan)),
  );
  for (const ap of aps) {
    if (!ap.vlan) {
      add({
        severity: 'medium',
        title: `Point d’accès « ${ap.name} » sans VLAN dédié`,
        detail: 'Le sans-fil doit être isolé dans son propre VLAN (invités / utilisateurs) pour limiter la propagation.',
        targets: [ap.id],
        rule: 'ap-vlan',
      });
    } else if (serverVlans.has(String(ap.vlan))) {
      add({
        severity: 'high',
        title: `Le Wi-Fi « ${ap.name} » partage le VLAN des serveurs`,
        detail: `VLAN ${ap.vlan} utilisé à la fois par le sans-fil et les serveurs : cloisonnez.`,
        targets: [ap.id],
        rule: 'ap-server-vlan',
      });
    }
  }
  if (iot.length) {
    const unsegmented = iot.filter((n) => !n.vlan || serverVlans.has(String(n.vlan)));
    if (unsegmented.length) {
      add({
        severity: 'medium',
        title: `${unsegmented.length} ${pl(unsegmented.length, 'équipement')} IoT/caméra non ${pl(unsegmented.length, 'segmenté')}`,
        detail: `${unsegmented.map((n) => n.name).join(', ')} : les objets connectés doivent vivre dans un VLAN isolé.`,
        targets: unsegmented.map((n) => n.id),
        rule: 'iot-vlan',
      });
    }
  }

  for (const link of links) {
    const endpoints = [index.byId.get(link.a), index.byId.get(link.b)].filter(Boolean);
    if (link.media === 'wifi' && !['wpa2', 'wpa3'].includes(link.security)) {
      add({
        severity: 'medium',
        title: `Protection Wi-Fi non documentée sur « ${endpoints.map((node) => node.name).join(' ↔ ')} »`,
        detail: 'Le choix du Wi-Fi ne configure pas son chiffrement. Documentez WPA2/WPA3 et la segmentation attendue.',
        targets: endpoints.map((node) => node.id),
        links: [link.id],
        rule: 'wireless-link-security',
      });
    }
    if (link.media === 'vpn' && !['ipsec', 'tls'].includes(link.security)) {
      add({
        severity: 'medium',
        title: `Protection du tunnel non documentée sur « ${endpoints.map((node) => node.name).join(' ↔ ')} »`,
        detail: 'Un VPN est une liaison logique, pas une garantie automatique de chiffrement ; renseignez la protection prévue.',
        targets: endpoints.map((node) => node.id),
        links: [link.id],
        rule: 'vpn-link-security',
      });
    }
    if (link.vlanMode === 'trunk' && !String(link.vlan || '').trim()) {
      add({
        severity: 'low',
        title: `Liste de VLAN non restreinte sur le trunk « ${endpoints.map((node) => node.name).join(' ↔ ')} »`,
        detail: 'Aucun VLAN autorisé n’est documenté. Limitez les VLAN transportés au besoin de la liaison.',
        targets: endpoints.map((node) => node.id),
        links: [link.id],
        rule: 'unrestricted-vlan-trunk',
      });
    }
  }

  // 9. Résilience : liaisons d'infrastructure sans redondance
  const INFRA = ['router', 'switch', 'switchL3', 'firewall', 'lb'];
  const bridges = findBridges(index);
  const criticalBridges = bridges.filter((l) => {
    const a = index.byId.get(l.a);
    const b = index.byId.get(l.b);
    return INFRA.includes(a?.type) && INFRA.includes(b?.type);
  });
  if (criticalBridges.length) {
    add({
      severity: 'medium',
      title: `${criticalBridges.length} ${pl(criticalBridges.length, 'liaison')} sans redondance`,
      detail: `La rupture de ${criticalBridges.map((l) => `« ${index.byId.get(l.a).name} ↔ ${index.byId.get(l.b).name} »`).join(', ')} isole une partie du réseau.`,
      targets: [],
      rule: 'single-point-of-failure',
      links: criticalBridges.map((l) => l.id),
    });
  }

  const components = connectedComponents(index);
  const componentIds = new Set(components.values());
  const connected = nodes.filter((n) => (index.adjacency.get(n.id) || []).length > 0);
  if (connected.length && componentIds.size > 1) {
    add({
      severity: 'medium',
      title: `Le schéma comporte ${componentIds.size} îlots séparés`,
      detail: 'Plusieurs groupes d’équipements ne communiquent pas entre eux (volontaire ? à documenter sinon).',
      targets: [],
      rule: 'islands',
    });
  }

  // 10. Sortie Internet
  const routers = nodes.filter((n) => n.type === 'router');
  if (hasInternet && !routers.length && !firewalls.length) {
    add({
      severity: 'low',
      title: 'Aucun routeur de passerelle',
      detail: 'Sans passerelle par défaut, les hôtes locaux ne pourront pas joindre l’extérieur.',
      targets: [],
      rule: 'no-router',
    });
  }

  // 11. Documentation minimale : une adresse est attendue sur le réseau et les serveurs
  const undocumented = nodes.filter(
    (n) => ['server', 'network'].includes(categoryOf(n.type)) && !n.ip,
  );
  if (undocumented.length) {
    add({
      severity: 'low',
      title: `${undocumented.length} ${pl(undocumented.length, 'équipement')} sans adresse renseignée`,
      detail: `${undocumented.slice(0, 5).map((n) => n.name).join(', ')}${undocumented.length > 5 ? '…' : ''} : le plan d’adressage reste incomplet.`,
      targets: undocumented.map((n) => n.id),
      rule: 'undocumented',
    });
  }

  // 12. Deux zones câblées en direct, sans équipement de filtrage entre elles
  for (const l of links) {
    const a = index.byId.get(l.a);
    const b = index.byId.get(l.b);
    if (!a || !b) continue;
    const za = zoneOf(a, zones);
    const zb = zoneOf(b, zones);
    if (!za || !zb || za.id === zb.id) continue;
    if (a.type === 'firewall' || b.type === 'firewall') continue;
    add({
      severity: 'high',
      title: `Liaison directe non filtrée : ${za.name} ↔ ${zb.name}`,
      detail: `« ${a.name} » et « ${b.name} » relient deux zones sans passer par un pare-feu : le trafic ne serait pas inspecté.`,
      targets: [a.id, b.id],
      rule: 'unfiltered-zone-link',
      links: [l.id],
    });
  }

  // Score
  const penalty = findings.reduce((s, f) => s + (SEVERITY[f.severity]?.weight || 0), 0);
  const score = Math.max(0, Math.round(100 - penalty));
  const counts = {
    nodes: nodes.length,
    links: links.length,
    zones: zones.length,
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
  };

  const order = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return { score, maxScore: 100, findings, counts };
}

let counter = 0;
function cryptoId() {
  counter += 1;
  return `f${counter}-${Math.random().toString(36).slice(2, 7)}`;
}
