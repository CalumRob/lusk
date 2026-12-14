import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

import LuskBrand from '../components/LuskBrand.vue'
import LuskErmine from '../components/LuskErmine.vue'
import LuskWordmark from '../components/LuskWordmark.vue'
import {
  MARQUE_LUSK_ERMINE,
  MARQUE_LUSK_LOCKUP,
  MARQUE_LUSK_MOT,
  REMPLISSAGES_MARQUE_LUSK,
  decalageHautMotEm,
  decalageMotVerticalEm,
  dimensionsMotEm,
  margeBasMotVerticalEm,
} from '../components/luskBrandMark'

/**
 * Contract test for issue #204 — the ermine must scale with the wordmark text.
 * The horizontal lockup, the vertical lock-up and the hero's brand column all
 * size the ermine in `em` (relative to the wordmark's font), never fixed px:
 * when the hero text shrinks via clamp()/rem on mobile, the brand column keeps
 * its proportions instead of leaving a disproportionately large fixed ermine.
 * Since #1024 the em value is owned by `MARQUE_LUSK_LOCKUP`, the same owner the
 * PDF painter consumes, and the committed SFC binds it at runtime. Since #1455
 * the composer is a thin shell over the `LuskErmine` / `LuskWordmark` leaves
 * and host tuning goes through public custom properties, never `:deep()`.
 */

const accueilSource = readFileSync(
  join(process.cwd(), 'src', 'views', 'AccueilView.vue'),
  'utf-8',
)

function regle(source: string, selecteur: string): string {
  const reg = new RegExp(`(?:^|\\n)${selecteur}\\s*\\{([\\s\\S]*?)\\}`)
  const match = source.match(reg)
  if (!match) throw new Error(`règle introuvable : ${selecteur}`)
  return match[1]
}

describe('#204 — l’ermine suit le texte (em, pas de px fixe)', () => {
  it('dimensionne l’ermine horizontale en em — depuis l’owner partagé, jamais une taille fixe', () => {
    expect(MARQUE_LUSK_LOCKUP.ermineEm).toBe(1.18)
    const style = mount(LuskBrand).get('.lusk-marque').attributes('style')!
    expect(style).toContain(`--lusk-marque-ermine-em-defaut: ${MARQUE_LUSK_LOCKUP.ermineEm}em`)
    expect(style).not.toMatch(/\d+px/)
    // The committed SFC consumes the injected property for the box.
    const css = readFileSync(join(process.cwd(), 'src', 'components', 'LuskBrand.vue'), 'utf-8')
    expect(css).toMatch(/width:\s*var\(--lusk-marque-ermine-em,\s*var\(--lusk-marque-ermine-em-defaut\)\)/)
    expect(css).toMatch(/height:\s*var\(--lusk-marque-ermine-em,\s*var\(--lusk-marque-ermine-em-defaut\)\)/)
  })

  it('dimensionne l’ermine verticale (34 px fixes → em) pour qu’elle réduise avec le texte', () => {
    expect(MARQUE_LUSK_LOCKUP.ermineVerticaleEm).toBe(1.55)
    const style = mount(LuskBrand, { props: { verticale: true } })
      .get('.lusk-marque').attributes('style')!
    expect(style).toContain(`--lusk-marque-ermine-em-defaut: ${MARQUE_LUSK_LOCKUP.ermineVerticaleEm}em`)
    expect(style).not.toMatch(/\d+px/)
  })

  it('dimensionne l’ermine du héros en em — les proportions de la colonne de marque tiennent à petite largeur', () => {
    const hero = regle(accueilSource, '\\.accueil-hero-marque \\.accueil-marque')
    expect(hero).toMatch(/--lusk-marque-ermine-em:\s*[\d.]+em/)
    expect(hero).toMatch(/--lusk-marque-ermine-marge-bas:\s*-[\d.]+em/)
    expect(hero).toMatch(/--lusk-marque-ecart:\s*0\b/)
    expect(hero).toMatch(/--lusk-marque-ligne-mot:\s*0\.9\b/)
    expect(hero).not.toMatch(/\d+px/)
    // Host tuning is public properties on the composer root, never :deep().
    expect(accueilSource).not.toContain(':deep(')
    // The hero's old -0.02em tracking override is gone; the outline owns -0.01em.
    expect(accueilSource).not.toMatch(/letter-spacing\s*:-?0\.0\d/)
  })
})

