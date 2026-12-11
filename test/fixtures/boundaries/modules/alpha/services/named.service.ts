import type { Thing } from '../model/thing.js';
import type { findThing } from '../repositories/thing.repository.js';

export interface NamedService {
  load(): Thing;
}

export function createNamedService(deps: { readonly find: typeof findThing }): NamedService {
  return {
    load: () => deps.find(),
  };
}
