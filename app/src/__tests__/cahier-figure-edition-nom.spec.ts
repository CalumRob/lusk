/**
 * L'édition en place d'un libellé de Figure (#1598) : un seul mécanisme
 * partagé par les Barres et l'Anneau (machine d'état + boîte + styles).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'

import EditionNomEnPlace from '@/cahier/figure/marks/EditionNomEnPlace.vue'
import { useEditionNomEnPlace } from '@/cahier/figure/marks/useEditionNomEnPlace'

describe('useEditionNomEnPlace — la machine partagée d’édition en place (#1598)', () => {
  it('ouvre, valide (texte, blanc ou nom auto ⇒ null), annule sans émettre et réinitialise', () => {
    const commits: Array<[string, string | null]> = []
    const editionNom = useEditionNomEnPlace<'groupe'>({
      peutEditer: () => true,
      racine: ref(null),
      nomAutomatique: () => 'Nom auto',
      commettre: ({ id }, libelle) => commits.push([id, libelle]),
    })
    expect(editionNom.edition.value).toBeNull()
    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, 'Nom écrit')
    expect(editionNom.edition.value).toEqual({ kind: 'groupe', id: 'g1', texte: 'Nom écrit' })
    editionNom.valider()
    expect(commits.at(-1)).toEqual(['g1', 'Nom écrit'])
    expect(editionNom.edition.value).toBeNull()

    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, '  Mon nom  ')
    editionNom.valider()
    expect(commits.at(-1)).toEqual(['g1', 'Mon nom'])

    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, '   ')
    editionNom.valider()
    expect(commits.at(-1)).toEqual(['g1', null])

    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, ' Nom auto ')
    editionNom.valider()
    expect(commits.at(-1)).toEqual(['g1', null])

    const avantAnnulation = commits.length
    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, 'Abandonné')
    editionNom.annuler()
    expect(commits).toHaveLength(avantAnnulation)
    expect(editionNom.edition.value).toBeNull()

    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, 'Encore')
    editionNom.reinitialiser()
    expect(commits.at(-1)).toEqual(['g1', null])
    expect(editionNom.edition.value).toBeNull()
  })

  it('quand le nom automatique est absent, le texte saisi tient lieu de référence (comportement historique)', () => {
    const commits: Array<string | null> = []
    const editionNom = useEditionNomEnPlace<'barre'>({
      peutEditer: () => true,
      racine: ref(null),
      nomAutomatique: () => undefined,
      commettre: (_cible, libelle) => commits.push(libelle),
    })
    editionNom.ouvrir({ kind: 'barre', id: 'b1' }, 'Texte')
    editionNom.valider()
    expect(commits.at(-1)).toBeNull()
  })

  it('refuse l’ouverture quand l’édition n’est pas permise', () => {
    let permis = false
    const editionNom = useEditionNomEnPlace<'groupe'>({
      peutEditer: () => permis,
      racine: ref(null),
      nomAutomatique: () => 'Nom auto',
      commettre: () => undefined,
    })
    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, 'Nom')
    expect(editionNom.edition.value).toBeNull()
    permis = true
    editionNom.ouvrir({ kind: 'groupe', id: 'g1' }, 'Nom')
    expect(editionNom.edition.value).not.toBeNull()
  })
})

describe('EditionNomEnPlace — la boîte partagée (#1598)', () => {
  it('porte le champ (maxlength 120, aria), Entrée/flou/Échap délèguent et « Automatique » est conditionnel', async () => {
    const w = mount(EditionNomEnPlace, {
      props: {
        texte: 'Nom écrit',
        etiquetteAria: 'Modifier le nom : Nom auto',
        aAuto: true,
        libelleAuto: 'Automatique',
      },
    })
    const champ = w.find('[data-edition-nom]')
    expect(champ.attributes('type')).toBe('text')
    expect(champ.attributes('maxlength')).toBe('120')
    expect(champ.attributes('aria-label')).toBe('Modifier le nom : Nom auto')
    expect((champ.element as HTMLInputElement).value).toBe('Nom écrit')
    expect(w.find('[data-edition-auto]').text()).toBe('Automatique')

    await champ.setValue('Nouveau')
    expect(w.emitted('update:texte')!.at(-1)).toEqual(['Nouveau'])
    await champ.trigger('keydown', { key: 'Enter' })
    expect(w.emitted('valider')!.at(-1)).toEqual([true])
    await champ.trigger('blur')
    expect(w.emitted('valider')!.at(-1)).toEqual([false])
    await champ.trigger('keydown', { key: 'Escape' })
    expect(w.emitted('annuler')).toHaveLength(1)
    await w.find('[data-edition-auto]').trigger('click')
    expect(w.emitted('reinitialiser')).toHaveLength(1)

    const sansAuto = mount(EditionNomEnPlace, {
      props: { texte: 'Auto', etiquetteAria: 'Modifier le nom : Auto', aAuto: false },
    })
    expect(sansAuto.find('[data-edition-auto]').exists()).toBe(false)
  })

  it('les styles de la boîte vivent une seule fois, partagés, sans couleur littérale', () => {
    const dossier = join(process.cwd(), 'src/cahier/figure/marks')
    const css = readFileSync(join(dossier, 'editionNomEnPlace.css'), 'utf8')
    const sansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(sansCommentaires).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).toContain('var(--paper, var(--editorial-paper))')
    expect(css).not.toContain('#fff')

    const barres = readFileSync(join(dossier, 'CahierBarChart.vue'), 'utf8')
    const donut = readFileSync(join(dossier, 'CahierDonutChart.vue'), 'utf8')
    for (const source of [barres]) {
      expect(source).toContain('EditionNomEnPlace')
      expect(source).not.toContain('.cahier-edition-nom {')
      expect(source).not.toContain('.cahier-edition-nom__champ')
      expect(source).not.toContain('.cahier-edition-nom__auto')
    }
    // L'Anneau n'a plus de boîte d'édition en place : son nom de groupe est un texte du document (#1600).
    expect(donut).not.toContain('EditionNomEnPlace')
    expect(donut).not.toContain('editableLabels')
    expect(donut).not.toContain('editGroupLabel')
    expect(donut).not.toContain('data-donut-groupe-nom')
  })
})
