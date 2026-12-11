import { findThing } from '../repositories/thing.repository.js';

export const getThingDirectly = (): string => findThing().id;
