/**
 * Registre des attributs de référence en Couleur (#1369 r17) : disponibilité
 * pilotée par la donnée, résolutions par territoire, ordres déclarés.
 */
import { describe, expect, it } from 'vitest'

import type { Territoire } from '@/payload/types'
import {
  attributReference, attributsDisponibles, categoriesReference, indexReference,
} from '@/cahier/figure/referencesCouleur'

const commune = (over: Partial<Territoire>): Territoire => ({
  territoire: '35000', type: 'commune', nom: 'Commune', departement: '35', epci: '200000001',
  classe_densite_code: '5', classe_densite_libelle_public: 'bourgs ruraux bretons',
  classe_densite_libelle_insee: 'Bourgs ruraux', littoral_code: 'NC', ...over,
} as Territoire)

const reference: Territoire[] = [
  { territoire: '35', type: 'departement', nom: 'Ille-et-Vilaine', departement: null, epci: null } as Territoire,
  { territoire: '22', type: 'departement', nom: "Côtes-d'Armor", departement: null, epci: null } as Territoire,
  { territoire: '29', type: 'departement', nom: 'Finistère', departement: null, epci: null } as Territoire,
  { territoire: '200000001', type: 'epci', nom: 'Rennes Métropole', departement: '35', epci: null } as Territoire,
  commune({ territoire: '35238', nom: 'Rennes', classe_densite_code: '1', classe_densite_libelle_public: 'grandes villes bretonnes', classe_densite_libelle_insee: 'Grande ville', littoral_code: 'NC' }),
  commune({ territoire: '29083', nom: 'Île-de-Sein', departement: '29', epci: null, classe_densite_code: '7', classe_densite_libelle_public: 'communes rurales à habitat très dispersé en Bretagne', classe_densite_libelle_insee: 'Rural à habitat très dispersé', littoral_code: 'C' }),
  commune({ territoire: '22100', nom: 'Dinan', departement: '22', epci: '200000099', classe_densite_code: '5' }),
]

const parId = indexReference(reference)

describe('registre des références couleur (#1369)', () => {
  it('offre les attributs portés par la donnée au niveau demandé, pas les autres', () => {
    expect(attributsDisponibles(reference, 'commune').map((a) => a.key))
      .toEqual(['classe-densite', 'littoral', 'epci', 'departement'])
    // Au niveau EPCI : seul le département est porté par les EPCIs de la référence.
    expect(attributsDisponibles(reference, 'epci').map((a) => a.key)).toEqual(['departement'])
    // Sans littoral publié nulle part : l'attribut n'est pas offert.
    const sansLittoral = reference.map((t) => ({ ...t, littoral_code: null }))
    expect(attributsDisponibles(sansLittoral, 'commune').map((a) => a.key))
      .toEqual(['classe-densite', 'epci', 'departement'])
  })

  it('résout des libellés réels, jamais des codes bruts', () => {
    const rennes = reference.find((t) => t.territoire === '35238')!
    expect(attributReference('epci')!.resolve(rennes, parId)).toEqual({ key: '200000001', label: 'Rennes Métropole' })
    expect(attributReference('departement')!.resolve(rennes, parId)).toEqual({ key: '35', label: 'Ille-et-Vilaine' })
    expect(attributReference('littoral')!.resolve(rennes, parId)).toEqual({ key: 'NC', label: 'Non littorale' })
    expect(attributReference('classe-densite')!.resolve(rennes, parId)).toEqual({ key: '1', label: 'grandes villes bretonnes' })
    // EPCI absent de la référence : aucune résolution plutôt qu'un code affiché.
    const dinan = reference.find((t) => t.territoire === '22100')!
    expect(attributReference('epci')!.resolve(dinan, parId)).toBeNull()
    // Commune sans EPCI : non coloriée.
    const sein = reference.find((t) => t.territoire === '29083')!
    expect(attributReference('epci')!.resolve(sein, parId)).toBeNull()
    expect(attributReference('inconnu')).toBeUndefined()
  })

  it('libellé relatif par attribut (#1463) : « Même X que le territoire », littoral à part', () => {
    expect(attributReference('epci')!.libelleRelatif).toBe('Même EPCI que le territoire')
    expect(attributReference('classe-densite')!.libelleRelatif).toBe('Même classe de densité que le territoire')
    expect(attributReference('departement')!.libelleRelatif).toBe('Même département que le territoire')
    expect(attributReference('littoral')!.libelleRelatif).toBe('Littoral comme le territoire')
  })

  it('classe de densité : catégories présentes triées par code producteur', () => {
    expect(categoriesReference(attributReference('classe-densite')!, reference, 'commune').map((c) => c.key))
      .toEqual(['1', '5', '7'])
  })

  it('littoral : C avant NC ; EPCI et département en ordre de la référence', () => {
    expect(categoriesReference(attributReference('littoral')!, reference, 'commune').map((c) => c.key)).toEqual(['C', 'NC'])
    expect(categoriesReference(attributReference('epci')!, reference, 'commune')).toEqual([{ key: '200000001', label: 'Rennes Métropole' }])
    expect(categoriesReference(attributReference('departement')!, reference, 'commune').map((c) => c.key)).toEqual(['35', '29', '22'])
  })
})
