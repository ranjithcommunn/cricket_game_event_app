import { z } from 'zod';
import { TYPE_KEYS } from '../config/types';

export const updateSettingsSchema = z.object({
  defaultStake: z.number().min(0),
  direction: z.enum(['up', 'down']),
  game: z.literal('ball'),
  // .trim() before .min(1): a value of " " is not a usable selector key,
  // and a trailing space silently misses the profile registry.
  selectorKeys: z.record(z.enum(TYPE_KEYS), z.string().trim().min(1)).default({}),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
