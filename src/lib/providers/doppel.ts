/**
 * doppel.fit: only the public agent list is used. Its product / QC endpoints return
 * encrypted payloads meant for its own site, so Almanus links to doppel.fit instead.
 */
import { cached, getJson } from './http';

export type DoppelAgent = { name: string; highlighted: boolean };

export function getDoppelAgents(force = false): Promise<DoppelAgent[]> {
  return cached('doppel:agents', 24 * 3600 * 1000, async () => {
    const j = await getJson<{ agents?: any[] }>('https://doppel.fit/api/v1/agents');
    return (j.agents ?? []).map((a) => ({ name: String(a.name ?? ''), highlighted: !!a.highlighted }));
  }, force);
}
