/**
 * La copie des Figures parle aux lecteurs (#1306, #1308, #1327).
 *
 * Aucun vocabulaire interne ne doit atteindre l'écran : les lecteurs ne lisent
 * pas CONTEXT.md. La copie des Figures vit dans l'unique module
 * `@/cahier/content` ; ce test parcourt toutes ses chaînes exportées, puis les
 * textes et attributs lecteur littéraux des composants de la Figure.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { parse as parseSfc } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

import * as contenu from '@/cahier/content'
import * as prereglages from '@/cahier/figure/prereglages'

/** Les termes internes que le propriétaire a explicitement retirés (#1306). */
const VOCABULAIRE_INTERNE = /grammaire|pr[ée]r[ée]glage|marque|cellule|encodage/iu

const COMPOSANTS = [
  'cahier/figure/CahierFigure.vue',
  'cahier/figure/marks/CahierScatterCloud.vue',
  'cahier/figure/DataChooser.vue',
]

/** Les attributs dont la valeur est lue par une personne ou une technologie d'assistance. */
const ATTRIBUTS_LECTEUR = new Set(['aria-label', 'title', 'placeholder', 'alt'])

const NODE_ELEMENT = 1
const NODE_TEXT = 2
const NODE_ATTRIBUTE = 6

function chaines(valeur: unknown, vues = new Set<unknown>()): string[] {
  if (typeof valeur === 'string') return [valeur]
  if (typeof valeur === 'function') return []
  if (valeur === null || typeof valeur !== 'object') return []
  if (vues.has(valeur)) return []
  vues.add(valeur)
  if (Array.isArray(valeur)) return valeur.flatMap((entree) => chaines(entree, vues))
  return Object.values(valeur).flatMap((entree) => chaines(entree, vues))
}

/** Les textes et attributs lecteur littéraux d'un SFC, sans les expressions liées. */
function chainesDuGabarit(source: string, nom: string): string[] {
  const { descriptor } = parseSfc(source, { filename: nom })
  const chaines: string[] = []
  const visiter = (node: unknown): void => {
    if (!node || typeof node !== 'object') return
    const noeud = node as {
      type?: number
      content?: string
      name?: string
      value?: { content?: string }
      props?: readonly unknown[]
      children?: readonly unknown[]
    }
    if (noeud.type === NODE_TEXT && typeof noeud.content === 'string') chaines.push(noeud.content)
    if (noeud.type !== NODE_ELEMENT) return
    for (const prop of noeud.props ?? []) {
      const attribut = prop as { type?: number; name?: string; value?: { content?: string } }
      if (attribut.type === NODE_ATTRIBUTE && attribut.name && ATTRIBUTS_LECTEUR.has(attribut.name)) {
        if (attribut.value?.content) chaines.push(attribut.value.content)
      }
    }
    for (const enfant of noeud.children ?? []) visiter(enfant)
  }
  visiter(descriptor.template?.ast)
  return chaines
}

describe('copie des Figures — aucun vocabulaire interne', () => {
  it("n'expose aucun terme interne dans les chaînes du contenu unique", () => {
    const fautes = [...chaines(contenu), ...chaines(prereglages)]
      .filter((texte) => VOCABULAIRE_INTERNE.test(texte))

    expect(fautes).toEqual([])
  })

  it("n'expose aucun terme interne dans les textes et attributs des composants", () => {
    const fautes = COMPOSANTS.flatMap((chemin) => {
      const source = readFileSync(resolve(process.cwd(), 'src', chemin), 'utf8')
      return chainesDuGabarit(source, chemin).map((texte) => ({ chemin, texte }))
    }).filter(({ texte }) => VOCABULAIRE_INTERNE.test(texte))

    expect(fautes).toEqual([])
  })

  it("ne met aucun terme interne dans la description accessible du nuage", () => {
    expect(contenu.figurePlotLabel(2, 'Titre')).not.toMatch(VOCABULAIRE_INTERNE)
  })

  it('nomme les styles de figure en lecteur, sans lien vers la grammaire', () => {
    const noms = prereglages.FIGURE_PREREGLAGES.map((p) => p.label)
    expect(noms).toContain('Nuage de points')
    expect(noms).toContain('Barres')
    // « Nombre » et « Barres comparées » sont repartis en #1086 (décision propriétaire 2026-12-09).
    expect(noms).not.toContain('Nombre')
    expect(noms).not.toContain('Barres comparées')
    const nuage = prereglages.FIGURE_PREREGLAGES.find((p) => p.id === 'nuage')!
    expect(nuage.description).toBe('Comparer deux indicateurs : chaque territoire est un point.')
  })

  it('garde des libellés de commande lisibles, sans jargon', () => {
    expect(contenu.FIGURE_SECTION_DONNEES_LABEL).toBe('Données')
    expect(contenu.FIGURE_CHOISIR_LABEL).toBe('Choisir…')
    expect(contenu.FIGURE_VALIDER_LABEL).toBe('Valider')
    expect(contenu.FIGURE_AUCUNE_LABEL).toBe('Aucune')
    expect(contenu.FIGURE_ALIGNER_GAUCHE_LABEL).toBe('Aligner à gauche')
    expect(contenu.FIGURE_RETABLIR_LABEL).toBe('Rétablir')
  })
})
