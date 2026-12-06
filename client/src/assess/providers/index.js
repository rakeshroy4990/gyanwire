/**
 * Single import swap point for the live provider.
 * Change this file only when switching providers.
 */
import { createCompositeProvider } from './compositeProvider.js';

export const provider = createCompositeProvider();
