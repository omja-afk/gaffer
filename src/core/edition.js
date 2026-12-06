/* Which edition this page is.
 *
 * The two editions are separate sites rather than a menu choice: FC 27 at the
 * root, FIFA 18 under /fifa18/. Each page declares its own, and everything
 * downstream — the setup flow, the save slots — reads it from here.
 *
 * Keeping them apart means the squads, the save files and the bookmarks never
 * get mixed up, and a career started in one is not sitting in the other's list.
 */

import { EDITIONS } from './data.js';

const DEFAULT = 'fc27';

/** The edition id this page is locked to. */
export function editionId() {
  const declared = typeof window !== 'undefined' ? window.__GAFFER_EDITION : null;
  return EDITIONS.some((e) => e.id === declared) ? declared : DEFAULT;
}

export const edition = () => EDITIONS.find((e) => e.id === editionId()) || EDITIONS[0];

/** The other edition, and where it lives, for the link between the two. */
export function otherEdition() {
  const me = editionId();
  const other = EDITIONS.find((e) => e.id !== me) || EDITIONS[0];
  return { ...other, href: me === DEFAULT ? 'fifa18/' : '../' };
}
