import { NextFunction, Request, Response } from 'express';
import { createUrl, deleteUrl, listUrls, updateUrl, updateUrlPrefs } from './url.service';
import { createUrlSchema, urlIdParamSchema } from './url.validation';

export const createUrlHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createUrlSchema.parse(req.body);
    const savedUrl = await createUrl(req.user!.sub, input);
    res.status(201).json({ success: true, url: savedUrl });
  } catch (err) {
    next(err);
  }
};

export const listUrlsHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const urls = await listUrls(req.user!.sub);
    res.json({ success: true, urls });
  } catch (err) {
    next(err);
  }
};

export const updateUrlHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = urlIdParamSchema.parse(req.params);
    const input = createUrlSchema.parse(req.body);
    const savedUrl = await updateUrl(req.user!.sub, id, input);
    res.json({ success: true, url: savedUrl });
  } catch (err) {
    next(err);
  }
};

export const patchUrlPrefsHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = urlIdParamSchema.parse(req.params);
    const { stake, copyEnabled } = req.body as { stake?: number; copyEnabled?: boolean };
    const updated = await updateUrlPrefs(req.user!.sub, id, { stake, copyEnabled });
    res.json({ success: true, url: updated });
  } catch (err) {
    next(err);
  }
};

export const deleteUrlHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = urlIdParamSchema.parse(req.params);
    await deleteUrl(req.user!.sub, id);
    res.json({ success: true, message: 'URL deleted' });
  } catch (err) {
    next(err);
  }
};
