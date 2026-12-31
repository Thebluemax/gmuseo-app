import { SightingState } from './graffiti.model';

/** The label a person reads for each state the API announces, in Spanish. */
const LABELS = new Map<string, string>([
  ['original', 'Original'],
  ['retouched', 'Retocado'],
  ['partially_covered', 'Parcialmente tapado'],
  ['covered', 'Tapado'],
  ['restored', 'Restaurado'],
]);

/**
 * The label of an observed state, or `null` when there is none to show: no
 * state declared, or a value this app does not know. An unknown state is left
 * out rather than shown raw or guessed.
 */
export function sightingStateLabel(state: SightingState | null | undefined): string | null {
  if (!state) return null;
  return LABELS.get(state) ?? null;
}
