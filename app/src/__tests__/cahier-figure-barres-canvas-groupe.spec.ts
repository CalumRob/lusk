/**
 * La toile de Barres groupées montée (#1452) : glisser (centre = grouper,
 * bord = réordonner, hors = dégager), gestes du panneau (demi-teinte, libellé
 * du créneau, ajout dans le groupe, hors du groupe) — une écriture par dépôt.
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import BarresCanvas from '@/cahier/figure/barres/BarresCanvas.vue'
import type {
  FigureBarGroupModel, FigureBarModel, FigureBarsModel, FigureBarsSpec,
} from '@/cahier/figure/barres/types'
import type { Territoire } from '@/payload/types'
import { domRect } from './helpers/domRect'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const reference: Territoire[] = [
  { territoire: '22001', type: 'commune', nom: 'Commune A', departement: '22', epci: 'EPCI A' },
] as Territoire[]

function sousBarreModele(id: string, total: number, groupeId: string): FigureBarModel {
  return {
    id, key: id, name: id, territory: { id: '22001', type: 'commune', nom: 'Commune A' },
    total, missing: false, sourceIndex: 0, groupeId,
    segments: [{ key: `seg-${id}`, cellLabel: id, value: total, reason: null, unit: '%', fill: '#111111', fraction: 1 }],
  }
}

function groupeModele(id: string, barres: FigureBarModel[]): FigureBarGroupModel {
  return { id, name: barres[0]!.name, defaultName: barres[0]!.name, barres, sourceIndex: 0, missing: false }
}

function modele(groupes: FigureBarGroupModel[]): FigureBarsModel {
  return {
    orientation: 'colonnes', sort: 'manuel', sortSousBarres: 'manuel', percentScale: false, inclineLabels: false, barWidth: 'moyenne',
    repere: null, nameSource: 'cellule', sharedName: '', unit: '%',
    minimum: 0, maximum: 100, ticks: [0, 50, 100],
    bars: groupes.flatMap((g) => g.barres), groupes, legend: [], emptyText: null, toutesIndisponibles: false,
  }
}

function specBarres(spec: FigureBarsSpec) {
  return spec
}

const cellule = (resource: string) => ({ resource, coordinates: { x: resource } })

function specSimple(): FigureBarsSpec {
  return {
    bars: [
      { id: 'ga', barres: [{ id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] }] },
      { id: 'gb', barres: [{ id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] }] },
    ],
    orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
  }
}

function modeleSimple(): FigureBarsModel {
  return modele([
    groupeModele('ga', [sousBarreModele('a', 50, 'ga')]),
    groupeModele('gb', [sousBarreModele('b', 20, 'gb')]),
  ])
}

function monter(spec: FigureBarsSpec, modeleFigure: FigureBarsModel, extra: Record<string, unknown> = {}) {
  return mount(BarresCanvas, {
    props: {
      conditionsDuCahier: LISTE_CONDITIONS_VIDE,
      spec: specBarres(spec),
      modele: modeleFigure,
      reference,
      cahier: null,
      unite: '%',
      loading: false,
      cible: { kind: 'nouvelle' } as const,
      ...extra,
    },
  })
}

describe('BarresCanvas — classes partagées montées seules (#1581)', () => {
  it('la toile montée seule porte les classes partagées (le CSS voyage avec les primitives)', () => {
    const w = monter(specSimple(), modeleSimple())
    expect(w.find('.toile-canvas').exists()).toBe(true)
    expect(w.find('.toile-bouton').exists()).toBe(true)
    expect(w.find('.toile-aide').exists()).toBe(true)
    w.unmount()
  })
})

/** Glisse une sous-barre vers clientX (Colonnes, largeur 640, créneau ≈183 px depuis x=64, 2 créneaux + « + »). */
async function glisser(wrapper: ReturnType<typeof monter>, barreId: string, clientX: number) {
  const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
  svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
  await wrapper.find(`[data-barre-id="${barreId}"]`).trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
  await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX, clientY: 100 })
  await wrapper.find('.cahier-barres__svg').trigger('pointerup')
}

const idsParGroupe = (spec: FigureBarsSpec) => spec.bars.map((g) => g.barres.map((b) => b.id))

