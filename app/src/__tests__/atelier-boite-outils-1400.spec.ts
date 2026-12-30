/**
 * Boîte à outils du Cahier (#1400) : la police courante (ou rien), la taille
 * en panneau plutôt qu'en pas à pas, et l'interligne en attribut de paragraphe.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import fs from 'node:fs'
import path from 'node:path'

import EditorToolbar from '@/atelier/EditorToolbar.vue'
import { policeDeclareeDepuisValeur, valeurPoliceNormalisee } from '@/cahier/fonts'
import DocumentRenderer from '@/atelier/DocumentRenderer.vue'
import { documentInvalidPath, INTERLIGNES } from '@/cahier/document'
import { convertLegacyCahier } from '@/cahier/conversion'

vi.mock('@/cahier/figure/grammar', () => ({
  composeFigure: () => null,
  recolourFigure: () => null,
  cellulesLiees: () => [],
}))

import DocumentEditor from '@/atelier/DocumentEditor.vue'

import { LISTE_CONDITIONS_VIDE } from '@/cahier/conditions/listeCahier'
const editorStub = { state: { selection: {} }, isActive: () => false, getAttributes: () => ({}) } as any

const hotes: HTMLElement[] = []
const montages: Array<{ unmount: () => void }> = []
function monterToolbar(extra: Record<string, unknown> = {}) {
  ;(window as any).matchMedia = (window as any).matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const hote = document.createElement('div')
  document.body.appendChild(hote)
  hotes.push(hote)
  const wrapper = mount(EditorToolbar, {
    attachTo: hote,
    props: {
      editor: editorStub, inTable: false, canUndo: false, canRedo: false,
      isBold: false, isItalic: false, isUnderline: false, isBullet: false, isOrdered: false,
      ...extra,
    },
  })
  montages.push(wrapper)
  return wrapper
}

/** Les panneaux sont téléportés au body (#1391 retour) : on les lit dans le document. */
function panneauFindAll(sel: string) {
  return [...document.querySelectorAll(sel)].map((el) => new DOMWrapper(el as HTMLElement))
}
function panneauFind(sel: string) {
  const el = document.querySelector(sel)
  if (!el) throw new Error(`panneau introuvable : ${sel}`)
  return new DOMWrapper(el as HTMLElement)
}
afterEach(() => {
  // Démontage propre (les panneaux téléportés appartiennent à ces instances).
  montages.splice(0).forEach((w) => w.unmount())
  hotes.splice(0).forEach((h) => h.remove())
})

async function settle() {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((r) => setTimeout(r, 0))
}

/** Laisse passer le `reactiveState` débouncé (double rAF) de Tiptap/Vue avant de lire l'état de la boîte. */
async function settleFrames() {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r(undefined)))
  for (let i = 0; i < 4; i++) await frame()
  await settle()
}

const FIRA = 'var(--font-fira-code)'
const HEADLINE = 'var(--font-mozilla-headline)'

const docTexte = () => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Alpha', marks: [{ type: 'textStyle', attrs: { fontFamily: FIRA, fontSize: '20px' } }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Beta', marks: [{ type: 'textStyle', attrs: { fontFamily: HEADLINE, fontSize: '12px' } }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Gamma' }] },
  ],
})

async function monterEditeur(docInitial: unknown) {
  const doc = ref<any>(docInitial)
  const Harness = defineComponent({
    components: { DocumentEditor },
    setup() { return { doc } },
    template: '<DocumentEditor ref="ed" :model-value="doc" :editable="true" @update:modelValue="doc = $event" />',
  })
  const wrapper = mount(Harness, { global: { stubs: { teleport: true } } })
  await settle()
  const vm = wrapper.findComponent(DocumentEditor).vm as any
  return { wrapper, vm, ed: vm.editor as any, doc }
}