describe('#1024 — écart horizontal du logotype : un seul propriétaire, écran et PDF', () => {
  const tokens = readFileSync(join(process.cwd(), 'src', 'styles', 'tokens.css'), 'utf-8')

  it('consomme le token --space-2 de l’app, sans nouvelle politique de marque', () => {
    expect(MARQUE_LUSK_LOCKUP.ecartToken).toBe('--space-2')
    const declaration = new RegExp(`${MARQUE_LUSK_LOCKUP.ecartToken}:\\s*(\\d+(?:\\.\\d+)?)px`).exec(tokens)
    expect(declaration, 'déclaration du token dans tokens.css').toBeTruthy()
    expect(Number(declaration![1])).toBe(MARQUE_LUSK_LOCKUP.ecartPx)
  })

  it('injecte l’écart du propriétaire dans le composant, jamais une copie littérale', () => {
    const style = mount(LuskBrand).get('.lusk-marque').attributes('style') ?? ''
    expect(style).toContain(`--lusk-marque-ecart-defaut: var(${MARQUE_LUSK_LOCKUP.ecartToken})`)
    const css = readFileSync(join(process.cwd(), 'src', 'components', 'LuskBrand.vue'), 'utf-8')
    expect(css).toMatch(/gap:\s*var\(--lusk-marque-ecart,\s*var\(--lusk-marque-ecart-defaut\)\)/)
    // The component may not keep a second, unowned copy of the gap.
    expect(css).not.toMatch(/gap:\s*var\(--space-2\)/)
    expect(css).not.toMatch(/gap:\s*\d+px/)
  })
})

/**
 * Identity contract for the locked mark's fills (#1024). The mark is a brand
 * asset, so its *design* identity belongs to this owner contract, not to an
 * incidental PDF-ownership assertion. Both anchors are external to the module:
 * the accent is the canonical `--brand-500` anchor (§2/§7), and the locked body
 * ink is the stable `#1B1B19` owned by the mark artwork (`lusk-ermine.svg`,
 * #1455). DESIGN.md v2 no longer copies colour values (owner rewrite #1282), so
 * the SVG artwork is the only owner of the ink literal; consumers resolve fills
 * from the module (their no-copy scan lives in `cahier-pdf-composer.spec.ts`).
 */