describe('toile de Barres groupées (#1452)', () => {
  it('glisser au centre d’un créneau groupe la barre glissée, en une seule écriture au dépôt', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    await glisser(wrapper, 'a', 339)
    const emissions = wrapper.emitted('update:spec')!
    expect(emissions).toHaveLength(1)
    const next = emissions[0]![0] as FigureBarsSpec
    expect(idsParGroupe(next)).toEqual([['b', 'a']])
  })

  it('glisser au bord après réordonne les créneaux', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    await glisser(wrapper, 'a', 412)
    const next = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(idsParGroupe(next)).toEqual([['b'], ['a']])
    expect(next.sort).toBe('manuel')
  })

  it('glisser bascule le seul niveau concerné et les contrôles reflètent le basculement (#1490)', async () => {
    const spec: FigureBarsSpec = { ...specSimple(), sort: 'descendant', sortSousBarres: 'ascendant' }
    // Bord d'un créneau : seul le tri des créneaux bascule en manuel.
    const bord = monter(spec, modeleSimple())
    await glisser(bord, 'a', 412)
    const apresBord = bord.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(apresBord.sort).toBe('manuel')
    expect(apresBord.sortSousBarres).toBe('ascendant')
    await bord.setProps({ spec: apresBord })
    expect(bord.find('[data-tri-creneaux="manuel"]').attributes('aria-pressed')).toBe('true')
    expect(bord.find('[data-tri-creneaux="descendant"]').attributes('aria-pressed')).toBe('false')
    expect(bord.find('[data-tri-sous-barres="ascendant"]').attributes('aria-pressed')).toBe('true')

    // Centre d'un créneau : seul le tri des sous-barres bascule en manuel.
    const centre = monter(spec, modeleSimple())
    await glisser(centre, 'a', 339)
    const apresCentre = centre.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(apresCentre.sort).toBe('descendant')
    expect(apresCentre.sortSousBarres).toBe('manuel')
    await centre.setProps({ spec: apresCentre })
    expect(centre.find('[data-tri-creneaux="descendant"]').attributes('aria-pressed')).toBe('true')
    expect(centre.find('[data-tri-sous-barres="manuel"]').attributes('aria-pressed')).toBe('true')
  })

  it('glisser une sous-barre hors de la figure la dégage en fin d’axe', async () => {
    const spec: FigureBarsSpec = {
      bars: [
        {
          id: 'g1',
          barres: [
            { id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
            { id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
          ],
        },
        { id: 'g2', barres: [{ id: 'c', segments: [{ cell: cellule('c'), territory: { kind: 'cahier' } }] }] },
      ],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const wrapper = monter(spec, modele([
      groupeModele('g1', [sousBarreModele('a', 50, 'g1'), sousBarreModele('b', 20, 'g1')]),
      groupeModele('g2', [sousBarreModele('c', 30, 'g2')]),
    ]))
    await glisser(wrapper, 'a', 522)
    const next = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(idsParGroupe(next)).toEqual([['b'], ['c'], ['a']])
  })

  it('sous tri interne, le glisser part de l’ordre dessiné à l’intérieur du créneau (#1490)', async () => {
    // Écriture : g1 [c, b, a]. Dessin ascendant par total : [b=20, a=50, c=70].
    // Glisser b (dessinée première) après a (dessinée seconde) donne [a, b, c].
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [
          { id: 'c', segments: [{ cell: cellule('c'), territory: { kind: 'cahier' } }] },
          { id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
          { id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
        ],
      }],
      orientation: 'colonnes', sort: 'descendant', sortSousBarres: 'ascendant',
      percentScale: false, nameSource: 'cellule',
    }
    const wrapper = monter(spec, modele([
      groupeModele('g1', [sousBarreModele('b', 20, 'g1'), sousBarreModele('a', 50, 'g1'), sousBarreModele('c', 70, 'g1')]),
    ]))
    await glisser(wrapper, 'b', 215)
    const next = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(next.sort).toBe('descendant')
    expect(next.sortSousBarres).toBe('manuel')
    expect(idsParGroupe(next)).toEqual([['a', 'b', 'c']])
  })

  it('une sous-barre génératrice développée montre un résumé honnête par générateur et en tête, jamais « non disponible » (#1488)', async () => {
    const generateur = {
      kind: 'generator' as const,
      source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' },
      level: 'commune' as const,
    }
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [{
          id: 'b1',
          segments: [
            { cell: cellule('a'), territory: generateur, placement: 'dans-groupe' },
            { cell: cellule('b'), territory: generateur, placement: 'dans-groupe' },
          ],
        }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const segmentModele = (cellLabel: string, value: number | null, unit = '%'): FigureBarModel['segments'][number] => ({
      key: `seg-${cellLabel}`, cellLabel, value, reason: value === null ? 'Absence.' : null, unit, fill: '#111111', fraction: 1,
    })
    const membre = (
      id: string, territoire: string, valeurs: [number | null, number | null], missing = false,
    ): FigureBarModel => ({
      id, key: id, name: territoire, defaultName: territoire,
      territory: { id, type: 'commune', nom: territoire },
      total: valeurs.every((v) => v === null) ? null : valeurs.reduce<number>((somme, v) => somme + (v ?? 0), 0),
      missing, sourceIndex: 0, groupeId: 'g1', generatedBy: 'b1',
      segments: [segmentModele('a', valeurs[0]), segmentModele('b', valeurs[1])],
    })
    const modeleGen = {
      ...modele([groupeModele('g1', [
        membre('b1::22001', 'Commune A', [50, 60]),
        membre('b1::22002', 'Commune B', [null, null], true),
      ])]),
      sharedName: 'Indicateur',
    }
    const wrapper = monter(spec, modeleGen)
    await wrapper.find('[data-barre-id="b1::22001"]').trigger('click')
    const panneau = wrapper.find('[data-panneau]')
    expect(panneau.find('.barres-canvas__panneau-titre').text()).toBe('Indicateur')
    expect((panneau.find('[data-libelle-barre]').element as HTMLInputElement).value).toBe('Indicateur')
    expect(panneau.find('[data-libelle-barre]').attributes('placeholder')).toBe('Indicateur')
    expect(panneau.find('[data-total]').text()).toBe('2 communes · 1 sans valeur')
    expect(panneau.find('[data-total]').text()).not.toContain('non disponible')
    const valeurs = panneau.findAll('[data-valeur]').map((n) => n.text())
    expect(valeurs).toEqual(['2 communes · 1 sans valeur', '2 communes · 1 sans valeur'])
    expect(valeurs.every((valeur) => !valeur.includes('non disponible'))).toBe(true)
    // Le nom écrit sur la sous-barre parente reste le titre du panneau, sans suffixe de membre.
    const avecNom = monter(
      { ...spec, labels: { b1: 'Mon nom' } },
      {
        ...modele([groupeModele('g1', [
          { ...membre('b1::22001', 'Commune A', [50, 60]), name: 'Mon nom' },
          { ...membre('b1::22002', 'Commune B', [null, null], true), name: 'Mon nom' },
        ])]),
        sharedName: 'Indicateur',
      },
    )
    await avecNom.find('[data-barre-id="b1::22001"]').trigger('click')
    expect(avecNom.find('[data-panneau] .barres-canvas__panneau-titre').text()).toBe('Mon nom')
    expect((avecNom.find('[data-libelle-barre]').element as HTMLInputElement).value).toBe('Mon nom')
    expect(avecNom.find('[data-libelle-barre]').attributes('placeholder')).toBe('Indicateur')
  })

  it('générateur : masquer puis réafficher son nom depuis le panneau, état lu sur la spec écrite (#1564)', async () => {
    const generateur = {
      kind: 'generator' as const,
      source: { kind: 'fixed' as const, type: 'epci' as const, id: '200000001' },
      level: 'commune' as const,
    }
    const spec: FigureBarsSpec = {
      bars: [{ id: 'g1', barres: [{ id: 'b1', segments: [{ cell: cellule('a'), territory: generateur, placement: 'dans-groupe' }] }] }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const membre = { ...sousBarreModele('b1::22001', 50, 'g1'), name: 'Commune A', defaultName: 'Commune A', generatedBy: 'b1' }
    const wrapper = monter(spec, { ...modele([groupeModele('g1', [membre])]), sharedName: 'Indicateur' })
    await wrapper.find('[data-barre-id="b1::22001"]').trigger('click')
    const bouton = () => wrapper.find('[data-afficher-nom-barre]')
    const cochee = () => (bouton().element as HTMLInputElement).checked
    expect(cochee()).toBe(true)
    await bouton().trigger('change')
    const masque = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(masque.bars[0]!.barres[0]!.showName).toBe(false)
    await wrapper.setProps({ spec: masque })
    expect(cochee()).toBe(false)
    await bouton().trigger('change')
    const visible = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(visible.bars[0]!.barres[0]!.showName).toBe(true)
    await wrapper.setProps({ spec: visible })
    expect(cochee()).toBe(true)
  })

  it('le panneau règle l’affichage du nom de la barre et du libellé du créneau (#1564)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    await wrapper.find('[data-barre-id="a"]').trigger('click')
    expect((wrapper.find('[data-afficher-nom-barre]').element as HTMLInputElement).checked).toBe(true)
    await wrapper.find('[data-afficher-nom-barre]').trigger('change')
    const apresBarre = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(apresBarre.bars[0]!.barres[0]!.showName).toBe(false)
    expect(apresBarre.bars[1]!.barres[0]!.showName).toBeUndefined()
    // Un créneau multiple expose aussi sa propre surcharge.
    const spec: FigureBarsSpec = {
      ...specSimple(),
      bars: [{ id: 'ga', barres: [
        { id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
        { id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
      ] }],
    }
    const groupe = monter(spec, modele([groupeModele('ga', [sousBarreModele('a', 50, 'ga'), sousBarreModele('b', 20, 'ga')])]))
    await groupe.find('[data-barre-id="a"]').trigger('click')
    // Dans un créneau multiple, le dessin trace le libellé du créneau : pas de bascule par barre.
    expect(groupe.find('[data-afficher-nom-barre]').exists()).toBe(false)
    expect((groupe.find('[data-afficher-nom-groupe]').element as HTMLInputElement).checked).toBe(true)
    await groupe.find('[data-afficher-nom-groupe]').trigger('change')
    const apresGroupe = groupe.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    expect(apresGroupe.bars[0]!.showName).toBe(false)
    // La surcharge du créneau prime sur celle de ses barres.
    const avecPrecedence: FigureBarsSpec = {
      ...spec,
      bars: [{ id: 'ga', showName: false, barres: [
        { id: 'a', showName: true, segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
        { id: 'b', showName: true, segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
      ] }],
    }
    const precedent = monter(avecPrecedence, modele([groupeModele('ga', [sousBarreModele('a', 50, 'ga'), sousBarreModele('b', 20, 'ga')])]))
    await precedent.find('[data-barre-id="a"]').trigger('click')
    expect((precedent.find('[data-afficher-nom-groupe]').element as HTMLInputElement).checked).toBe(false)
    await precedent.find('[data-afficher-nom-groupe]').trigger('change')
    expect((precedent.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec).bars[0]!.showName).toBe(true)
  })

  it('le panneau de Barres et celui de Courbe ont le même squelette : nom sous l’en-tête, actions dans leur rangée (#1488)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    await wrapper.find('[data-barre-id="a"]').trigger('click')
    const enfants = wrapper.find('[data-panneau]').element.children
    expect(Array.from(enfants).slice(0, 2).map((el) => el.tagName.toLowerCase()))
      .toEqual(['header', 'label'])
    expect(enfants[1]!.classList.contains('barres-canvas__nom')).toBe(true)
    expect(wrapper.find('.barres-canvas__panneau-entete [data-demi-teinte]').exists()).toBe(false)
    expect(wrapper.find('.barres-canvas__actions').exists()).toBe(true)
    const dernier = enfants[enfants.length - 1]!
    expect(dernier.classList.contains('barres-canvas__actions')).toBe(true)
  })

  it('un clic sur un membre généré sélectionne la sous-barre parente et annonce le territoire développé (#1487)', async () => {
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [{
          id: 'b1',
          segments: [{
            cell: cellule('a'),
            territory: { kind: 'generator', source: { kind: 'fixed', type: 'region', id: '53' }, level: 'commune' },
            placement: 'dans-groupe',
          }],
        }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const membre = { ...sousBarreModele('b1::22001', 50, 'g1'), generatedBy: 'b1' }
    const membreB = { ...sousBarreModele('b1::22002', 60, 'g1'), generatedBy: 'b1' }
    const autre = { ...sousBarreModele('b9::29001', 70, 'g1'), generatedBy: 'b9' }
    const wrapper = monter(spec, modele([groupeModele('g1', [membre, membreB, autre])]))
    await wrapper.find('[data-barre-id="b1::22001"]').trigger('click')
    expect(wrapper.find('[data-panneau]').exists()).toBe(true)
    expect(wrapper.find('[data-panneau] [data-territoire-declencheur]').text()).toBe('Développé — 53 · communes')
    // Le parent sélectionné teinte TOUS ses membres, pas les membres d'un autre générateur (#1488).
    expect(wrapper.findAll('.cahier-barres__barre--choisie').map((g) => g.attributes('data-barre-id')))
      .toEqual(['b1::22001', 'b1::22002'])
    expect(wrapper.find('[data-barre-id="b9::29001"]').classes()).not.toContain('cahier-barres__barre--choisie')
  })

  it('le dessin de la toile est une zone objet non éditable (#1452 revue)', () => {
    const wrapper = monter(specSimple(), modeleSimple())
    expect(wrapper.find('[data-dessin]').attributes('contenteditable')).toBe('false')
    expect(wrapper.find('.cahier-barres').attributes('data-interactive')).toBe('')
  })

  it('survoler une sous-barre dans la toile n’ouvre aucune infobulle (#1452 revue)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    await wrapper.find('[data-barre="0"]').trigger('pointerenter', { pointerType: 'mouse' })
    expect(wrapper.find('.cahier-figure-tooltip').exists()).toBe(false)
  })

  it('après un glisser-déposer, le clic terminal ne désélectionne pas la barre déposée', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    await glisser(wrapper, 'a', 339)
    expect(wrapper.emitted('update:spec')).toHaveLength(1)
    // Le clic synthétique après le dépôt ne bascule pas la barre déposée hors sélection.
    await wrapper.find('[data-barre-id="a"]').trigger('click')
    expect(wrapper.find('[data-panneau]').exists()).toBe(true)
    expect(wrapper.find('[data-panneau]').attributes('aria-label')).toBe('Barre 1')
  })

  it('la capture du pointeur ne s’arme qu’au seuil de glisser : un appui simple reste un clic sur le segment (#1663 revue round 8)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    const groupe = wrapper.find('[data-barre-id="a"]').element as unknown as Element & { setPointerCapture?: (id: number) => void }
    const capture = vi.fn()
    groupe.setPointerCapture = capture
    // Appui simple, sans déplacement : aucune capture — le clic qui suit vise
    // encore le rectangle du segment (sinon le navigateur reciblerait le clic
    // sur le <g> et la sélection de segment ne se ferait jamais au pointeur réel).
    await wrapper.find('[data-barre-id="a"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 7, clientX: 200, clientY: 100 })
    expect(capture).not.toHaveBeenCalled()
    // Au-delà du seuil de 4 px, le glisser s’arme et la capture suit le geste.
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { pointerId: 7, clientX: 320, clientY: 100 })
    expect(capture).toHaveBeenCalledWith(7)
    await wrapper.find('.cahier-barres__svg').trigger('pointerup', { clientX: 320, clientY: 100 })
  })

  it('appui puis sortie du dessin avant le seuil : le geste est abandonné, aucun glisser fantôme au retour (#1663 revue round 9)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    const groupe = wrapper.find('[data-barre-id="a"]').element as unknown as Element & { setPointerCapture?: (id: number) => void }
    const capture = vi.fn()
    groupe.setPointerCapture = capture
    // Appui, sortie du SVG avant tout déplacement, puis retour avec un
    // déplacement franc : sans chemin de réinitialisation, l'appui abandonné
    // armerait un glisser fantôme au simple survol.
    await wrapper.find('[data-barre-id="a"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 9, clientX: 200, clientY: 100 })
    await wrapper.find('.cahier-barres__svg').trigger('pointerleave', { pointerId: 9, clientX: 200, clientY: 100 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { pointerId: 9, clientX: 420, clientY: 100 })
    expect(capture).not.toHaveBeenCalled()
    await wrapper.find('.cahier-barres__svg').trigger('pointerup', { pointerId: 9, clientX: 420, clientY: 100 })
    expect(wrapper.emitted('update:spec')).toBeUndefined()
  })

  it('figure réduite : seul le dessin est disposé à la taille réelle puis réduit (#1663 revue round 11)', () => {
    const w = monter(specSimple(), modeleSimple(), {
      largeurFigurePx: 1010, echelleFigure: 0.5, largeurFigureReduitePx: 505, hauteurFigureReduitePx: 170,
    })
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('width: 1010px')
    expect(w.find('[data-figure-contenu]').attributes('style')).toContain('transform: scale(0.5)')
    expect(w.find('.canvas-figure').attributes('style')).toContain('width: 505px')
    expect(w.find('.canvas-figure').attributes('style')).toContain('height: 170px')
  })

  it('un petit déplacement au clic ne réordonne rien dans la spec (#1452 revue)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 340 })
    await wrapper.find('[data-barre-id="a"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1, clientX: 200, clientY: 100 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 203, clientY: 101 })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup', { clientX: 203, clientY: 101 })
    expect(wrapper.emitted('update:spec')).toBeUndefined()
  })

  it('en Lignes, glisser au centre d’un créneau groupe aussi (axe vertical) (#1452 revue)', async () => {
    const spec = { ...specSimple(), orientation: 'lignes' as const }
    const wrapper = monter(spec, { ...modeleSimple(), orientation: 'lignes' })
    const svg = wrapper.find('.cahier-barres__svg').element as unknown as HTMLElement
    // Vue 640×170 : créneau ≈ 39 px dès y=16 (2 créneaux + « + ») ; centre du 2ᵉ ≈ y=75.
    svg.getBoundingClientRect = () => domRect({ width: 640, height: 170 })
    await wrapper.find('[data-barre-id="a"]').trigger('pointerdown', { pointerType: 'mouse', pointerId: 1 })
    await wrapper.find('.cahier-barres__svg').trigger('pointermove', { clientX: 300, clientY: 75 })
    await wrapper.find('.cahier-barres__svg').trigger('pointerup')
    const emissions = wrapper.emitted('update:spec')!
    expect(emissions).toHaveLength(1)
    expect(idsParGroupe(emissions[0]![0] as FigureBarsSpec)).toEqual([['b', 'a']])
  })

  it('dans un groupe de trois, glisser la dernière à gauche la met première — et la première à droite, dernière (#1452 revue)', async () => {
    const specTrois: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [
          { id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
          { id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
          { id: 'c', segments: [{ cell: cellule('c'), territory: { kind: 'cahier' } }] },
        ],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const modeleTrois = () => modele([
      groupeModele('g1', [sousBarreModele('a', 50, 'g1'), sousBarreModele('b', 20, 'g1'), sousBarreModele('c', 30, 'g1')]),
    ])
    // Un seul créneau + « + » : créneau = 275 px dès x=64. Extrême gauche de a : x≈78.
    const gauche = monter(specTrois, modeleTrois())
    await glisser(gauche, 'c', 78)
    expect(idsParGroupe(gauche.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec)).toEqual([['c', 'a', 'b']])

    // Extrême droite de c : x≈325.
    const droite = monter(specTrois, modeleTrois())
    await glisser(droite, 'a', 325)
    expect(idsParGroupe(droite.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec)).toEqual([['b', 'c', 'a']])
  })

  it('le panneau n’offre plus le toggle Demi-teinte (l’alpha vit dans Territoire(s), #1489)', async () => {
    const wrapper = monter(specSimple(), modeleSimple())
    // Un clic sélectionne la sous-barre b (sélection simple).
    await wrapper.find('[data-barre-id="b"]').trigger('click')
    expect(wrapper.find('[data-demi-teinte]').exists()).toBe(false)
    expect(wrapper.find('[data-alpha-plage]').exists()).toBe(false)
  })

  it('le panneau demande le renommage du créneau par l’id du groupe (source partagée de l’hôte)', async () => {
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [
          { id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
          { id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
        ],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const wrapper = monter(spec, modele([
      groupeModele('g1', [sousBarreModele('a', 50, 'g1'), sousBarreModele('b', 20, 'g1')]),
    ]))
    await wrapper.find('[data-barre-id="a"]').trigger('click')
    const champ = wrapper.find('[data-libelle-groupe]')
    expect(champ.exists()).toBe(true)
    ;(champ.element as HTMLInputElement).value = '  Mon créneau  '
    await champ.trigger('change')
    expect(wrapper.emitted('renameCategory')!.at(-1)).toEqual(['g1', '  Mon créneau  '])

    const auLarge = monter(spec, modele([
      { ...groupeModele('g1', [sousBarreModele('a', 50, 'g1'), sousBarreModele('b', 20, 'g1')]), name: 'Mon créneau', customLabel: true },
    ]), { labelOverrides: { g1: 'Mon créneau' } })
    await auLarge.find('[data-barre-id="a"]').trigger('click')
    const champ2 = auLarge.find('[data-libelle-groupe]')
    expect((champ2.element as HTMLInputElement).value).toBe('Mon créneau')
    ;(champ2.element as HTMLInputElement).value = '   '
    await champ2.trigger('change')
    expect(auLarge.emitted('renameCategory')!.at(-1)).toEqual(['g1', '   '])
  })

  it('le panneau nomme directement la sous-barre choisie et un blanc rend le nom automatique (#1490)', async () => {
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [{ id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const modeleFigure = modele([groupeModele('g1', [sousBarreModele('a', 50, 'g1')])])
    modeleFigure.bars[0]!.name = 'Nom auto'
    modeleFigure.bars[0]!.defaultName = 'Nom auto'
    const wrapper = monter(spec, modeleFigure)
    await wrapper.find('[data-barre-id="a"]').trigger('click')
    // Parité Courbe : le champ de nom est directement sous l'en-tête du panneau.
    const champ = wrapper.find('.barres-canvas__panneau-entete + .barres-canvas__nom [data-libelle-barre]')
    expect(champ.exists()).toBe(true)
    expect(champ.attributes('aria-label')).toBe('Nom de la barre')
    expect(wrapper.find('.barres-canvas__nom').text()).toContain('Nom de la barre')
    expect(wrapper.find('[data-panneau]').text()).not.toContain('sous-barre')
    expect(champ.attributes('placeholder')).toBe('Nom auto')
    expect((champ.element as HTMLInputElement).value).toBe('Nom auto')
    ;(champ.element as HTMLInputElement).value = '  Mon nom  '
    await champ.trigger('change')
    expect(wrapper.emitted('renameCategory')!.at(-1)).toEqual(['a', '  Mon nom  '])
    // Vider le champ rend le nom automatique : la valeur brute est confiée à l'hôte.
    ;(champ.element as HTMLInputElement).value = '   '
    await champ.trigger('change')
    expect(wrapper.emitted('renameCategory')!.at(-1)).toEqual(['a', '   '])
  })

  it('un singleton portant un libellé de créneau expose le champ du panneau pour le rendre à l’auto (#1452 revue)', async () => {
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1', libelle: 'Ancien libellé',
        barres: [{ id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] }],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const wrapper = monter(spec, modele([
      { ...groupeModele('g1', [sousBarreModele('a', 50, 'g1')]), name: 'Ancien libellé', customLabel: true },
    ]))
    await wrapper.find('[data-barre-id="a"]').trigger('click')
    const champ = wrapper.find('[data-libelle-groupe]')
    expect(champ.exists()).toBe(true)
    ;(champ.element as HTMLInputElement).value = '   '
    await champ.trigger('change')
    expect(wrapper.emitted('renameCategory')!.at(-1)).toEqual(['g1', '   '])
  })

  it('« Ajouter dans le groupe » et « Hors du groupe » passent par le panneau (téléphone)', async () => {
    const spec: FigureBarsSpec = {
      bars: [{
        id: 'g1',
        barres: [
          { id: 'a', segments: [{ cell: cellule('a'), territory: { kind: 'cahier' } }] },
          { id: 'b', segments: [{ cell: cellule('b'), territory: { kind: 'cahier' } }] },
        ],
      }],
      orientation: 'colonnes', sort: 'manuel', percentScale: false, nameSource: 'cellule',
    }
    const wrapper = monter(spec, modele([
      groupeModele('g1', [sousBarreModele('a', 50, 'g1'), sousBarreModele('b', 20, 'g1')]),
    ]))
    await wrapper.find('[data-barre-id="b"]').trigger('click')
    await wrapper.find('[data-ajouter-dans-groupe]').trigger('click')
    expect(wrapper.emitted('ajouterDansGroupe')!.at(-1)).toEqual(['g1'])

    await wrapper.find('[data-degager-groupe]').trigger('click')
    const next = wrapper.emitted('update:spec')!.at(-1)![0] as FigureBarsSpec
    // La barre b sélectionnée se dégage derrière son groupe.
    expect(idsParGroupe(next)).toEqual([['a'], ['b']])
  })
})
