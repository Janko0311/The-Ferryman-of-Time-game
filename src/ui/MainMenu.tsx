import { useState } from 'react';
import { audioEngine } from '../core/AudioEngine';
import { generateFallbackBeatmap } from '../core/DemoBeatmap';
import { judgmentSystem } from '../core/JudgmentSystem';
import { telemetryStore } from '../core/TelemetryStore';
import { useGameStore } from '../state/useGameStore';
import type { BeatmapFile, DifficultyTier, PlayMode } from '../types/contracts';

function SacredEmblem({ variant, active }: { variant: 'BOAT_1P' | 'BOAT_2P' | 'CALM' | 'BREEZE' | 'STAR'; active: boolean }) {
  const stroke = active ? '#F5C76B' : 'rgba(245, 239, 226, 0.72)';
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke={stroke} strokeWidth="1.75">
      <polygon points="24,3 45,24 24,45 3,24" opacity="0.45" />
      {variant === 'BOAT_1P' && <polygon points="24,12 34,30 14,30" />}
      {variant === 'BOAT_2P' && (
        <>
          <polygon points="18,15 25,29 11,29" />
          <polygon points="30,15 37,29 23,29" />
        </>
      )}
      {variant === 'CALM' && <circle cx="24" cy="24" r="8" />}
      {variant === 'BREEZE' && (
        <>
          <circle cx="24" cy="24" r="6" />
          <circle cx="24" cy="24" r="12" strokeDasharray="3 3" />
        </>
      )}
      {variant === 'STAR' && <polygon points="24,10 28,20 38,24 28,28 24,38 20,28 10,24 20,20" />}
    </svg>
  );
}

export function MainMenu() {
  const { mode, difficulty, setMode, setDifficulty, setScreen, setAudioMeta, setStoryState } = useGameStore();
  const [showKeyGuideModal, setShowKeyGuideModal] = useState(false);

  const handleBeginJourney = async () => {
    const hasCustomMp3 = await audioEngine.unlockAndInit();
    let beatmap: BeatmapFile | null = null;
    try {
      const res = await fetch('/audio/beatmap.json');
      if (res.ok) beatmap = (await res.json()) as BeatmapFile;
    } catch {
      beatmap = null;
    }

    const activeMap = beatmap ?? generateFallbackBeatmap(mode, difficulty);
    const noGoCount = activeMap.notes.filter((n) => n.type === 'NOGO_SWIRL').length;

    judgmentSystem.reset(activeMap.notes, difficulty);
    telemetryStore.startSession(mode, difficulty, !hasCustomMp3, noGoCount);
    setAudioMeta(!hasCustomMp3, activeMap.durationSec);
    setStoryState(1, null);
    setScreen('WARMUP_GUIDE');
  };

  const modes: { id: PlayMode; title: string; sub: string; icon: 'BOAT_1P' | 'BOAT_2P' }[] = [
    { id: 'SINGLE', title: '独棹星河（单人）', sub: '一人一舟，静听岁月回响', icon: 'BOAT_1P' },
    { id: 'COOP', title: '同舟共济（双人）', sub: '双舟并肩，共搭心灯长桥', icon: 'BOAT_2P' },
  ];

  const paces: { id: DifficultyTier; title: string; sub: string; icon: 'CALM' | 'BREEZE' | 'STAR' }[] = [
    { id: 'EASY', title: '静水漫游 · 舒缓', sub: '船行从容，随心拨桨，纯享回忆', icon: 'CALM' },
    { id: 'NORMAL', title: '微风轻楫 · 适中', sub: '左右交替划桨，长按点亮河心暖灯', icon: 'BREEZE' },
    { id: 'HARD', title: '星河夜渡 · 专注', sub: '夜雾微急，避开暗色旋涡，稳守心神', icon: 'STAR' },
  ];

  return (
    <div className="sanctuary-screen">
      <div style={{ textAlign: 'center', marginBottom: '18px' }}>
        <h1 style={{ fontSize: 'var(--text-hero)', fontWeight: 400, letterSpacing: '0.26em', margin: '0 0 6px 0' }}>
          光阴渡口
        </h1>
        <div className="sacred-divider">
          <span className="sacred-diamond" />
        </div>
        <p style={{ fontSize: '24px', color: 'var(--ink-muted)', letterSpacing: '0.14em', margin: 0 }}>
          人生虽短 · 每一朵涟漪都曾闪闪发光
        </p>
      </div>

      {/* Mode Selection */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', width: 'min(760px, 92vw)', marginBottom: '16px' }}>
        {modes.map((m) => (
          <button
            key={m.id}
            className={`emblem-row ${mode === m.id ? 'active' : ''}`}
            style={{ width: '100%' }}
            onClick={() => setMode(m.id)}
          >
            <SacredEmblem variant={m.icon} active={mode === m.id} />
            <div>
              <div style={{ fontSize: '26px', color: mode === m.id ? 'var(--gold-radiant)' : 'var(--ink-ivory)' }}>{m.title}</div>
              <div style={{ fontSize: '20px', color: 'var(--ink-muted)' }}>{m.sub}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Pace / Difficulty Selection */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '28px' }}>
        {paces.map((p) => (
          <button
            key={p.id}
            className={`emblem-row ${difficulty === p.id ? 'active' : ''}`}
            onClick={() => setDifficulty(p.id)}
          >
            <SacredEmblem variant={p.icon} active={difficulty === p.id} />
            <div style={{ flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: 'var(--text-item)', color: difficulty === p.id ? 'var(--gold-radiant)' : 'var(--ink-ivory)' }}>
                {p.title}
              </span>
              <span style={{ fontSize: 'var(--text-caption)', color: 'var(--ink-muted)' }}>{p.sub}</span>
            </div>
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '20px', alignItems: 'center' }}>
        <button className="luminous-cta" onClick={handleBeginJourney}>
          解缆启程
        </button>
        <button className="whisper-btn" onClick={() => setShowKeyGuideModal(!showKeyGuideModal)}>
          操作指南
        </button>
      </div>

      {showKeyGuideModal && (
        <div
          style={{
            marginTop: '18px',
            padding: '16px 28px',
            background: 'rgba(9, 16, 36, 0.88)',
            border: '1px solid var(--gold-soft)',
            borderRadius: '12px',
            maxWidth: '760px',
            fontSize: '20px',
            lineHeight: 1.65,
          }}
        >
          <div style={{ color: 'var(--gold-radiant)', marginBottom: '6px' }}>极简三键 · 零压力漫游（支持键盘与触屏点击）</div>
          <div>• 单人渡河：【左桨】按 A 或 ← ｜【心灯】按 空格 / S / ↓ ｜【右桨】按 D 或 →</div>
          <div>• 同舟共济：左舟按 A / S / D；右舟按 J / K / L 或 方向键 ← / ↓ / →</div>
        </div>
      )}
    </div>
  );
}
