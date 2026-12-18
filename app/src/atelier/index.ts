/**
 * Public surface of the Atelier model (ADR-0046 containment).
 *
 * Only the page contract, the link codec, the acquisition seam and the pure
 * join are exposed. Nothing here carries a direction, a rank or a computed
 * indicator value into a fiche, a Page d'indicateur or a map.
 */

export { nextBlockId } from './state'
export type { AtelierBlock } from './state'












