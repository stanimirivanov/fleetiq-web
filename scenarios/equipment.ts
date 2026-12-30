import { synthetic, type Target } from '../apps/studio/synthetic.ts';

export { handover, motorTemplate } from '../apps/studio/synthetic.ts';

const names = {
  'LOC-417': 'Six motors',
  'LOC-418': 'Four motors',
  'LOC-419': 'Missing sensor',
  'LOC-420': 'Replacement',
  Overlap: 'Overlap',
} satisfies Record<string, Target>;
export type Example = keyof typeof names;
export function example(id: Example) {
  return synthetic(names[id], id);
}
