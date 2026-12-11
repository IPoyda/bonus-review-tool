import { findThing } from '../repositories/thing.repository.js';

export const impure = (): string => findThing().id;
