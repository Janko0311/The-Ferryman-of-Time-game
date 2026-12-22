import type { Lane, PlayerId, PlayMode } from '../types/contracts';

export function resolveKeyCode(code: string, mode: PlayMode): { playerId: PlayerId; lane: Lane } | null {
  if (mode === 'SINGLE') {
    if (code === 'KeyA' || code === 'ArrowLeft') return { playerId: 'P1', lane: 'LEFT' };
    if (code === 'Space' || code === 'KeyS' || code === 'ArrowDown') return { playerId: 'P1', lane: 'CENTER' };
    if (code === 'KeyD' || code === 'ArrowRight') return { playerId: 'P1', lane: 'RIGHT' };
    return null;
  }

  // COOP Mode ("同舟共济") — Anti-ghosting split keyboard mapping
  if (code === 'KeyA') return { playerId: 'P1', lane: 'LEFT' };
  if (code === 'KeyS') return { playerId: 'P1', lane: 'CENTER' };
  if (code === 'KeyD') return { playerId: 'P1', lane: 'RIGHT' };

  if (code === 'KeyJ' || code === 'ArrowLeft') return { playerId: 'P2', lane: 'LEFT' };
  if (code === 'KeyK' || code === 'ArrowDown') return { playerId: 'P2', lane: 'CENTER' };
  if (code === 'KeyL' || code === 'ArrowRight') return { playerId: 'P2', lane: 'RIGHT' };

  return null;
}
