import { computed, inject, provide, ref, unref } from 'vue'
import type { InjectionKey, MaybeRef, Ref } from 'vue'
import { comparaisonTerritorialeEligible } from '@/fiche/comparisonContext'
import type { AedarRampMode, ContentSection } from '@/fiche/content/themeContent'
import type { AedarCarMapLegend } from '@/fiche/content/aedarCarMapLegend'
import type { CahierPresentationContent } from './cahierNativeRenderContext'
import { useCahierNativeRender } from './cahierNativeRenderContext'
import type { AedarEquipmentHorizon } from '@/fiche/content/aedarEquipmentBuckets'
import { AEDAR_DEFAULT_VISIBLE_RAMP_MODES } from '@/fiche/content/aedarTimeRampFacts'
import type { CahierComparisonState } from './cahierSectionRenderers'

/** One presentation owner per Cahier mount, not an acquisition or group owner.
 * Equipment identity stays with the explorer (its only consumer). All section
 * compositions share these refs; replacing evidence never creates new controls.
 */
export interface AedarSectionContext {
  selectedModes: Ref<AedarRampMode[]>
  comparisonVisible: Ref<boolean>
  comparisonEligible: Readonly<Ref<boolean>>
  selectedHorizon: Ref<AedarEquipmentHorizon | null>
  chapterActive: Readonly<Ref<boolean>>
  comparison: Readonly<Ref<CahierComparisonState>>
}
const AEDAR_SECTION_CONTEXT: InjectionKey<AedarSectionContext> = Symbol('Cahier AEDAR sections')

/**
 * Settled car-map legends, owned by one Cahier mount (#1286/S6).
 *
 * One Page at a time unmounts page 1's section when another Page is opened; a
 * per-mount cache keeps `…-car-inline.json` settled across that remount (like
 * the loss legends), while a direct component mount without this owner simply
 * does not cache. Kept per mount, never module-global, so nothing leaks between
 * shells or tests.
 */
const CAHIER_CAR_MAP_LEGENDS: InjectionKey<Map<string, AedarCarMapLegend>> = Symbol('Cahier car map legends')

/** The per-mount settled car legends, or null outside a Cahier shell. */
export function useCarMapLegendCache(): Map<string, AedarCarMapLegend> | null {
  return inject(CAHIER_CAR_MAP_LEGENDS, null)
}

export function provideAedarSectionContext(
  content: MaybeRef<CahierPresentationContent>,
  chapterActive: Readonly<Ref<boolean>>,
  comparison: Readonly<Ref<CahierComparisonState>>,
): AedarSectionContext {
  const native = useCahierNativeRender()
  const sections = unref(content).units.flatMap((unit) => unit.sections as readonly ContentSection[])
  const initial = sections.map(({ evidence }) => evidence).find((evidence) =>
    evidence?.kind === 'aedar-equipment-profile' || evidence?.kind === 'aedar-equipment-explorer')
  const context: AedarSectionContext = {
    selectedModes: ref([...(native?.modes ?? AEDAR_DEFAULT_VISIBLE_RAMP_MODES)]),
    comparisonVisible: ref(native?.comparisonVisible ?? true),
    comparisonEligible: computed(() => native?.comparisonEligible ?? comparaisonTerritorialeEligible(unref(content).territory)),
    selectedHorizon: ref(native?.horizonMinutes ?? initial?.initialHorizonMinutes ?? null),
    chapterActive,
    comparison,
  }
  provide(AEDAR_SECTION_CONTEXT, context)
  provide(CAHIER_CAR_MAP_LEGENDS, new Map<string, AedarCarMapLegend>())
  return context
}

export function useAedarSectionContext(): AedarSectionContext {
  const context = inject(AEDAR_SECTION_CONTEXT)
  if (!context) throw new Error('AEDAR sections require their Cahier presentation owner')
  return context
}
