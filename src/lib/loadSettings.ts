import type { Settings } from '../models/Settings';
import { sanitizeAgents } from './agents';
import { settingNames } from '../models/Settings';
import { getStorage, isChromeStorage } from './storage';

export function loadSettings(settings?: string[]): Promise<Settings | null> {
  const storage = getStorage();
  if (!storage) {
    return new Promise((resolve) => {
      resolve(null);
    });
  }

  if (isChromeStorage(storage)) {
    return new Promise((resolve) => {
      storage.local.get(settings ?? settingNames, (data) => {
        resolve(withTrustedAgents(data as Settings));
      });
    });
  }
  return (storage.local.get(settings ?? settingNames) as Promise<Settings>).then(withTrustedAgents);
}

/** Older installs may still point at agents Almanus no longer offers. */
function withTrustedAgents(s: Settings): Settings {
  if (!s || (s.myAgent === undefined && s.agentsInToolbar === undefined)) return s;
  return { ...s, ...sanitizeAgents(s.myAgent, s.agentsInToolbar) };
}
