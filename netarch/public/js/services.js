export function parseServiceList(value = '') {
  const entries = String(value).split(/[,;\s]+/).filter(Boolean);
  const services = [];
  for (const entry of entries) {
    const match = /^(tcp|udp)\/(\d{1,5})$/i.exec(entry);
    if (!match) return { valid: false, services: [] };
    const port = Number(match[2]);
    if (port < 1 || port > 65535) return { valid: false, services: [] };
    const protocol = match[1].toLowerCase();
    if (!services.some((service) => service.protocol === protocol && service.port === port)) {
      services.push({ protocol, port });
    }
  }
  return { valid: true, services };
}
