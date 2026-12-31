import type {SSHDestination} from '../../typings/common';

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const username = /^[a-z0-9._][a-z0-9._-]*$/i;

function validHost(host: string) {
  if (host.includes(':')) {
    if (!/^[a-f0-9:.]+$/i.test(host)) return false;
    try {
      // URL validates the IPv6 literal without accepting a port in the host field.
      new URL('ssh://[' + host + ']');
      return true;
    } catch {
      return false;
    }
  }
  return host.length <= 253 && host.replace(/\.$/, '').split('.').every(part => label.test(part));
}

// Plugins can also send a structured destination directly through window.rpc.
export function validDestination(value: SSHDestination) {
  if (typeof value?.host !== 'string' || !validHost(value.host)) return false;
  const {user, port} = value;
  if (user !== undefined && (typeof user !== 'string' || !username.test(user))) return false;
  return port === undefined || (Number.isInteger(port) && port > 0 && port <= 65535);
}

export function parseSSHUrl(input: string): SSHDestination | null {
  if (!/^ssh:\/\//i.test(input) || /[\r\n\t]/.test(input)) return null;
  try {
    const url = new URL(input);
    if (url.password) return null;
    const host = url.hostname;
    const destination: SSHDestination = {host: host.startsWith('[') ? host.slice(1, -1) : host};
    if (url.username) destination.user = decodeURIComponent(url.username);
    if (url.port) destination.port = Number(url.port);
    return validDestination(destination) ? destination : null;
  } catch {
    return null;
  }
}
