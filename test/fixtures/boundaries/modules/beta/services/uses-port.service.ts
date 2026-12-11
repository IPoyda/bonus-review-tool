import type { AlphaPort } from '../ports/alpha.port.js';

export const readAlpha = (port: AlphaPort): number => port.value;
