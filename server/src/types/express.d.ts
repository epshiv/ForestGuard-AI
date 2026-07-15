import 'express';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        userType: 'analyst' | 'ranger' | 'admin';
      };
    }
  }
}

export {};
