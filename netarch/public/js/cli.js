import { cidrInfo, isValidIPv4, maskToPrefix } from './net.js';

export function cliPrompt(node, mode) {
  const suffix = mode === 'config' ? '(config)#' : mode === 'privileged' ? '#' : '>';
  return `${node.name || 'Switch'}${suffix}`;
}

function routeTable(node) {
  const routes = Array.isArray(node.routes) ? node.routes : [];
  if (!routes.length) return 'Aucune route statique configurée.';
  return [
    'Codes : S = statique',
    ...routes.map((route) => `S    ${route.destination} [1/${route.metric ?? 1}] via ${route.nextHop}`),
  ].join('\n');
}

function runningConfig(node) {
  const lines = [`hostname ${node.name || 'Switch'}`, '!', 'ip routing'];
  for (const route of node.routes || []) {
    const info = cidrInfo(route.destination || '');
    if (!info.valid) continue;
    lines.push(`ip route ${info.network} ${info.mask} ${route.nextHop}${route.metric > 1 ? ` ${route.metric}` : ''}`);
  }
  lines.push('!');
  return lines.join('\n');
}

export function executeCliCommand(node, command, mode = 'user') {
  const input = String(command || '').trim();
  if (!input) return { mode, output: '' };
  const tokens = input.split(/\s+/);
  const normalized = tokens.map((token) => token.toLowerCase());
  const is = (expected) => normalized.join(' ') === expected;

  if (is('help') || is('?')) {
    return {
      mode,
      output: [
        'Commandes prises en charge : enable, configure terminal, exit, end,',
        'show ip route, show running-config, hostname <nom>, ip route <réseau> <masque> <passerelle> [métrique],',
        'no ip route <réseau> <masque> <passerelle>.',
        'Sous-ensemble pédagogique : pas de commandes IOS complètes ni d’accès au système.',
      ].join('\n'),
    };
  }
  if (is('enable') && mode === 'user') return { mode: 'privileged', output: '' };
  if ((is('configure terminal') || is('conf t')) && mode === 'privileged') {
    return { mode: 'config', output: 'Mode de configuration globale. Entrez end pour revenir au mode privilégié.' };
  }
  if (is('end') && mode === 'config') return { mode: 'privileged', output: 'Fin de la configuration.' };
  if (is('exit') && mode !== 'user') {
    return { mode: mode === 'config' ? 'privileged' : 'user', output: '' };
  }
  if (is('show ip route') && mode !== 'user') return { mode, output: routeTable(node) };
  if (is('show running-config') && mode !== 'user') return { mode, output: runningConfig(node) };

  const hostnameMatch = input.match(/^hostname\s+([A-Za-z0-9][A-Za-z0-9_.-]{0,62})$/i);
  if (hostnameMatch && mode === 'config') {
    return { mode, output: '', changes: { name: hostnameMatch[1] } };
  }

  const routeMatch = input.match(/^(no\s+)?ip\s+route\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(\S+))?$/i);
  if (routeMatch && mode === 'config') {
    const [, remove, network, mask, nextHop, rawMetric] = routeMatch;
    const prefix = maskToPrefix(mask);
    if (prefix === null || !isValidIPv4(network) || !isValidIPv4(nextHop)) {
      return { mode, error: 'Réseau, masque contigu et passerelle IPv4 valides requis.' };
    }
    const subnet = cidrInfo(`${network}/${prefix}`);
    if (!subnet.valid || subnet.network !== network) {
      return { mode, error: 'L’adresse de destination doit être l’adresse réseau canonique du préfixe.' };
    }
    const metric = rawMetric === undefined ? 1 : Number(rawMetric);
    if (!remove && (!Number.isInteger(metric) || metric < 1 || metric > 255)) {
      return { mode, error: 'La métrique doit être un entier compris entre 1 et 255.' };
    }
    const routes = Array.isArray(node.routes) ? node.routes : [];
    const existing = routes.findIndex((route) => route.destination === subnet.cidr && route.nextHop === nextHop);
    if (remove) {
      if (existing < 0) return { mode, error: `Aucune route ${subnet.cidr} via ${nextHop} à supprimer.` };
      return {
        mode,
        output: `Route statique supprimée : ${subnet.cidr} via ${nextHop}.`,
        changes: { routes: routes.filter((_, index) => index !== existing) },
      };
    }
    const route = { id: existing < 0 ? `cli-${Date.now().toString(36)}` : routes[existing].id, destination: subnet.cidr, nextHop, metric };
    const updatedRoutes = [...routes];
    if (existing < 0) updatedRoutes.push(route);
    else updatedRoutes[existing] = route;
    return {
      mode,
      output: `Route statique ${existing < 0 ? 'ajoutée' : 'mise à jour'} : ${subnet.cidr} via ${nextHop}, métrique ${metric}.`,
      changes: { routes: updatedRoutes },
    };
  }

  if (/^(show|hostname|ip route|no ip route|configure|conf|enable|end|exit)\b/i.test(input)) {
    if ((normalized[0] === 'show' && mode === 'user')
      || (['hostname', 'ip', 'no'].includes(normalized[0]) && mode !== 'config')
      || (['configure', 'conf'].includes(normalized[0]) && mode !== 'privileged')
      || (['end'].includes(normalized[0]) && mode !== 'config')
      || (['enable'].includes(normalized[0]) && mode !== 'user')) {
      return { mode, error: `Commande indisponible en mode ${mode}.` };
    }
  }
  return { mode, error: `Commande non prise en charge : ${input}. Entrez help pour la liste.` };
}
