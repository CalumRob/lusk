/**
 * Une Condition sans borne n'est jamais stockée (#1654, revue de PR round 5) :
 * le Filtre la garde « libre » en brouillon seulement ; le validateur fermé du
 * stockage la refuse, et `deviceStore` jette en silence un Cahier invalide au
 * rechargement. Le brouillon le dit donc (Valider désactivé, raison nommée) et
 * la couture d'écriture de la liste de session refuse ce qui passerait quand même.
 */
import { describe, expect, it } from 'vitest'
import { Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'

import { remplacerAttributsDoc } from '@/atelier/figureAttrs'
import { borneManquanteLabel } from '@/cahier/content'
import { lettresSansBorne, verifierListeStockable, type ConditionRegleEntree, type ListeConditionsCahier } from '@/cahier/conditions/listeCahier'

const cellule = { resource: 'population', coordinates: {} }
type Test = ConditionRegleEntree['condition']
const posee: Test = { kind: 'valeur', cellule, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 100 } }
const libre: Test = { kind: 'valeur', cellule, niveauMesure: 'commune', condition: { kind: 'au-moins', valeur: 0 }, libre: true }
const attribut: Test = { kind: 'attribut', attribut: 'classe-densite', niveauMesure: 'commune', valeurs: ['7'] }

const liste: ListeConditionsCahier = {
  entrees: { A: { condition: posee }, B: { condition: libre }, C: { condition: attribut }, D: { condition: libre } },
  allouees: 4,
}

describe('les Conditions sans borne d\u2019une liste', () => {
  it('nomme les Valeurs libres, dans l\u2019ordre des lettres, qu\u2019une expression les cite ou non', () => {
    expect(lettresSansBorne(liste)).toEqual(['B', 'D'])
    expect(lettresSansBorne({ entrees: { A: { condition: posee } }, allouees: 1 })).toEqual([])
  })

  it('la raison nomme la lettre, au singulier ou au pluriel', () => {
    expect(borneManquanteLabel(['C'])).toBe('Posez une borne pour C, ou retirez-la.')
    expect(borneManquanteLabel(['C', 'D'])).toBe('Posez une borne pour C et D, ou retirez-les.')
    expect(borneManquanteLabel(['B', 'C', 'D'])).toBe('Posez une borne pour B, C et D, ou retirez-les.')
  })
})

describe('la couture d\u2019écriture de la liste de session', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'paragraph+', attrs: { conditions: { default: null }, regle: { default: null } } },
      paragraph: { content: 'text*' },
      text: {},
    },
  })
  const tr = () => EditorState.create({ schema, doc: schema.node('doc', null, [schema.node('paragraph')]) }).tr

  it('refuse une liste portant une Condition sans borne, en nommant la lettre', () => {
    expect(() => remplacerAttributsDoc(tr(), { conditions: liste })).toThrow(/B et D|B, D/)
    expect(() => verifierListeStockable(liste)).toThrow(/sans borne/)
  })

  it('laisse passer une liste complète, et une écriture de Règle seule', () => {
    const complete: ListeConditionsCahier = { entrees: { A: { condition: posee }, C: { condition: attribut } }, allouees: 3 }
    expect(() => remplacerAttributsDoc(tr(), { conditions: complete, regle: 'A' })).not.toThrow()
    expect(() => remplacerAttributsDoc(tr(), { regle: 'A' })).not.toThrow()
  })
})
