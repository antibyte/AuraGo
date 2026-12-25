import { nature } from './nature.mjs';
import { animals } from './animals.mjs';
import { travel } from './travel.mjs';
import { life } from './life.mjs';
import { ideas } from './ideas.mjs';

export const illustrations = [...nature, ...animals, ...travel, ...life, ...ideas];
export const cell = 480;
export const rect = i => [i % 3 * cell, Math.floor(i / 3) * cell, cell, cell];
