import type { NamedService } from '../services/named.service.js';

export function createUntypedController(things: NamedService) {
  return {
    show: () => things.load().id,
  };
}
