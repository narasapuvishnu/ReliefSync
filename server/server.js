import http from 'http';
import app from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { initSocketIO } from './sockets/index.js';

async function startServer() {
  try {
    await connectDB();
    console.log('Connected to MongoDB');

    const httpServer = http.createServer(app);
    initSocketIO(httpServer);

    httpServer.listen(env.port, () => {
      console.log(`ReliefSync server running on port ${env.port} (${env.nodeEnv})`);
    });
  } catch (err) {
    console.error('Failed to start ReliefSync server:', err);
    process.exit(1);
  }
}

startServer();
