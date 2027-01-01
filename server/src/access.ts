import cors from 'cors';
import type { RequestHandler } from 'express';

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

export function getAllowedOrigins(value = process.env.CLIENT_ORIGIN): string[] {
  const origins = (value ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
  return origins.length > 0 ? origins : DEFAULT_ORIGINS;
}

/**
 * Limits browser access to the allowed origins.
 *
 * CORS only stops other sites from reading responses. Browsers still send some
 * cross-site requests (such as a POST without a JSON body), so those are
 * rejected here before they reach a route. Requests without an Origin header,
 * such as same-origin GETs and curl, are let through.
 */
export function restrictOrigins(allowedOrigins: string[]): RequestHandler[] {
  return [
    (req, res, next) => {
      const { origin } = req.headers;
      if (origin && !allowedOrigins.includes(origin)) {
        res.status(403).json({ error: `Origin ${origin} is not allowed. See CLIENT_ORIGIN in the README.` });
        return;
      }
      next();
    },
    cors({ origin: allowedOrigins }),
  ];
}
