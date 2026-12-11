import type { findThing } from '../repositories/thing.repository.js';

export function createUntypedService(deps: { readonly find: typeof findThing }) {
  return {
    load: () => deps.find(),
  };
}
