import type { Thing } from '../model/thing.js';
import { findThing } from '../repositories/thing.repository.js';

export const loadThing = (): Thing => findThing();
