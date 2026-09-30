import { z } from 'zod';
import { Types } from 'mongoose';
import { TYPE_KEYS } from '../config/types';

export const createUrlSchema = z.object({
  type: z.enum(TYPE_KEYS),
  url: z
    .string()
    .url('Must be a valid URL')
    .refine((value) => value.startsWith('https://'), {
      message: 'Only https:// URLs are allowed',
    }),
});

export const urlIdParamSchema = z.object({
  id: z.string().refine((value) => Types.ObjectId.isValid(value), {
    message: 'Invalid url id',
  }),
});

export type CreateUrlInput = z.infer<typeof createUrlSchema>;
