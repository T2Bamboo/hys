import JSON5 from 'json5';
import type {LegacyConfig} from '../types/config';

// Import the literal object of Hyper 3 configs without executing a user's startup script.
export function parseHyperConfig(source: string): LegacyConfig {
  const marker = /^\s*module\.exports\s*=\s*/m.exec(source);
  let literal = marker ? source.slice(marker.index + marker[0].length) : source;
  literal = literal.replace(/}\s*;\s*(?:\/\/[^\n]*\s*)*$/, '}');
  literal = literal.replace(/`([^`]*?)`/g, (_, contents: string) => {
    if (contents.includes('${')) throw new Error('Dynamic templates require a JSON export from Hyper');
    return JSON.stringify(contents);
  });
  const parsed = JSON5.parse(literal);
  if (!parsed?.config || typeof parsed.config !== 'object') throw new Error('Missing config object');
  return parsed;
}
