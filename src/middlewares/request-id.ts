import type { RequestHandler } from 'express';

import type { IdGenerator } from '../shared/ids.js';

const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

export function requestId(newId: IdGenerator): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.requestId = incoming !== undefined && SAFE_REQUEST_ID.test(incoming) ? incoming : newId();
    res.setHeader('X-Request-Id', req.requestId);
    next();
  };
}
