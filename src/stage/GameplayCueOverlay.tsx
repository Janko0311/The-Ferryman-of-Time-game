import { useEffect, useRef } from 'react';
import { audioEngine } from '../core/AudioEngine';
import { judgmentSystem, TIER_SETTINGS } from '../core/JudgmentSystem';
import { getActiveChapter, getActiveLyric } from '../core/StoryScript';
import { useGameStore } from '../state/useGameStore';
import type { Lane, PlayMode } from '../types/contracts';

const LANE_GLOW: Record<Lane, string> = {
  LEFT: '#7CA5D8',
  CENTER: '#F5C76B',
  RIGHT: '#E89F65',
};

/** Align the 2D starlight cue path with the 3D origami stage horizon & bows. */
const HORIZON_Y_FRAC = 0.29;
const HIT_Y_FRAC = 0.665;
const CAMERA_TAN_HALF_FOV = Math.tan((20 * Math.PI) / 180);

/**
 * Phase 2 Gameplay Cue Overlay
 * ----------------------------
 * The river, sky, paper props and origami boats now live in OrigamiStage3D
 * (Three.js / React Three Fiber). This transparent 2D canvas keeps the proven
 * 60Hz silent tick, chapter/lyric store sync and poetic river-lantern cues
 * floating above the 3D stage. It never calls React setState per frame.
 */
export function GameplayCueOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }

      const store = useGameStore.getState();
      const { screen, mode, difficulty, isPaused, songDurationSec } = store;

      const w = canvas.width;
      const h = canvas.height;
      const nowPerf = performance.now();
      const songTime = screen === 'PLAYING' ? audioEngine.getSongTimeSec() : screen === 'POSTCARD' ? 130 : 12;

      const chapter = getActiveChapter(songTime);
      const lyric = screen === 'PLAYING' ? getActiveLyric(songTime) : null;

      if (
        screen === 'PLAYING' &&
        (store.activeChapterId !== chapter.id || store.activeLyricText !== (lyric?.textZh ?? null))
      ) {
        store.setStoryState(chapter.id, lyric?.textZh ?? null);
      }

      ctx.clearRect(0, 0, w, h);

      // 60Hz Silent Telemetry Tick & Dignified End-of-Voyage Transition
      if (screen === 'PLAYING') {
        if (!isPaused) {
          judgmentSystem.tick60Hz(songTime, nowPerf);
          if (songTime >= songDurationSec) {
            audioEngine.stopSong();
            store.setLitRatio(judgmentSystem.getLitRatio());
            store.setScreen('POSTCARD');
          }
        }

        const horizonY = h * HORIZON_Y_FRAC;
        const hitY = h * HIT_Y_FRAC;
        const speedMult = TIER_SETTINGS[difficulty].speedMult;
        const centers = getBoatCenters(w, h, mode);

        // Subtle Sacred Waterline Arc above each origami bow
        for (const cx of centers) {
          ctx.strokeStyle = 'rgba(245, 199, 107, 0.24)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx - w * (mode === 'SINGLE' ? 0.18 : 0.085), hitY + h * 0.035);
          ctx.quadraticCurveTo(cx, hitY + h * 0.021, cx + w * (mode === 'SINGLE' ? 0.18 : 0.085), hitY + h * 0.035);
          ctx.stroke();
        }

        const maxSpread = mode === 'SINGLE' ? w * 0.19 : w * 0.095;

        for (const n of judgmentSystem.getNotes()) {
          const dt = n.timeSec - songTime;
          const lookAheadSec = 4.6 / speedMult;
          if (dt < -0.6 || dt > lookAheadSec) continue;

          // Perspective interpolation from horizon down to the bow hit line
          const progress = 1 - dt / lookAheadSec;
          const persp = Math.pow(Math.max(0.05, progress), 1.45);
          const y = horizonY + (hitY - horizonY) * persp;
          const scale = 0.35 + 0.75 * persp;

          centers.forEach((cx, pIdx) => {
            const judged = pIdx === 0 ? n.judgedP1 : n.judgedP2;
            if (judged && n.type !== 'HOLD') return;
            if (n.type === 'COOP_RESONANCE' && pIdx === 1) return;

            const laneOffset = n.lane === 'LEFT' ? -1 : n.lane === 'RIGHT' ? 1 : 0;
            const targetX = n.type === 'COOP_RESONANCE' ? w * 0.5 : cx + laneOffset * maxSpread * persp;

            if (n.type === 'HOLD' && n.durationSec) {
              const tailDt = dt + n.durationSec;
              const tailProg = Math.max(0.05, 1 - tailDt / lookAheadSec);
              const tailY = horizonY + (hitY - horizonY) * Math.pow(tailProg, 1.45);
              ctx.strokeStyle = 'rgba(245, 199, 107, 0.42)';
              ctx.lineWidth = 14 * scale;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(targetX, y);
              ctx.lineTo(w * 0.5, tailY);
              ctx.stroke();
            }

            if (n.type === 'NOGO_SWIRL') {
              ctx.strokeStyle = 'rgba(168, 138, 189, 0.7)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(targetX, y, 18 * scale, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              // Floating Paper River Lantern Cue
              const r = (n.type === 'COOP_RESONANCE' ? 34 : 24) * scale;
              const glow = ctx.createRadialGradient(targetX, y, 2, targetX, y, r * 1.8);
              glow.addColorStop(0, LANE_GLOW[n.lane]);
              glow.addColorStop(1, 'rgba(245, 199, 107, 0)');
              ctx.fillStyle = glow;
              ctx.beginPath();
              ctx.arc(targetX, y, r * 1.8, 0, Math.PI * 2);
              ctx.fill();

              // Sacred Diamond Origami Lantern Core
              ctx.fillStyle = '#FFF6E0';
              ctx.beginPath();
              ctx.moveTo(targetX, y - r * 0.55);
              ctx.lineTo(targetX + r * 0.45, y);
              ctx.lineTo(targetX, y + r * 0.55);
              ctx.lineTo(targetX - r * 0.45, y);
              ctx.closePath();
              ctx.fill();
            }
          });
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ position: 'fixed', inset: 0, zIndex: 2, pointerEvents: 'none' }}
    />
  );
}

/** Project the 3D boat X positions (0 in 1P; ±1.8 in Co-op) onto screen X. */
function getBoatCenters(w: number, h: number, mode: PlayMode): number[] {
  if (mode === 'SINGLE') return [w * 0.5];
  const aspect = w / Math.max(1, h);
  const ndcOffset = Math.min(0.42, 1.8 / (8.1 * CAMERA_TAN_HALF_FOV * aspect));
  const halfPx = (ndcOffset * 0.5) * w;
  return [w * 0.5 - halfPx, w * 0.5 + halfPx];
}
