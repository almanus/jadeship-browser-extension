import { redirectListenerUrls } from './data/redirectListenerUrls';
import { initializeExtension } from './lib/initializeExtension';
import { startInsights } from './lib/insights/background';
import { startSessionKeeper } from './lib/sessionKeeper';
import { getStorage, isChromeStorage } from './lib/storage';
import { startTranslatorProxy } from './lib/translatorProxy';
import { startUpdater } from './lib/updater';

/**
 * Path of the redirect script inside the installed extension. A dev load of
 * the repo root serves it from build/js/, the release zip from js/. Follow the
 * service worker's own location so both work.
 */
function redirectScriptPath(): string {
  const worker =
    (chrome.runtime.getManifest().background as { service_worker?: string })
      ?.service_worker ?? '';
  const dir = worker.replace(/^\.\//, '').replace(/[^/]*$/, '');
  return `${dir || 'js/'}redirect.js`;
}

/**
 * Adds a listener to listen for redirect events.
 */
function addRedirectListener(isChrome: boolean) {
  if (isChrome) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (changeInfo.status === 'complete') return;
      if (!changeInfo.url) return;
      const url = new URL(changeInfo.url);
      if (redirectListenerUrls.some((x) => url.host.endsWith(x.hostSuffix))) {
        chrome.scripting
          .executeScript({
            target: { tabId, allFrames: true },
            files: [redirectScriptPath()],
          })
          .catch((error) => {
            // Tab closed, navigated away or a restricted frame: nothing to do.
            console.debug('[almanus] redirect inject skipped', error);
          });
      }
    });
  } else {
    // TODO: Figure out how to get this to work in Firefox
    browser.webNavigation.onHistoryStateUpdated.addListener((details) => {
      browser.tabs
        .executeScript(details.tabId, {
          file: './js/redirect.js',
          allFrames: true,
        })
        .then((result) => {
          console.log(result);
        })
        .catch((error) => {
          console.error('Error executing script:', error);
        });
    });
  }
}

function main() {
  // Keep Superbuy logged in + serve the built-in translator.
  startSessionKeeper();
  startTranslatorProxy();
  startInsights();
  startUpdater();

  const storage = getStorage();
  initializeExtension(storage).finally(() => {
    addRedirectListener(isChromeStorage(storage));
  });
}

main();
