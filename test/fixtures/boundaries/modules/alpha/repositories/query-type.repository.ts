import type { Thing } from '../model/thing.js';

export const thingQuery = (id: string): Thing => ({ id });

export type ThingRow = ReturnType<typeof thingQuery>;