describe('Boîte à outils — police courante (#1400)', () => {
  it('sans police au curseur, la boîte est vide et ne dit jamais « Police »', () => {
    const w = monterToolbar({ fontFamily: null })
    const select = w.find('select.ed-font__select')
    expect(select.exists()).toBe(true)
    expect((select.element as HTMLSelectElement).value).toBe('')
    const affiche = (select.element as HTMLSelectElement).selectedOptions[0]
    expect(affiche?.textContent ?? '').toBe('')
    expect(w.find('.ed-font').text()).not.toContain('Police')
    expect(select.attributes('aria-label')).toBe('Police')
    expect(select.attributes('title')).toBe('Police')
  })

  it('avec une police au curseur, la boîte montre cette police', () => {
    const w = monterToolbar({ fontFamily: FIRA })
    const select = w.find('select.ed-font__select')
    expect((select.element as HTMLSelectElement).value).toBe(FIRA)
    expect((select.element as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Fira Code')
  })

  it('dans l’éditeur : une police sur la sélection, rien quand les polices se mélangent ou qu’aucune ne s’applique', async () => {
    const { wrapper, vm, ed } = await monterEditeur(docTexte())
    // Alpha seul (positions 1–6) : Fira Code.
    ed.commands.setTextSelection({ from: 1, to: 6 })
    await settleFrames()
    expect(vm.toolbarState.fontFamily).toBe(FIRA)
    // Tout le document : Fira + Headline + aucune → vide.
    ed.commands.setTextSelection({ from: 1, to: 19 })
    await settleFrames()
    expect(vm.toolbarState.fontFamily).toBeNull()
    // Curseur dans « Gamma », sans police : vide.
    ed.commands.setTextSelection({ from: 15, to: 15 })
    await settleFrames()
    expect(vm.toolbarState.fontFamily).toBeNull()
    wrapper.unmount()
  })

  it('le curseur fermé suit la police du mot touché, y compris à sa première lettre (#1400 r2)', async () => {
    const docMots = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [
        { type: 'text', text: 'Alpha', marks: [{ type: 'textStyle', attrs: { fontFamily: FIRA, fontSize: '20px' } }] },
        { type: 'text', text: ' bravo ' },
        { type: 'text', text: 'cidre', marks: [{ type: 'textStyle', attrs: { fontFamily: HEADLINE } }] },
        { type: 'text', text: ' delta' },
      ] }],
    }
    const { wrapper, vm, ed } = await monterEditeur(docMots)
    // `settle()` sans frames rAF : seul le tick synchrone de transaction (#1400 r3)
    // peut rendre la valeur à jour ici — le débounce double-rAF de Tiptap non.
    const curseur = async (pos: number) => {
      ed.commands.setTextSelection({ from: pos, to: pos })
      await settle()
      return vm.toolbarState.fontFamily as string | null
    }
    expect(await curseur(3)).toBe(FIRA) // dans « Alpha »
    expect(vm.toolbarState.fontSize).toBe('20px')
    expect(await curseur(8)).toBeNull() // dans « bravo » (sans police)
    expect(await curseur(14)).toBe(HEADLINE) // dans « cidre »
    expect(await curseur(13)).toBe(HEADLINE) // juste avant le « c » de « cidre » : le clic sur sa première lettre
    expect(await curseur(1)).toBe(FIRA) // début de « Alpha »
    expect(await curseur(6)).toBe(FIRA) // fin de « Alpha », avant l'espace
    expect(await curseur(19)).toBeNull() // début de « delta »
    wrapper.unmount()
  })

  it('une police écrite « Fira Code, monospace » se rattache à l’option déclarée (#1400 r2)', async () => {
    expect(valeurPoliceNormalisee('var(--font-fira-code)')).toBe(FIRA)
    expect(valeurPoliceNormalisee('"Fira Code", monospace')).toBe(FIRA)
    expect(valeurPoliceNormalisee('Fira Code')).toBe(FIRA)
    expect(valeurPoliceNormalisee('var(--font-mozilla-headline)')).toBe(HEADLINE)
    expect(valeurPoliceNormalisee('Comic Sans MS')).toBe('Comic Sans MS')
    expect(valeurPoliceNormalisee(null)).toBeNull()
    // Les piles réellement rendues par les tokens (variables) se rattachent aussi.
    expect(valeurPoliceNormalisee('"Mozilla Text Variable", sans-serif')).toBe('var(--font-mozilla-text)')
    expect(valeurPoliceNormalisee('"Mozilla Headline Variable", sans-serif')).toBe(HEADLINE)
    expect(valeurPoliceNormalisee('"Fira Code Variable", ui-monospace, monospace')).toBe(FIRA)
    expect(valeurPoliceNormalisee('var(--font-fira-code), monospace')).toBe(FIRA)
    // Pas de préfixe inverse : « Mozilla » seul ne désigne aucune police déclarée (#1400 r8).
    expect(policeDeclareeDepuisValeur('Mozilla')).toBeNull()
    expect(valeurPoliceNormalisee('Mozilla')).toBe('Mozilla')

    const docBrute = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [
        { type: 'text', text: 'Alpha brut', marks: [{ type: 'textStyle', attrs: { fontFamily: '"Fira Code", monospace' } }] },
      ] }],
    }
    const { wrapper, vm, ed } = await monterEditeur(docBrute)
    ed.commands.setTextSelection({ from: 3, to: 3 })
    await settleFrames()
    expect(vm.toolbarState.fontFamily).toBe(FIRA)
    wrapper.unmount()
  })

  it('sans marque, la boîte montre la police réellement rendue au curseur (#1400 r4)', async () => {
    const TEXT = 'var(--font-mozilla-text)'
    const docRendu = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Alpha ordinaire bravo.' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Titre rendu' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'cidre marque', marks: [{ type: 'textStyle', attrs: { fontFamily: FIRA } }] }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'delta meme pile.' }] },
      ],
    }
    const { wrapper, vm, ed } = await monterEditeur(docRendu)
    // Seam DOM explicite : happy-dom ne cascade pas les styles sur l'arbre PM
    // détaché (et PM remplace ses nœuds) — on double `getComputedStyle`, que le
    // code lit en premier, par paragraphe (texte de l'élément).
    const piles: Record<string, string> = {
      Alpha: '"Mozilla Text Variable", sans-serif',
      Titre: '"Mozilla Headline Variable", sans-serif',
      cidre: '"Mozilla Text Variable", sans-serif', // sous la marque Fira : la marque gagne
      delta: '"Fira Code Variable", ui-monospace, monospace',
    }
    const vraiComputed = window.getComputedStyle.bind(window)
    const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
      const texte = el.textContent ?? ''
      const cle = Object.keys(piles).find((k) => texte.startsWith(k))
      return cle ? ({ fontFamily: piles[cle] } as CSSStyleDeclaration) : vraiComputed(el)
    })
    const curseur = async (pos: number) => {
      ed.commands.setTextSelection({ from: pos, to: pos })
      await settle()
      return vm.toolbarState.fontFamily as string | null
    }
    try {
    expect(await curseur(3)).toBe(TEXT) // paragraphe ordinaire → police rendue du corps
    expect(await curseur(30)).toBe(HEADLINE) // titre dont la pile rendue est Headline
    expect(await curseur(48)).toBe(FIRA) // dans le mot marqué, malgré la pile Text du paragraphe
    // Étendue mixte : paragraphe Text + paragraphe marqué Fira → vide.
    ed.commands.setTextSelection({ from: 1, to: 60 })
    await settle()
    expect(vm.toolbarState.fontFamily).toBeNull()
    // Étendue de deux paragraphes qui résolvent vers la même police (marque Fira +
    // pile rendue Fira) → Fira Code.
    ed.commands.setTextSelection({ from: 44, to: 70 })
    await settle()
    expect(vm.toolbarState.fontFamily).toBe(FIRA)
    } finally {
      spy.mockRestore()
      wrapper.unmount()
    }
  })

  it('sélection entière : les attributs mélangés rendent null, les uniformes résolvent (#1400 r8)', async () => {
    const rouge = '#b3261e'
    const docMixte = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Alpha ', marks: [
          { type: 'textStyle', attrs: { fontFamily: FIRA, fontSize: '20px', color: rouge } },
          { type: 'highlight', attrs: { color: '#fff59d' } },
        ] }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Beta ', marks: [
          { type: 'textStyle', attrs: { fontFamily: HEADLINE, fontSize: '20px', color: rouge } },
        ] }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Gamma', marks: [
          { type: 'textStyle', attrs: { fontSize: '20px', color: rouge } },
        ] }] },
      ],
    }
    const { wrapper, vm, ed } = await monterEditeur(docMixte)
    // Curseur dans « Alpha » : couleur et surlignage uniformes au caret.
    ed.commands.setTextSelection({ from: 3, to: 3 })
    await settle()
    expect(vm.toolbarState.textColor).toBe(rouge)
    expect(vm.toolbarState.highlightColor).toBe('#fff59d')
    // Sélection entière : police mélangée (Fira/Headline/sans) → null ;
    // surlignage présent puis absent → null ; taille et couleur uniformes → résolues.
    ed.commands.selectAll()
    await settle()
    expect(vm.toolbarState.fontFamily).toBeNull()
    expect(vm.toolbarState.highlightColor).toBeNull()
    expect(vm.toolbarState.fontSize).toBe('20px')
    expect(vm.toolbarState.textColor).toBe(rouge)
    expect(vm.toolbarState.lineHeight).toBeNull()
    expect(vm.toolbarState.lineHeightMixed).toBe(false)
    wrapper.unmount()
  })
})

