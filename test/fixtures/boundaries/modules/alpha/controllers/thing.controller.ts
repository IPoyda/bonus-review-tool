import { loadThing } from '../services/thing.service.js';

export const getThing = (): string => loadThing().id;
