import { Response } from 'express';

interface Envelope<T> {
  status: 'success' | 'error';
  http_code: number;
  message: string;
  data: T;
}

export function sendResponse<T>(res: Response, httpCode: number, message: string, data: T): void {
  const status: Envelope<T>['status'] = httpCode < 400 ? 'success' : 'error';
  const body: Envelope<T> = { status, http_code: httpCode, message, data };
  res.status(httpCode).json(body);
}