describe('Boîte à outils — taille du texte en panneau (#1400)', () => {
  it('aucun champ numérique ni pas à pas ne subsiste ; le bouton A/A ouvre le panneau', async () => {
    const w = monterToolbar({ fontSize: '20px' })
    expect(w.find('.ed-size__input').exists()).toBe(false)
    expect(w.find('[aria-label="Réduire la taille"]').exists()).toBe(false)
    expect(w.find('[aria-label="Augmenter la taille"]').exists()).toBe(false)
    const bouton = w.find('[aria-label="Taille du texte"]')
    expect(bouton.exists()).toBe(true)
    expect(bouton.attributes('title')).toBe('Taille du texte')
    expect(bouton.classes()).toContain('ed-btn')
    expect(bouton.find('svg').exists()).toBe(true)
    await bouton.trigger('click')
    const options = panneauFindAll('[data-taille-option]')
    expect(options.map((o) => o.attributes('data-taille-option'))).toEqual(['10', '12', '14', '16', '18', '20', '24', '28', '36', '48'])
    expect(options.find((o) => o.attributes('data-taille-option') === '20')!.attributes('aria-pressed')).toBe('true')
    expect(options.find((o) => o.attributes('data-taille-option') === '24')!.attributes('aria-pressed')).toBe('false')
    await options.find((o) => o.attributes('data-taille-option') === '24')!.trigger('click')
    expect(w.emitted('setFontSize')![0]).toEqual([24])
    expect(panneauFindAll('[data-taille-option]')).toHaveLength(0)
  })

  it('le panneau se referme à Échap et au clic extérieur', async () => {
    const w = monterToolbar({ fontSize: null })
    const bouton = w.find('[aria-label="Taille du texte"]')
    await bouton.trigger('click')
    expect(panneauFindAll('[data-taille-option]').length).toBeGreaterThan(0)
    await w.find('.ed-toolbar').trigger('keydown', { key: 'Escape' })
    expect(panneauFindAll('[data-taille-option]')).toHaveLength(0)
    await bouton.trigger('click')
    expect(panneauFindAll('[data-taille-option]').length).toBeGreaterThan(0)
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()
    expect(panneauFindAll('[data-taille-option]')).toHaveLength(0)
  })

  it('le bouton taille est juste à côté de la boîte de police', () => {
    const w = monterToolbar()
    const boutons = w.findAll('button').map((b) => b.attributes('aria-label') ?? '')
    const taille = boutons.indexOf('Taille du texte')
    const main = w.find('.ed-toolbar__main')
    expect(taille).toBeGreaterThan(-1)
    // La boîte Police suit immédiatement le bouton dans le flux de la boîte à outils.
    const enfants = main.element.children
    let idxTaille = -1; let idxPolice = -1
    Array.from(enfants).forEach((el, i) => {
      if ((el as HTMLElement).querySelector?.('[aria-label="Taille du texte"]')) idxTaille = i
      if ((el as HTMLElement).classList?.contains('ed-font')) idxPolice = i
    })
    expect(idxPolice).toBe(idxTaille + 1)
  })

  it('le panneau taille suit son bouton dans le flux principal, avant la section Figure (#1400 r5)', async () => {
    const w = monterToolbar({ isFigure: true })
    await w.find('[aria-label="Taille du texte"]').trigger('click')
    const panel = panneauFind('[data-taille-option="10"]').element.closest('.ed-panel') as HTMLElement
    // Surimpression ancrée téléportée (#1391 retour) : l'enveloppe vit au body,
    // au-dessus de la page, jamais dans le flux de la boîte.
    const enveloppe = panel.closest('.panneau-ancre') as HTMLElement
    expect(enveloppe).not.toBeNull()
    expect(enveloppe.parentElement).toBe(document.body)
    expect(w.find('.ed-toolbar__context--figure').element.contains(panel)).toBe(false)
    // Grille fixe : 5 colonnes, donc deux rangées pour les 10 tailles.
    const grille = panel.querySelector('.ed-size-grid')
    expect(grille).not.toBeNull()
    expect(grille!.querySelectorAll('[data-taille-option]')).toHaveLength(10)
    const src = [
      fs.readFileSync(path.resolve(__dirname, '../atelier/EditorToolbar.vue'), 'utf8'),
      fs.readFileSync(path.resolve(__dirname, '../atelier/edControls.css'), 'utf8'),
    ].join('\n')
    expect(src).toMatch(/\.ed-size-grid\s*\{[^}]*grid-template-columns:\s*repeat\(5/)
    // La grille épouse la largeur du panneau, jamais plus large que la boîte (#1400 r7).
    expect(src).toMatch(/\.ed-size-grid\s*\{[^}]*(?<![-\w])width:\s*100%/)
    // Boutons en 11 px pour tenir en deux rangées à toute largeur de boîte (#1400 r6).
    expect(src).toMatch(/\.ed-size-grid \.ed-btn\s*\{[^}]*font-size:\s*11px/)
    expect(src).toMatch(/\.ed-size-grid \.ed-btn\s*\{[^}]*min-width:\s*0/)
  })
})

describe('Boîte à outils — interligne (#1400)', () => {
  it('le bouton est juste après « Justifier », dans le groupe d’alignement', () => {
    const w = monterToolbar()
    const boutons = w.findAll('.ed-toolbar__main button').map((b) => b.attributes('aria-label') ?? '')
    const justifier = boutons.indexOf('Justifier')
    const interligne = boutons.indexOf('Interligne')
    expect(interligne).toBe(justifier + 1)
    const bouton = w.find('[aria-label="Interligne"]')
    expect(bouton.attributes('title')).toBe('Interligne')
    expect(bouton.classes()).toContain('ed-btn')
    expect(bouton.find('svg').exists()).toBe(true)
  })

  it('le panneau interligne suit son groupe dans le flux principal, avant la section Figure (#1400 r5)', async () => {
    const w = monterToolbar({ isFigure: true })
    await w.find('[aria-label="Interligne"]').trigger('click')
    const panel = panneauFind('[data-interligne-option="1.5"]').element.closest('.ed-panel') as HTMLElement
    // Surimpression ancrée téléportée (#1391 retour) : enveloppe au body.
    const enveloppe = panel.closest('.panneau-ancre') as HTMLElement
    expect(enveloppe).not.toBeNull()
    expect(enveloppe.parentElement).toBe(document.body)
    expect(w.find('.ed-toolbar__context--figure').element.contains(panel)).toBe(false)
  })

  it('le panneau énumère l’échelle, marque la valeur courante et émet le choix', async () => {
    const w = monterToolbar({ lineHeight: '1.5' })
    await w.find('[aria-label="Interligne"]').trigger('click')
    const options = panneauFindAll('[data-interligne-option]')
    expect(options.map((o) => o.attributes('data-interligne-option'))).toEqual(['', '1', '1.15', '1.3', '1.5', '2'])
    expect(options[0].text()).toBe('Aucune')
    expect(options.find((o) => o.attributes('data-interligne-option') === '1.5')!.attributes('aria-pressed')).toBe('true')
    expect(options[0].attributes('aria-pressed')).toBe('false')
    await options.find((o) => o.attributes('data-interligne-option') === '2')!.trigger('click')
    expect(w.emitted('setLineHeight')![0]).toEqual(['2'])
    expect(panneauFindAll('[data-interligne-option]')).toHaveLength(0)
  })

  it('« Aucune » émet null ; en sélection mélangée, aucune option n’est pressée', async () => {
    const w = monterToolbar({ lineHeight: null })
    await w.find('[aria-label="Interligne"]').trigger('click')
    const aucune = panneauFind('[data-interligne-option=""]')
    expect(aucune.attributes('aria-pressed')).toBe('true')
    await aucune.trigger('click')
    expect(w.emitted('setLineHeight')![0]).toEqual([null])

    const mixte = monterToolbar({ lineHeight: null, lineHeightMixed: true })
    await mixte.find('[aria-label="Interligne"]').trigger('click')
    for (const o of panneauFindAll('[data-interligne-option]')) {
      expect(o.attributes('aria-pressed')).toBe('false')
    }
  })

  it('l’échelle est fermée dans le schéma du document', () => {
    expect(INTERLIGNES).toEqual(['1', '1.15', '1.3', '1.5', '2'])
    const avec = (lh: unknown) => ({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { lineHeight: lh }, content: [{ type: 'text', text: 'Bonjour' }] }],
    })
    expect(documentInvalidPath(avec('1.5'))).toBeNull()
    expect(documentInvalidPath(avec(undefined))).toBeNull()
    expect(documentInvalidPath(avec('9'))).toContain('attrs.lineHeight')
    expect(documentInvalidPath(avec(1.5))).toContain('attrs.lineHeight')
    expect(documentInvalidPath({ type: 'doc', content: [{ type: 'heading', attrs: { level: 2, lineHeight: '1.5' }, content: [{ type: 'text', text: 'Titre' }] }] })).toContain('attrs')
  })

  it('conversion v1/v2 : les paragraphes convertis restent sans interligne et valides', () => {
    const legacy = { schemaVersion: 2, id: 'c1', title: 'T', pages: [{ id: 'p1', title: 'P', rangees: [{ id: 'r1', alignement: 'haut', colonnes: [{ poids: 1, blocs: [{ kind: 'text', id: 'b1', markdown: 'Bonjour' }] }] }] }] }
    const r = convertLegacyCahier(legacy as any) as any
    expect(documentInvalidPath(r.pages[0].document)).toBeNull()
    expect(JSON.stringify(r.pages[0].document)).not.toContain('lineHeight')
  })

  it('dans l’éditeur : l’interligne s’applique aux paragraphes de la sélection, se lit et se retire', async () => {
    const settleLh = settle
    const { wrapper, vm, ed, doc } = await monterEditeur(docTexte())
    const paras = () => (doc.value.content as any[]).map((p) => p.attrs?.lineHeight ?? null)

    // Curseur dans Alpha : aucune valeur posée → « Aucune », non mélangé.
    ed.commands.setTextSelection({ from: 3, to: 3 })
    await settleLh()
    expect(vm.toolbarState.lineHeight).toBeNull()
    expect(vm.toolbarState.lineHeightMixed).toBe(false)

    vm.toolbarActions.setLineHeight('1.5')
    await settleLh()
    expect(paras()).toEqual(['1.5', null, null])
    expect(vm.toolbarState.lineHeight).toBe('1.5')
    expect(documentInvalidPath(doc.value)).toBeNull()
    // Modifier rend la même valeur sur le <p>.
    const pRendus = wrapper.findAll('.ProseMirror p')
    expect((pRendus[0]!.element as HTMLElement).style.lineHeight).toBe('1.5')

    // Sélection à cheval sur Alpha (1.5) et Beta (rien) : mélangé.
    ed.commands.setTextSelection({ from: 1, to: 10 })
    await settleLh()
    expect(vm.toolbarState.lineHeightMixed).toBe(true)
    expect(vm.toolbarState.lineHeight).toBeNull()

    // Le choix s’applique aux deux paragraphes touchés.
    vm.toolbarActions.setLineHeight('2')
    await settleLh()
    expect(paras()).toEqual(['2', '2', null])

    // « Aucune » retire l’attribut des paragraphes de la sélection.
    vm.toolbarActions.setLineHeight(null)
    await settleLh()
    expect(paras()).toEqual([null, null, null])
    expect(vm.toolbarState.lineHeight).toBeNull()
    expect(vm.toolbarState.lineHeightMixed).toBe(false)
    expect(documentInvalidPath(doc.value)).toBeNull()
    wrapper.unmount()
  })

  it('Aperçu rend le même interligne, et rien quand il n’est pas posé', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { lineHeight: '1.5', textAlign: 'center' }, content: [{ type: 'text', text: 'Un' }, { type: 'hardBreak' }, { type: 'text', text: 'Deux' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Trois' }] },
      ],
    } as any
    const w = mount(DocumentRenderer, { props: { conditionsDuCahier: LISTE_CONDITIONS_VIDE, document: doc, reference: [], cohorts: [], discovery: [] } })
    const ps = w.findAll('p')
    expect((ps[0]!.element as HTMLElement).style.lineHeight).toBe('1.5')
    expect((ps[0]!.element as HTMLElement).style.textAlign).toBe('center')
    expect((ps[1]!.element as HTMLElement).style.lineHeight).toBe('')
  })
})
