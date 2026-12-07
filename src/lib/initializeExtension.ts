import type { Settings } from '../models/Settings';
import { defaultSettings } from '../models/Settings';
import { sanitizeAgents } from './agents';
import { isChromeStorage } from './storage';

/**
 * This script initializes local storage with default values and from the api.
 * @returns void
 */
export async function initializeExtension(
  storage: typeof browser.storage | typeof chrome.storage | null
) {
  if (!storage) {
    console.error('Storage is not available.');
    return;
  }
  // Check if we're running in Chrome
  if (isChromeStorage(storage)) {
    Object.keys(defaultSettings).forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(defaultSettings, key)) {
        const param: { [key: string]: any } = { [key]: null };
        storage.local.get(param, (result) => {
          // Only proceed if the previous local storage does not have the key
          if (
            !Object.prototype.hasOwnProperty.call(result, key) ||
            result[key] === undefined ||
            result[key] === null
          ) {
            const defaultVal = defaultSettings[key as keyof Settings];
            console.debug(
              `Key does not exist. Creating key '${key}' with value: ${defaultVal}`
            );
            storage.local.set({ [key]: defaultVal });
            storage.local.get(param, (r) => {
              if (r[key] !== defaultVal) {
                console.error(`Setting unsuccessful: ${r[key]} ${defaultVal}`);
              }
            });
          } else {
            console.debug(
              `Key '${key}' already exists with value: ${result[key]}`
            );
          }
        });
      }
    });
  }

  // Check if we're running in Firefox
  if (!isChromeStorage(storage)) {
    Object.keys(defaultSettings).forEach((key) => {
      const params: { [key: string]: any } = {};
      params[key] = null;
      storage.local.get(params).then((result) => {
        if (
          !Object.prototype.hasOwnProperty.call(result, key) ||
          !result[key]
        ) {
          const defaultVal = defaultSettings[key as keyof Settings];
          storage.local.set({ [key]: defaultVal });
        }
      });
    });
  }

  // Move stored agent settings onto the trusted agent list.
  if (isChromeStorage(storage)) {
    storage.local.get(['myAgent', 'agentsInToolbar'], (r) => {
      if (r.myAgent === undefined && r.agentsInToolbar === undefined) return;
      const fixed = sanitizeAgents(r.myAgent, r.agentsInToolbar);
      if (fixed.myAgent !== r.myAgent || JSON.stringify(fixed.agentsInToolbar) !== JSON.stringify(r.agentsInToolbar)) {
        storage.local.set(fixed);
      }
    });
  }

  // Build affiliate data from the user's custom referral refs (no external API call).
  function buildAffiliateFromRefs(refs: Partial<Record<string, string>>) {
    return Object.fromEntries(
      Object.entries(refs)
        .filter(([, url]) => typeof url === 'string' && url.trim() !== '')
        .map(([agent, url]) => [
          agent,
          { signupRef: '', itemRef: '', signupLink: url },
        ])
    );
  }

  if (isChromeStorage(storage)) {
    storage.local.get('customAffiliateRefs', (result) => {
      const refs = result.customAffiliateRefs ?? {};
      const affiliateData = buildAffiliateFromRefs(refs);
      storage.local.set({ affiliate: affiliateData });
    });
  } else {
    storage.local
      .get('customAffiliateRefs')
      .then((result) => {
        const refs = (result.customAffiliateRefs as Partial<Record<string, string>>) ?? {};
        const affiliateData = buildAffiliateFromRefs(refs);
        storage.local.set({ affiliate: affiliateData });
      })
      .catch((error) => console.error('Error reading custom affiliate refs:', error));
  }
}
