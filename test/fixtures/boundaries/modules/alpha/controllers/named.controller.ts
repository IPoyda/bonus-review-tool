import type { NamedService } from '../services/named.service.js';

export interface NamedController {
  readonly show: () => string;
}

export function createNamedController(things: NamedService): NamedController {
  return {
    show: () => things.load().id,
  };
}
