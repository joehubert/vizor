import express from 'express';
import { getAllowedOrigins, restrictOrigins } from './access.js';
import scenarioRoutes from './routes/scenarios.js';
import defaultRoutes from './routes/defaults.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '127.0.0.1';

app.use(restrictOrigins(getAllowedOrigins()));
app.use(express.json({ limit: '1mb' }));

app.use('/api/scenarios', scenarioRoutes);
app.use('/api/defaults', defaultRoutes);

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, HOST, () => {
  console.log(`Vizor server running on http://${HOST}:${PORT}`);
});

export default app;
