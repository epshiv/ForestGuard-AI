import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { sendResponse } from '../utils/response';
import { InvalidCredentialsError, login, registerDevice } from '../services/authService';

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      sendResponse(res, 400, 'email and password are required', null);
      return;
    }

    const result = await login(email, password);
    sendResponse(res, 200, 'Login successful', result);
  } catch (err) {
    if (err instanceof InvalidCredentialsError) {
      sendResponse(res, 401, err.message, null);
      return;
    }
    next(err);
  }
});

authRouter.post('/register-device', requireAuth, async (req, res, next) => {
  try {
    const { device_push_token: deviceToken } = req.body ?? {};
    if (!deviceToken) {
      sendResponse(res, 400, 'device_push_token is required', null);
      return;
    }

    await registerDevice(req.user!.id, deviceToken);
    sendResponse(res, 200, 'Device registered', null);
  } catch (err) {
    next(err);
  }
});
