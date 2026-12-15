import manifest from '../../manifest.json';
import { isNewer, pickZip, repoFromHomepage } from '../lib/updater';

describe('updater', () => {
  it('compares versions numerically', () => {
    expect(isNewer('2.10.0', '2.9.1')).toBe(true);
    expect(isNewer('v2.4.0', '2.3.2')).toBe(true);
    expect(isNewer('2.4', '2.4.0')).toBe(false);
    expect(isNewer('2.3.2', '2.4.0')).toBe(false);
    expect(isNewer(undefined, '2.4.0')).toBe(false);
  });

  it('picks the Chromium zip, never the Firefox one', () => {
    const a = (name: string) => ({
      name,
      browser_download_url: `https://x/${name}`,
    });
    expect(pickZip([a('firefox.zip'), a('chromium.zip')])).toBe(
      'https://x/chromium.zip'
    );
    expect(pickZip([a('firefox.zip')])).toBeNull();
    expect(pickZip([])).toBeNull();
  });

  it('derives the repo and native host name from the manifest', () => {
    expect((manifest as any).homepage_url).toBe(
      'https://github.com/almanus/jadeship-browser-extension'
    );
    expect(repoFromHomepage((manifest as any).homepage_url)).toEqual({
      owner: 'almanus',
      repo: 'jadeship-browser-extension',
    });
    expect(manifest.permissions).toEqual(
      expect.arrayContaining(['notifications', 'alarms'])
    );
    expect(manifest.permissions).not.toContain('nativeMessaging');
  });
});
