import { NextFunction, Request, Response } from 'express';
import { sendResponse } from '../utils/response';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  console.error(err);
  const message = err instanceof Error && err.message ? err.message : 'Internal server error';
  sendResponse(res, 500, message, null);
}
