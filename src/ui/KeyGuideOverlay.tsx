import { useEffect, useState } from 'react';
import { audioEngine } from '../core/AudioEngine';
import { resolveKeyCode } from '../core/InputManager';
import { useGameStore } from '../state/useGameStore';
import type { Lane } from '../types/contracts';

export function KeyGuideOverlay() {
  const { mode, setScreen, markInputActivity } = useGameStore();
  const [lit, setLit] = useState<Record<Lane, boolean>>({ LEFT: false, CENTER: false, RIGHT: false });
  const [showPrelude, setShowPrelude] = useState(false);

  const launchSong = () => {
    markInputActivity();
    audioEngine.startSong();
    setScreen('PLAYING');
  };

  const lightLantern = (lane: Lane) => {
    if (showPrelude) return;
    audioEngine.triggerLaneFeedback(lane, lane === 'CENTER');
    setLit((prev) => {
      const next = { ...prev, [lane]: true };
      if (next.LEFT && next.RIGHT && next.CENTER) {
        setShowPrelude(true);
        window.setTimeout(launchSong, 2600);
      }
      return next;
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const mapped = resolveKeyCode(e.code, mode);
      if (mapped) {
        e.preventDefault();
        lightLantern(mapped.lane);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (showPrelude) {
    // Reference Art #4: Monument Valley Ceremonial Chapter Card
    return (
      <div className="sanctuary-screen">
        <p style={{ fontSize: '22px', letterSpacing: '0.28em', color: 'var(--gold-radiant)', margin: 0 }}>
          第一章 · 垂髫之年
        </p>
        <div className="sacred-divider">
          <span className="sacred-diamond" />
        </div>
        <h2 style={{ fontSize: '46px', fontWeight: 400, letterSpacing: '0.22em', margin: '10px 0 14px 0' }}>
          纸船听雨
        </h2>
        <p style={{ fontSize: '24px', color: 'var(--ink-muted)', letterSpacing: '0.1em' }}>
          外婆折起一叶白纸，放入门前初夏的溪流……
        </p>
      </div>
    );
  }

  const guideHint = !lit.LEFT
    ? '轻触或按下【左桨】，拨开往事晨雾'
    : !lit.RIGHT
    ? '轻触或按下【右桨】，拾起沿岸星光'
    : '轻触或按下【心灯】，点亮舟前暖火';

  return (
    <div className="sanctuary-screen" style={{ justifyContent: 'space-between' }}>
      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '22px', color: 'var(--ink-muted)', letterSpacing: '0.12em' }}>
          渡口试桨 · 请按自己的节奏慢试三盏河灯
        </span>
        <button className="whisper-btn" onClick={launchSong}>
          跳过试桨 · 直接启航
        </button>
      </div>

      <div style={{ textAlign: 'center', width: 'min(860px, 94vw)' }}>
        <p style={{ fontSize: '32px', letterSpacing: '0.12em', marginBottom: '12px' }}>{guideHint}</p>
        <div className="sacred-divider" style={{ marginBottom: '36px' }}>
          <span className="sacred-diamond" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '22px' }}>
          {(
            [
              { lane: 'LEFT', title: '左桨 · 拨雾', keyHint: mode === 'SINGLE' ? '按 A 或 ←' : '按 A 或 J', color: 'var(--indigo-mist)' },
              { lane: 'CENTER', title: '心灯 · 照夜', keyHint: mode === 'SINGLE' ? '按 空格 / S / ↓' : '按 S 或 K', color: 'var(--gold-radiant)' },
              { lane: 'RIGHT', title: '右桨 · 拾星', keyHint: mode === 'SINGLE' ? '按 D 或 →' : '按 D 或 L', color: 'var(--amber-warm)' },
            ] as const
          ).map((item) => {
            const isLit = lit[item.lane];
            return (
              <button
                key={item.lane}
                onClick={() => lightLantern(item.lane)}
                style={{
                  minHeight: '148px',
                  background: isLit ? 'rgba(245, 199, 107, 0.2)' : 'rgba(12, 20, 38, 0.56)',
                  border: `1.5px solid ${isLit ? item.color : 'rgba(245, 239, 226, 0.25)'}`,
                  borderRadius: '16px',
                  color: 'var(--ink-ivory)',
                  fontFamily: 'var(--font-serif-zh)',
                  cursor: 'pointer',
                  padding: '20px 14px',
                  boxShadow: isLit ? `0 0 32px rgba(245, 199, 107, 0.28)` : 'none',
                  transition: 'all 450ms ease',
                }}
              >
                <div style={{ fontSize: '28px', color: isLit ? item.color : 'var(--ink-ivory)', marginBottom: '10px' }}>
                  {isLit ? '✦ ' : '◇ '}{item.title}
                </div>
                <div style={{ fontSize: '20px', color: 'var(--ink-muted)' }}>
                  {isLit ? '已点亮' : item.keyHint}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div />
    </div>
  );
}
