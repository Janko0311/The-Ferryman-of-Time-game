import type { BeatmapFile, BeatNote, DifficultyTier, Lane, PlayMode } from '../types/contracts';

const MEMORY_LANDMARKS_ZH = [
  '外婆家的青石桥',
  '夏夜萤火竹林',
  '梧桐街角的二八单车',
  '旧日绿皮火车站',
  '巷口温暖的杂货铺',
  '雨后屋檐的纸灯笼',
  '江畔守望的灯塔',
  '满载星光的归帆',
];

export function generateFallbackBeatmap(mode: PlayMode, difficulty: DifficultyTier): BeatmapFile {
  const bpm = 82;
  const beatSec = 60 / bpm;
  const durationSec = 142;
  const stepBeats = difficulty === 'EASY' ? 4 : difficulty === 'NORMAL' ? 2.5 : 1.5;
  const notes: BeatNote[] = [];
  const cycleLanes: Lane[] = ['LEFT', 'RIGHT', 'CENTER', 'LEFT', 'RIGHT', 'LEFT', 'CENTER'];

  let idx = 0;
  for (let t = 4.5; t < durationSec - 4.5; t += beatSec * stepBeats) {
    // Calm breathing space during ceremonial chapter transitions (35s, 72s, 110s)
    if (Math.abs(t - 35) < 2.2 || Math.abs(t - 72) < 2.2 || Math.abs(t - 110) < 2.2) {
      continue;
    }

    const lane = cycleLanes[idx % cycleLanes.length];
    let type: BeatNote['type'] = 'TAP';
    let duration: number | undefined;

    if (mode === 'COOP' && lane === 'CENTER' && idx % 6 === 2) {
      type = 'COOP_RESONANCE';
    } else if (difficulty !== 'EASY' && lane === 'CENTER' && idx % 5 === 0) {
      type = 'HOLD';
      duration = beatSec * 2.4;
    } else if (difficulty === 'HARD' && idx % 8 === 5) {
      type = 'NOGO_SWIRL';
    }

    notes.push({
      id: `note_${idx}`,
      timeSec: Number(t.toFixed(3)),
      lane,
      playerTarget: mode === 'COOP' ? 'BOTH' : 'P1',
      type,
      durationSec: duration,
      landmarkTargetId: `landmark_${idx % 8}`,
      memoryLabelZh: MEMORY_LANDMARKS_ZH[idx % MEMORY_LANDMARKS_ZH.length],
    });
    idx++;
  }

  return {
    titleZh: '光阴渡口 · 岁月钢琴曲',
    durationSec,
    bpm,
    offsetSec: 0,
    notes,
  };
}
