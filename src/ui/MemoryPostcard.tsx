import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../state/useGameStore';
import { CaregiverDrawer } from './CaregiverDrawer';

export function MemoryPostcard() {
  const { mode, litRatio, setScreen } = useGameStore();
  const [showCaregiver, setShowCaregiver] = useState(false);
  const holdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.shiftKey && e.altKey && e.code === 'KeyD') {
        setShowCaregiver(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startSealHold = () => {
    holdTimerRef.current = window.setTimeout(() => setShowCaregiver(true), 3000);
  };

  const cancelSealHold = () => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const epilogueVerse =
    mode === 'COOP'
      ? '两叶纸舟并肩穿过夜雾与星河，那些曾一起走过的风雨与晴朗，都化作了河面上久久不散的暖光。'
      : litRatio >= 0.7
      ? '从外婆门前的初夏溪流，到万家灯火的温柔晚风——人生虽似弹指一瞬，可您认真走过的每一步，都在时光里熠熠生辉。'
      : '扁舟不急不缓，顺着星河轻轻靠岸。不必追赶风浪，这一路拾起的点滴微光，早已足够照亮岁月的长卷。';

  return (
    <div className="sanctuary-screen">
      <div
        style={{
          position: 'relative',
          maxWidth: '820px',
          width: '92vw',
          padding: '48px 52px',
          background: 'linear-gradient(180deg, rgba(20, 16, 28, 0.72), rgba(12, 16, 30, 0.86))',
          border: '1px solid var(--gold-soft)',
          borderRadius: '18px',
          backdropFilter: 'blur(12px)',
          textAlign: 'center',
        }}
      >
        {/* Traditional Vermilion Seal (3-second press-and-hold Caregiver Gate) */}
        <div
          onPointerDown={startSealHold}
          onPointerUp={cancelSealHold}
          onPointerLeave={cancelSealHold}
          title="长按三秒开启照护记录"
          style={{
            position: 'absolute',
            top: '28px',
            right: '32px',
            width: '74px',
            height: '74px',
            border: '2px solid var(--seal-vermilion)',
            borderRadius: '8px',
            color: 'var(--seal-vermilion)',
            display: 'grid',
            placeItems: 'center',
            fontSize: '20px',
            lineHeight: 1.25,
            letterSpacing: '0.1em',
            cursor: 'pointer',
            opacity: 0.9,
          }}
        >
          时光<br />印记
        </div>

        <p style={{ fontSize: '20px', letterSpacing: '0.26em', color: 'var(--gold-radiant)', margin: 0 }}>
          终章 · 满船星河入梦来
        </p>
        <div className="sacred-divider">
          <span className="sacred-diamond" />
        </div>

        <h2 style={{ fontSize: '40px', fontWeight: 400, letterSpacing: '0.18em', margin: '12px 0 24px 0' }}>
          愿岁月温柔 · 余韵悠长
        </h2>

        <p style={{ fontSize: '28px', lineHeight: 1.85, color: 'var(--ink-ivory)', margin: '0 auto 36px auto', maxWidth: '660px' }}>
          {epilogueVerse}
        </p>

        <div style={{ display: 'flex', gap: '22px', justifyContent: 'center' }}>
          <button className="luminous-cta" onClick={() => setScreen('WARMUP_GUIDE')}>
            再泛扁舟
          </button>
          <button className="whisper-btn" onClick={() => setScreen('MENU')}>
            静归渡口
          </button>
        </div>
      </div>

      {showCaregiver && <CaregiverDrawer onClose={() => setShowCaregiver(false)} />}
    </div>
  );
}
