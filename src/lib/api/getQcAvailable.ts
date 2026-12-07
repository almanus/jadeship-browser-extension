import type { CnLink } from 'cn-links';

import { Config } from '../../Config';
import type { QcResponse } from '../../models';
import { fetchData } from './fetchData';

export function generateLink(link: CnLink): string {
  return `https://doppel.fit/item/${link.marketplace}/${link.id}`;
}

export async function getQcAvailable(
  cnLink: CnLink
): Promise<QcResponse | null> {
  const data = await fetchData(Config.host.qc, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: cnLink.id,
      marketplace: cnLink.marketplace,
    }),
  });
  return data;
}
