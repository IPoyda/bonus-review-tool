import type { Router } from 'express';

import type { Principal } from './types.js';

export interface ModuleRouter {
  readonly basePath: '/api' | `/api/${string}`;
  readonly router: Router;
}

declare module 'express-serve-static-core' {
  interface Request {
    requestId: string;
    principal?: Principal;
  }
}
