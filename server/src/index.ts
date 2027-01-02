import express from 'express';
import { getAllowedOrigins, restrictAccess } from './access.js';
import scenarioRoutes from './routes/scenarios.js';
import sharedYearRoutes from './routes/sharedYears.js';
import defaultRoutes from './routes/defaults.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '127.0.0.1';

app.use(restrictAccess(getAllowedOrigins()));
app.use(express.json({ limit: '1mb' }));

app.use('/api/scenarios', scenarioRoutes);
app.use('/api/shared-years', sharedYearRoutes);
app.use('/api/defaults', defaultRoutes);

// Global error handler
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // The JSON body parser reports malformed (400) and oversized (413) requests
  if (err.status && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: `Request could not be read: ${err.message}` });
    return;
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, HOST, () => {
  console.log(`Vizor server running on http://${HOST}:${PORT}`);
});

export default app;
