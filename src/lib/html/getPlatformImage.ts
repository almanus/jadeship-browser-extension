import type { Platform } from '../../models';

export function getPlatformImage(platform: Platform) {
  const src = `../public/platform_logos/${platform.toLowerCase()}_logo.png`;
  return `<img src="${chrome.runtime.getURL(src)}" style="height:16px;width:16px;flex-shrink:0;vertical-align:middle;image-rendering:crisp-edges;image-rendering:-webkit-optimize-contrast;border-radius:3px;">`;
}
