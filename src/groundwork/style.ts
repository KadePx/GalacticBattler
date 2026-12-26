// How towns look in the four climates.
import type { Kind } from './types';

export interface Style { w: string[]; r: string[]; f: string[]; big: string[]; small: string[] }
/** Colours and houses by climate: walls, roofs, fields, and what stands in the middle of a town and at its edge. */
export const STYLE: Record<Kind, Style> = {
  cold: { w: ['#f1e8da', '#d9e2dc', '#e9c9a8', '#c9574a', '#e8dcc6'], r: ['#8f3345', '#39505e', '#a5433f', '#4d6b68'], f: ['#c9c983', '#9fb87f', '#b59f7c', '#d8cf9a'], big: ['town', 'gable', 'gable', 'row'], small: ['cottage', 'ell', 'cottage', 'gable'] },
  mild: { w: ['#fbf3e4', '#f4dfc2', '#f0c7a4', '#e7eadb', '#f7e6b8', '#dfe9e4'], r: ['#d9533f', '#c9443c', '#e2734e', '#b63d45', '#3f7d7c'], f: ['#e8c654', '#8fbf55', '#c58b4e', '#6fae5c', '#d9d873', '#e8c654', '#a98fc0', '#e9e0a4'], big: ['town', 'row', 'gable', 'town', 'hallet'], small: ['cottage', 'ell', 'cottage', 'town'] },
  dry: { w: ['#fff1da', '#f7dcb8', '#f2c79c', '#ffe9c4'], r: ['#f0d3a6', '#e5b283', '#fbe6c4', '#d98c62'], f: ['#a9c063', '#d9ad5c', '#86ad68', '#e0c27a'], big: ['flatroof', 'flatroof', 'row'], small: ['flatroof', 'flatroof', 'ell'] },
  hot: { w: ['#fff6e3', '#ffe2bd', '#f9cfa9', '#d7efe2', '#ffd9c2'], r: ['#e2654a', '#d9533f', '#f0a94a', '#2f9c8f', '#48b09a', '#f3bf62'], f: ['#a5cf66', '#83c062', '#e5da78', '#62c2a8', '#c5d970', '#5fb7a6', '#8fc76c'], big: ['town', 'veranda', 'row', 'flatroof'], small: ['veranda', 'veranda', 'cottage'] },
};
