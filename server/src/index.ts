import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env';
import { apiRouter } from './routes';
import { errorHandler } from './middleware/errorHandler';
import { sendResponse } from './utils/response';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  sendResponse(res, 200, 'OK', { service: 'server' });
});

app.use('/', apiRouter);

app.use(errorHandler);

const httpServer = createServer(app);
// Socket.io is wired up now so alert push (Phase 1+) just needs `io.emit(...)` added
// to the Alert Engine — no transport plumbing left to do at that point.
new SocketIOServer(httpServer, { cors: { origin: '*' } });

httpServer.listen(env.port, () => {
  console.log(`ForestGuard API listening on :${env.port}`);
});
