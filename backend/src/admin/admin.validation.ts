import { z } from 'zod';
import { Types } from 'mongoose';

export const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  username: z.string().trim().toLowerCase().min(3, 'Username must be at least 3 characters'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['ADMIN', 'MANAGER', 'USER']),
});

export const userIdParamSchema = z.object({
  id: z.string().refine((value) => Types.ObjectId.isValid(value), {
    message: 'Invalid user id',
  }),
});

export const setUserStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const setUserPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type SetUserStatusInput = z.infer<typeof setUserStatusSchema>;
export type SetUserPasswordInput = z.infer<typeof setUserPasswordSchema>;
