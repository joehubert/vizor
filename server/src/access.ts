import { isIP } from 'net';
import cors from 'cors';
import type { RequestHandler } from 'express';

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

export function getAllowedOrigins(value = process.env.CLIENT_ORIGIN): string[] {
  const origins = (value ?? '').split(',').map((origin) => origin.trim()).filter(Boolean);
  return origins.length > 0 ? origins : DEFAULT_ORIGINS;
}

/**
 * Blocks DNS rebinding, where a malicious site points its own domain name at
 * this computer so the browser treats the API as part of that site. Such
 * requests still carry the site's domain in the Host header. IP addresses are
 * safe to allow because rebinding needs a domain name.
 */
function restrictHosts(allowedOrigins: string[]): RequestHandler {
  const allowedHosts = new Set([
    'localhost',
    ...allowedOrigins.filter((origin) => URL.canParse(origin)).map((origin) => new URL(origin).hostname),
  ]);
  return (req, res, next) => {
    const host = (req.hostname ?? '').toLowerCase();
    if (!allowedHosts.has(host) && !isIP(host.replace(/^\[|\]$/g, ''))) {
      res.status(403).json({ error: 'Host is not allowed. See CLIENT_ORIGIN in the README.' });
      return;
    }
    next();
  };
}

/**
 * Limits browser access to the allowed origins.
 *
 * CORS only stops other sites from reading responses. Browsers still send some
 * cross-site requests (such as a POST without a JSON body), so those are
 * rejected here before they reach a route. Requests without an Origin header,
 * such as same-origin GETs and curl, are let through.
 */
export function restrictAccess(allowedOrigins: string[]): RequestHandler[] {
  return [
    restrictHosts(allowedOrigins),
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
