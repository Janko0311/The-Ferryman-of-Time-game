import { useEffect, useRef } from 'react';
import { audioEngine } from '../core/AudioEngine';
import { judgmentSystem, TIER_SETTINGS } from '../core/JudgmentSystem';
import { getActiveChapter, getActiveLyric } from '../core/StoryScript';
import { useGameStore } from '../state/useGameStore';
import type { Lane } from '../types/contracts';

const LANE_GLOW: Record<Lane, string> = {
  LEFT: '#7CA5D8',
  CENTER: '#F5C76B',
  RIGHT: '#E89F65',
};

interface Star {
  xFrac: number;
  yFrac: number;
  r: number;
  phase: number;
}

const STARS: Star[] = Array.from({ length: 68 }, (_, i) => ({
  xFrac: ((i * 37) % 100) / 100,
  yFrac: ((i * 53) % 44) / 100,
  r: (i % 3) * 0.7 + 0.8,
  phase: i * 0.9,
}));

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clampT = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - clampT) + ((b >> 16) & 255) * clampT);
  const g = Math.round(((a >> 8) & 255) * (1 - clampT) + ((b >> 8) & 255) * clampT);
  const bl = Math.round((a & 255) * (1 - clampT) + (b & 255) * clampT);
  return `rgb(${r}, ${g}, ${bl})`;
}

