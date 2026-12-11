import type * as named from '../services/named.service.js';

export interface NamespaceInferredController {
  readonly show: () => string;
}

export function createNamespaceInferredController(
  things: ReturnType<typeof named.createNamedService>,
): NamespaceInferredController {
  return {
    show: () => things.load().id,
  };
}
