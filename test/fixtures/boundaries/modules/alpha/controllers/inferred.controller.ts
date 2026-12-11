import type { createNamedService } from '../services/named.service.js';

export interface InferredController {
  readonly show: () => string;
}

export function createInferredController(things: ReturnType<typeof createNamedService>): InferredController {
  return {
    show: () => things.load().id,
  };
}