describe('#1024 — identité verrouillée des remplissages de l’hermine', () => {
  const tokens = readFileSync(
    join(process.cwd(), 'src', 'styles', 'tokens.css'),
    'utf-8',
  ).toLowerCase()

  it('ancre l’accent sur --brand-500 et garde une encre de corps distincte', () => {
    const ancre = /--brand-500:\s*(#[0-9a-f]{6})/.exec(tokens)?.[1]
    expect(ancre).toBeTruthy()
    expect(REMPLISSAGES_MARQUE_LUSK.accent.toLowerCase()).toBe(ancre)
    expect(REMPLISSAGES_MARQUE_LUSK.ink.toLowerCase()).toBe('#1b1b19')
    expect(REMPLISSAGES_MARQUE_LUSK.ink.toLowerCase())
      .not.toBe(REMPLISSAGES_MARQUE_LUSK.accent.toLowerCase())
  })
})

describe('#1455 — compositeur mince : feuilles et placement mesuré', () => {
  it('compose les deux feuilles qui lisent seules l’owner (aucun tracé dans les composants)', () => {
    const wrapper = mount(LuskBrand)
    const ermine = wrapper.get('.lusk-marque__ermine')
    const mot = wrapper.get('.lusk-marque__mot')
    expect(ermine.attributes('viewBox')).toBe(MARQUE_LUSK_ERMINE.viewBox)
    expect(ermine.attributes('aria-hidden')).toBe('true')
    expect(ermine.attributes('focusable')).toBe('false')
    expect(mot.attributes('viewBox')).toBe(MARQUE_LUSK_MOT.viewBox)
    // The composer's hosts label the mark, so its wordmark leaf is decorative.
    expect(mot.attributes('aria-hidden')).toBe('true')
    expect(mot.attributes('role')).toBeUndefined()
    expect(mot.attributes('aria-label')).toBeUndefined()
    expect(mot.get('path').attributes('d')).toBe(MARQUE_LUSK_MOT.chemin)
    expect(mot.get('path').attributes('fill')).toBe('currentColor')
    // Optical weight calibration (#1455 round 3), applied on the rendered path.
    expect(mot.get('path').attributes('stroke')).toBe('currentColor')
    expect(mot.get('path').attributes('stroke-width')).toBe('5')
    expect(mot.get('path').attributes('stroke-linejoin')).toBe('round')
  })

  it('place le mot outliné à l’écart d’encre mesuré sous le haut de la boîte ermine', () => {
    expect(MARQUE_LUSK_LOCKUP.ecartEncreMotErmineEm).toBe(0.26705)
    expect(decalageHautMotEm()).toBeCloseTo(
      MARQUE_LUSK_LOCKUP.encreHautErmineBoiteEm - MARQUE_LUSK_LOCKUP.ecartEncreMotErmineEm,
      5,
    )
    expect(decalageHautMotEm()).toBeCloseTo(0.05515, 5)
    const style = mount(LuskBrand).get('.lusk-marque').attributes('style') ?? ''
    const decalage = Number(
      /--lusk-marque-mot-decalage-haut:\s*([-\d.]+)em/.exec(style)?.[1],
    )
    expect(decalage).toBeCloseTo(decalageHautMotEm(), 5)
    // The word box top (tight ink) sits decalage below the ermine box top; the
    // ermine ink top sits encreHautErmineBoiteEm below it: gap = 0.26705em.
    expect(MARQUE_LUSK_LOCKUP.encreHautErmineBoiteEm - decalage).toBeCloseTo(0.26705, 5)
  })

  it('préserve le placement vertical et la hauteur du héros (ancien modèle de ligne 0.9em)', () => {
    const { hauteurEm } = dimensionsMotEm()
    expect(hauteurEm).toBeCloseTo(0.729, 6)
    // At line-height 1 the tight ink sits 0.01027em below the old line-box top;
    // at the hero's 0.9 line-height the old ascender ink overflowed 0.03973em
    // ABOVE the box top, so the tight SVG top sits 0.03973em above it too.
    expect(decalageMotVerticalEm(1)).toBeCloseTo(0.0102727, 6)
    expect(decalageMotVerticalEm(0.9)).toBeCloseTo(-0.0397273, 6)
    expect(margeBasMotVerticalEm(0.9)).toBeCloseTo(0.2107273, 6)
    // The SVG flex outer box (margins + ink height) equals the old line box at
    // any line-height: the vertical stack footprint is unchanged.
    for (const ligne of [0.9, 1]) {
      expect(decalageMotVerticalEm(ligne) + hauteurEm + margeBasMotVerticalEm(ligne))
        .toBeCloseTo(ligne, 10)
    }
    // Hero tuning (public custom properties on the composer root).
    const ermineEm = 1.3
    const tuckEm = -0.467
    const ligneEm = 0.9
    const hauteurPileEm = ermineEm + tuckEm + ligneEm
    expect(hauteurPileEm).toBeCloseTo(1.733, 6)
    // Main measurements: brand block 273.55px at 1440 (padding-top 24px),
    // 149.73px at 375 (mobile padding-top 0); both within 0.01px.
    expect(hauteurPileEm * 144 + 24).toBeCloseTo(273.55, 1)
    expect(hauteurPileEm * 86.4).toBeCloseTo(149.73, 1)
    // Word ink top relative to the ermine box top (pre-#1455 value).
    expect(ermineEm + tuckEm + decalageMotVerticalEm(ligneEm)).toBeCloseTo(0.7932727, 6)
    // Header horizontal placement is untouched.
    expect(decalageHautMotEm()).toBeCloseTo(0.05515, 5)
    // The composer's CSS implements this linear line-box model from owner vars.
    const css = readFileSync(join(process.cwd(), 'src', 'components', 'LuskBrand.vue'), 'utf-8')
    expect(css).toMatch(/--lusk-marque-mot-calage-vertical-base/)
    expect(css).toMatch(/margin-top:\s*calc\([\s\S]*?--lusk-marque-ligne-mot,\s*1\)\s*\*\s*0\.5em/)
    expect(css).toMatch(/margin-bottom:\s*calc\([\s\S]*?--lusk-marque-ligne-mot,\s*1\)\s*\*\s*0\.5em/)
    const style = mount(LuskBrand, { props: { verticale: true } })
      .get('.lusk-marque').attributes('style') ?? ''
    expect(style).toContain(
      `--lusk-marque-mot-calage-vertical-base: ${Number(decalageMotVerticalEm(0).toFixed(6))}em`,
    )
    expect(style).toContain(
      `--lusk-marque-mot-marge-bas-base: ${Number(margeBasMotVerticalEm(0).toFixed(6))}em`,
    )
  })

  it('la feuille mot exposée seule porte son nom accessible, décorative seulement à la demande', () => {
    const accessible = mount(LuskWordmark)
    expect(accessible.attributes('role')).toBe('img')
    expect(accessible.attributes('aria-label')).toBe('lusk')
    expect(accessible.attributes('aria-hidden')).toBeUndefined()
    const decoratif = mount(LuskWordmark, { props: { decoratif: true } })
    expect(decoratif.attributes('aria-hidden')).toBe('true')
    expect(decoratif.attributes('role')).toBeUndefined()
    expect(decoratif.attributes('aria-label')).toBeUndefined()
  })

  it('la feuille ermine peut remplacer son accent sans toucher l’encre', () => {
    const wrapper = mount(LuskErmine, { props: { accent: 'var(--theme-ligne)' } })
    const chemins = wrapper.findAll('path')
    const accents = MARQUE_LUSK_ERMINE.chemins.filter((chemin) => chemin.role === 'accent')
    for (const [index, chemin] of MARQUE_LUSK_ERMINE.chemins.entries()) {
      expect(chemins[index]!.attributes('fill')).toBe(
        chemin.role === 'accent' ? 'var(--theme-ligne)' : REMPLISSAGES_MARQUE_LUSK.ink,
      )
    }
    expect(accents.length).toBeGreaterThan(0)
  })

  it('la feuille mot dérive sa boîte en em des unités de la police source', () => {
    const style = mount(LuskWordmark).get('svg').attributes('style')!
    const { largeurEm, hauteurEm } = dimensionsMotEm()
    expect(style).toContain(`width: ${largeurEm}em`)
    expect(style).toContain(`height: ${hauteurEm}em`)
    expect(style).not.toMatch(/\d+px/)
    expect(largeurEm).toBeCloseTo(1.887, 6)
    expect(hauteurEm).toBeCloseTo(0.729, 6)
  })
})