export function PaperStage2D() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothPaletteRef = useRef({
    skyTop: '#091024',
    skyHorizon: '#23355E',
    waterDeep: '#0D182E',
  });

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

      // Smoothly blend sky & water palette across life chapters
      smoothPaletteRef.current.skyTop = lerpHex(
        smoothPaletteRef.current.skyTop.startsWith('#') ? smoothPaletteRef.current.skyTop : chapter.skyTopHex,
        chapter.skyTopHex,
        0.04
      );
      const horizonY = h * 0.42;

      // 1. Atmospheric Sky Dome (Starry Indigo -> Golden Dawn)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, chapter.skyTopHex);
      skyGrad.addColorStop(1, chapter.skyHorizonHex);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      // Twinkling Starfield (fades gently as golden dawn arrives in Act IV)
      const starOpacityScale = chapter.id === 4 ? 0.35 : 0.85;
      for (const s of STARS) {
        const twinkle = 0.35 + 0.65 * Math.sin(nowPerf * 0.0018 + s.phase);
        ctx.fillStyle = `rgba(245, 239, 226, ${twinkle * starOpacityScale})`;
        ctx.beginPath();
        ctx.arc(s.xFrac * w, s.yFrac * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crescent Moon & Sacred Horizon Halo (Reference Art #1 & #3)
      const moonX = w * 0.76;
      const moonY = h * 0.16;
      ctx.save();
      ctx.fillStyle = 'rgba(247, 226, 176, 0.92)';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = chapter.skyTopHex;
      ctx.beginPath();
      ctx.arc(moonX - 9, moonY - 5, 23, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Golden Horizon Sanctuary Glow
      const sunGlow = ctx.createRadialGradient(w * 0.5, horizonY, 10, w * 0.5, horizonY, w * 0.45);
      sunGlow.addColorStop(0, chapter.id >= 3 ? 'rgba(245, 199, 107, 0.46)' : 'rgba(124, 165, 216, 0.22)');
      sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h * 0.65);

      // Distant Origami Mountain Silhouettes along Horizon
      ctx.fillStyle = 'rgba(12, 18, 34, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w * 0.18, horizonY - 38);
      ctx.lineTo(w * 0.36, horizonY - 12);
      ctx.lineTo(w * 0.58, horizonY - 46);
      ctx.lineTo(w * 0.82, horizonY - 18);
      ctx.lineTo(w, horizonY - 34);
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();

      // 2. Shimmering Perspective River Surface
      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      waterGrad.addColorStop(0, chapter.skyHorizonHex);
      waterGrad.addColorStop(0.45, chapter.waterDeepHex);
      waterGrad.addColorStop(1, '#070C18');
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Shimmering Golden Water Reflections
      for (let i = 0; i < 22; i++) {
        const wy = horizonY + 12 + i * ((h - horizonY) / 22);
        const shimmerW = (40 + i * 11) * (0.85 + 0.15 * Math.sin(nowPerf * 0.002 + i));
        const driftX = Math.sin(nowPerf * 0.0012 + i * 1.3) * 18;
        ctx.strokeStyle = `rgba(245, 199, 107, ${0.22 - i * 0.007})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 - shimmerW + driftX, wy);
        ctx.lineTo(w * 0.5 + shimmerW + driftX, wy);
        ctx.stroke();
      }

      const boatY = h * 0.77;

      // 3. Gameplay Starlight Cues & 60Hz Silent Telemetry Tick
      if (screen === 'PLAYING') {
        if (!isPaused) {
          judgmentSystem.tick60Hz(songTime, nowPerf);
          if (songTime >= songDurationSec) {
            audioEngine.stopSong();
            store.setLitRatio(judgmentSystem.getLitRatio());
            store.setScreen('POSTCARD');
          }
        }

        const hitY = boatY - 26;
        const speedMult = TIER_SETTINGS[difficulty].speedMult;

        // Subtle Sacred Waterline Arc
        ctx.strokeStyle = 'rgba(245, 199, 107, 0.26)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(w * 0.22, hitY);
        ctx.lineTo(w * 0.78, hitY);
        ctx.stroke();

        for (const n of judgmentSystem.getNotes()) {
          const dt = n.timeSec - songTime;
          const lookAheadSec = 4.6 / speedMult;
          if (dt < -0.6 || dt > lookAheadSec) continue;

          // Perspective interpolation from horizonY down to hitY
          const progress = 1 - dt / lookAheadSec;
          const persp = Math.pow(Math.max(0.05, progress), 1.45);
          const y = horizonY + (hitY - horizonY) * persp;
          const scale = 0.35 + 0.75 * persp;

          const centers = mode === 'SINGLE' ? [w * 0.5] : [w * 0.34, w * 0.66];
          const maxSpread = mode === 'SINGLE' ? w * 0.19 : w * 0.095;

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

      // 4. Rim-Lit Low-Poly Origami Boat(s) & Gentle Water Wake (Reference Art #2)
      const boatCenters = mode === 'SINGLE' ? [w * 0.5] : [w * 0.34, w * 0.66];
      const bobY = Math.sin(nowPerf * 0.0024) * 4;

      boatCenters.forEach((bx) => {
        const by = boatY + bobY;

        // Expanding Elliptical Water Ripple
        ctx.strokeStyle = 'rgba(245, 199, 107, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(bx, by + 20, 56, 12, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Warm 2700K Bow Lantern Reflection Pool
        const lanternGlow = ctx.createRadialGradient(bx, by - 22, 3, bx, by - 12, 74);
        lanternGlow.addColorStop(0, 'rgba(245, 199, 107, 0.85)');
        lanternGlow.addColorStop(1, 'rgba(245, 199, 107, 0)');
        ctx.fillStyle = lanternGlow;
        ctx.beginPath();
        ctx.arc(bx, by - 12, 74, 0, Math.PI * 2);
        ctx.fill();

        // Crisp Multi-Facet Origami Paper Boat Silhouette
        ctx.fillStyle = '#F5EFE2';
        ctx.beginPath();
        ctx.moveTo(bx, by - 38);       // Central peak sail
        ctx.lineTo(bx + 22, by + 10);
        ctx.lineTo(bx, by + 4);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#D9CEB8';     // Shaded paper facet
        ctx.beginPath();
        ctx.moveTo(bx, by - 38);
        ctx.lineTo(bx - 22, by + 10);
        ctx.lineTo(bx, by + 4);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#EFE6D5';     // Origami hull
        ctx.beginPath();
        ctx.moveTo(bx - 38, by + 6);
        ctx.lineTo(bx + 38, by + 6);
        ctx.lineTo(bx + 24, by + 22);
        ctx.lineTo(bx - 24, by + 22);
        ctx.closePath();
        ctx.fill();
      });

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} style={{ position: 'fixed', inset: 0, zIndex: 0 }} />;
}
