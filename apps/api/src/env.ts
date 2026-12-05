import { existsSync, readFileSync } from 'fs';
import * as path from 'path';

/** Minimal .env loader (apps/api/.env) — avoids an extra dependency. Real env vars win. */
export function loadEnv(file = path.resolve(__dirname, '..', '.env')) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    const val = m[2].replace(/^["']|["']$/g, '');
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}
