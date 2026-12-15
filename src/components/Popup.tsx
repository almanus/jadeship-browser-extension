import React, { useCallback, useEffect, useState } from 'react';

import { sanitizeAgents } from '../lib/agents';
import { getStorage, isChromeStorage } from '../lib/storage';
import { kvGet, kvOnChange } from '../lib/tools/kv';
import { getWishlist } from '../lib/tools/wishlist';
import type { Settings } from '../models';
import { defaultSettings, settingNames } from '../models/Settings';
import DevTab from './DevTab';
import SavedTab from './SavedTab';
import SettingsTab from './SettingsTab';
import ToolsTab from './ToolsTab';
import TranslateTab from './TranslateTab';
import { UpdateBanner } from './Updates';

type Tab = 'tools' | 'saved' | 'translate' | 'settings' | 'dev';

const Popup = () => {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>('tools');
  const [saved, setSaved] = useState(0);
  const [devMode, setDevMode] = useState(false);
  const storage = getStorage();
  const theme = settings.theme ?? 'dark';

  // Load once. Writes below only touch the keys that changed, so nothing gets overwritten
  // with defaults while loading (this used to reset "My agent").
  useEffect(() => {
    const apply = (data: Partial<Settings>) => {
      const merged = {
        ...defaultSettings,
        ...data,
        isDefault: false,
      } as Settings;
      setSettings({
        ...merged,
        ...sanitizeAgents(merged.myAgent, merged.agentsInToolbar),
      });
      setLoaded(true);
    };
    if (isChromeStorage(storage))
      storage.local.get(settingNames, (d) => apply(d as Partial<Settings>));
    else if (storage)
      storage.local
        .get(settingNames)
        .then((d) => apply(d as Partial<Settings>));
    else setLoaded(true);
  }, []);

  useEffect(() => {
    getWishlist().then((l) => setSaved(l.length));
    kvGet({ almDevMode: false }).then((r) => setDevMode(!!r.almDevMode));
    return kvOnChange((c, area) => {
      if (area === 'local' && c.almDevMode) setDevMode(!!c.almDevMode.newValue);
    });
  }, []);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((prev) => ({ ...prev, ...patch, isDefault: false }));
      storage?.local.set({ ...patch, isDefault: false });
    },
    [storage]
  );

  const tabs: [Tab, string][] = [
    ['tools', 'Tools'],
    ['saved', 'Saved'],
    ['translate', 'Translate'],
    ['settings', 'Settings'],
  ];
  if (devMode) tabs.push(['dev', 'Dev']);
  const current = !devMode && tab === 'dev' ? 'settings' : tab;

  return (
    <div className="alm-root" data-theme={theme}>
      <div className="alm-header">
        <a
          className="alm-logo"
          href="https://doppel.fit"
          target="_blank"
          rel="noreferrer"
          title="doppel.fit"
        >
          almanus<b>.</b>
        </a>
        <div className="alm-head-actions">
          <button
            className="alm-icon-btn"
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            onClick={() =>
              update({ theme: theme === 'dark' ? 'light' : 'dark' })
            }
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </div>
      </div>

      <div className="alm-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={current === id}
            className={`alm-tab${current === id ? ' active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
            {id === 'saved' && saved > 0 && (
              <span className="alm-badge">{saved}</span>
            )}
          </button>
        ))}
      </div>

      <div className="alm-body">
        <UpdateBanner />
        {!loaded ? null : (
          <>
            {current === 'tools' && <ToolsTab settings={settings} />}
            {current === 'saved' && (
              <SavedTab settings={settings} onCount={setSaved} />
            )}
            {current === 'translate' && <TranslateTab />}
            {current === 'settings' && (
              <SettingsTab settings={settings} update={update} />
            )}
            {current === 'dev' && <DevTab />}
          </>
        )}
      </div>
    </div>
  );
};

export default Popup;
