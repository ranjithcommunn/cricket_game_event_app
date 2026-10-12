import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { getProfileHandler, setActiveSiteHandler, syncActiveSitesHandler } from './user.controller';

export const userRouter = Router();

userRouter.get('/profile', requireAuth, getProfileHandler);
userRouter.patch('/users/me/active-site', requireAuth, setActiveSiteHandler);
userRouter.put('/users/me/active-sites', requireAuth, syncActiveSitesHandler);
