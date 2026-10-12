import { NextFunction, Request, Response } from 'express';
import { getSettings, updateSettings } from './settings.service';
import { updateSettingsSchema } from './settings.validation';

export const getSettingsHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await getSettings(req.user!.sub);
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
};

export const updateSettingsHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = updateSettingsSchema.parse(req.body);
    const settings = await updateSettings(req.user!.sub, input);
    res.json({ success: true, settings });
  } catch (err) {
    next(err);
  }
};
