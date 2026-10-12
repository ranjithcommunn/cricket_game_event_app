import { NextFunction, Request, Response } from 'express';
import { getIO } from '../socket/ioInstance';
import { broadcastSignal } from './signal.service';
import { Signal } from './signal.model';

const triggerSignal = (signal: Signal) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const io = getIO();
      await broadcastSignal(io, req.user!.sub, signal);
      res.json({ success: true, signal, timestamp: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  };
};

export const signalUpHandler = triggerSignal('up');
export const signalDownHandler = triggerSignal('down');
