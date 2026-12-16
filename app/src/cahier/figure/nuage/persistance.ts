import type { DescripteurPersistanceMarque } from '../persistanceMarque'

/** Facette de persistance du Nuage (mark point) : encodages + repères top-level. */
export const persistanceNuage: DescripteurPersistanceMarque = {
  mark: 'point',

  validerSpec(value, _encodings, ctx) {
    if (value.bars !== undefined) return 'figure.bars'
    if (value.courbe !== undefined) return 'figure.courbe'
    if (value.reperes !== undefined) {
      const err = ctx.validateReperesObject(value.reperes, 'figure.reperes')
      if (err) return err
    }
    return null
  },

  normaliserSpec(spec) {
    return spec
  },
}
