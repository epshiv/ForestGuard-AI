import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { sendResponse } from '../utils/response';

interface JwtPayload {
  sub: string;
  user_type: 'analyst' | 'ranger' | 'admin';
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    sendResponse(res, 401, 'Missing or invalid Authorization header', null);
    return;
  }

  const token = header.slice('Bearer '.length);
  try {
    const payload = jwt.verify(token, env.jwtSecret) as JwtPayload;
    req.user = { id: payload.sub, userType: payload.user_type };
    next();
  } catch {
    sendResponse(res, 401, 'Invalid or expired token', null);
  }
}
