import type { Agent } from 'cn-links';

export function getImageAgent(agent: Agent) {
  const src = `../public/agent_logos/${agent}_logo.png`;
  return `<img src="${chrome.runtime.getURL(src)}" style="height:16px;width:16px;flex-shrink:0;vertical-align:middle;image-rendering:crisp-edges;image-rendering:-webkit-optimize-contrast;border-radius:3px;">`;
}
