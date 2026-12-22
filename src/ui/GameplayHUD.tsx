import { useEffect, useState } from 'react';
import { audioEngine } from '../core/AudioEngine';
import { resolveKeyCode } from '../core/InputManager';
import { judgmentSystem } from '../core/JudgmentSystem';
import { LIFE_CHAPTERS } from '../core/StoryScript';
import { useGameStore } from '../state/useGameStore';
import type { Lane, PlayerId } from '../types/contracts';

export function GameplayHUD() {
  const {
    mode,
    isPaused,
    lastInputPerfMs,
    activeChapterId,
    activeLyricText,
    setPaused,
    setScreen,
    markInputActivity,
  } = useGameStore();

  const [hudIdleVisible, setHudIdleVisible] = useState(true);
  const [chapterBannerVisible, setChapterBannerVisible] = useState(false);

  const currentChapter = LIFE_CHAPTERS.find((c) => c.id === activeChapterId) ?? LIFE_CHAPTERS[0];

  // Show Monument-Valley-style Ceremonial Chapter Title for 4.2s when entering Chapters 2, 3, 4
  useEffect(() => {
    if (activeChapterId > 1) {
      setChapterBannerVisible(true);
      const t = window.setTimeout(() => setChapterBannerVisible(false), 4200);
      return () => clearTimeout(t);
    }
  }, [activeChapterId]);

  const sendInput = (playerId: PlayerId, lane: Lane, isDown: boolean) => {
    if (useGameStore.getState().isPaused) return;
    markInputActivity();
    const songSec = audioEngine.getSongTimeSec();
    const perfMs = performance.now();
    if (isDown) judgmentSystem.handleKeyDown(playerId, lane, songSec, perfMs);
    else judgmentSystem.handleKeyUp(playerId, lane, songSec, perfMs);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const mapped = resolveKeyCode(e.code, mode);
      if (mapped) {
        e.preventDefault();
        sendInput(mapped.playerId, mapped.lane, true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = resolveKeyCode(e.code, mode);
      if (mapped) {
        e.preventDefault();
        sendInput(mapped.playerId, mapped.lane, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      const idleMs = performance.now() - useGameStore.getState().lastInputPerfMs;
      setHudIdleVisible(idleMs > 8000);
    }, 1000);
    return () => clearInterval(timer);
  }, [lastInputPerfMs]);

  const togglePause = () => {
    if (isPaused) {
      audioEngine.resumeSong();
      setPaused(false);
    } else {
      audioEngine.pauseSong();
      setPaused(true);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '24px 28px',
      }}
    >
      {/* Top Whisper Bar: Chapter Indicator + Gentle Pause */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pointerEvents: 'auto' }}>
        <span style={{ fontSize: '20px', color: 'var(--ink-muted)', letterSpacing: '0.16em' }}>
          {currentChapter.chapterLabelZh} · {currentChapter.titleZh}
        </span>
        <button className="whisper-btn" onClick={togglePause}>
          暂泊歇息
        </button>
      </div>

      {/* Center Ceremonial Chapter Interlude (Reference Art #4) */}
      {chapterBannerVisible && !isPaused && (
        <div style={{ textAlign: 'center', animation: 'slowDissolve 1100ms ease' }}>
          <div style={{ fontSize: '20px', letterSpacing: '0.26em', color: 'var(--gold-radiant)' }}>
            {currentChapter.chapterLabelZh}
          </div>
          <div className="sacred-divider">
            <span className="sacred-diamond" />
          </div>
          <div style={{ fontSize: 'var(--text-chapter)', letterSpacing: '0.2em' }}>
            {currentChapter.titleZh}
          </div>
          <div style={{ fontSize: '22px', color: 'var(--ink-muted)', marginTop: '6px' }}>
            {currentChapter.subtitleZh}
          </div>
        </div>
      )}

      {/* Pause Sanctuary Overlay */}
      {isPaused && (
        <div style={{ margin: '0 auto', textAlign: 'center', pointerEvents: 'auto', background: 'rgba(9, 15, 30, 0.84)', padding: '36px 56px', borderRadius: '18px', border: '1px solid var(--gold-soft)', backdropFilter: 'blur(10px)' }}>
          <h2 style={{ fontSize: '36px', fontWeight: 400, letterSpacing: '0.18em', margin: '0 0 12px 0' }}>
            扁舟暂泊 · 静听水声
          </h2>
          <div className="sacred-divider" style={{ marginBottom: '28px' }}>
            <span className="sacred-diamond" />
          </div>
          <div style={{ display: 'flex', gap: '20px', justifyContent: 'center' }}>
            <button className="luminous-cta" onClick={togglePause}>继续泛舟</button>
            <button
              className="whisper-btn"
              onClick={() => {
                audioEngine.stopSong();
                setPaused(false);
                setScreen('MENU');
              }}
            >
              返回渡口
            </button>
          </div>
        </div>
      )}

      {/* Lower Poetic Lyric Ribbon + Ghost-Faded 3-Lantern Touch Zone */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '18px' }}>
        {activeLyricText && !isPaused && (
          <div key={activeLyricText} className="lyric-ribbon">
            {activeLyricText}
          </div>
        )}

        <div
          style={{
            width: 'min(920px, 94vw)',
            display: 'grid',
            gridTemplateColumns: mode === 'SINGLE' ? '1fr 1fr 1fr' : 'repeat(6, 1fr)',
            gap: '12px',
            opacity: hudIdleVisible ? 0.82 : 0.24,
            transition: 'opacity 900ms ease',
            pointerEvents: 'auto',
          }}
        >
          {mode === 'SINGLE' ? (
            <>
              <button className="lantern-touch-pill" onPointerDown={() => sendInput('P1', 'LEFT', true)} onPointerUp={() => sendInput('P1', 'LEFT', false)}>◇ 左桨 (A)</button>
              <button className="lantern-touch-pill" onPointerDown={() => sendInput('P1', 'CENTER', true)} onPointerUp={() => sendInput('P1', 'CENTER', false)}>✦ 心灯 (空格)</button>
              <button className="lantern-touch-pill" onPointerDown={() => sendInput('P1', 'RIGHT', true)} onPointerUp={() => sendInput('P1', 'RIGHT', false)}>◇ 右桨 (D)</button>
            </>
          ) : (
            <>
              <button className="lantern-touch-pill" style={{ fontSize: '20px' }} onPointerDown={() => sendInput('P1', 'LEFT', true)} onPointerUp={() => sendInput('P1', 'LEFT', false)}>左舟·左 (A)</button>
              <button className="lantern-touch-pill" style={{ fontSize: '20px' }} onPointerDown={() => sendInput('P1', 'CENTER', true)} onPointerUp={() => sendInput('P1', 'CENTER', false)}>左舟·灯 (S)</button>
              <button className="lantern-touch-pill" style={{ fontSize: '20px' }} onPointerDown={() => sendInput('P1', 'RIGHT', true)} onPointerUp={() => sendInput('P1', 'RIGHT', false)}>左舟·右 (D)</button>
              <button className="lantern-touch-pill" style={{ fontSize: '20px' }} onPointerDown={() => sendInput('P2', 'LEFT', true)} onPointerUp={() => sendInput('P2', 'LEFT', false)}>右舟·左 (J)</button>
              <button className="lantern-touch-pill" style={{ fontSize: '20px' }} onPointerDown={() => sendInput('P2', 'CENTER', true)} onPointerUp={() => sendInput('P2', 'CENTER', false)}>右舟·灯 (K)</button>
              <button className="lantern-touch-pill" style={{ fontSize: '20px' }} onPointerDown={() => sendInput('P2', 'RIGHT', true)} onPointerUp={() => sendInput('P2', 'RIGHT', false)}>右舟·右 (L)</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
