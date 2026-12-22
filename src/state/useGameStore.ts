import { create } from 'zustand';
import type { DifficultyTier, GameScreen, PlayMode } from '../types/contracts';

interface GameState {
  screen: GameScreen;
  mode: PlayMode;
  difficulty: DifficultyTier;
  isPaused: boolean;
  usingFallbackAudio: boolean;
  songDurationSec: number;
  litRatio: number;
  lastInputPerfMs: number;
  activeChapterId: number;
  activeLyricText: string | null;
  setMode: (mode: PlayMode) => void;
  setDifficulty: (difficulty: DifficultyTier) => void;
  setScreen: (screen: GameScreen) => void;
  setPaused: (paused: boolean) => void;
  setAudioMeta: (usingFallback: boolean, durationSec: number) => void;
  setLitRatio: (ratio: number) => void;
  markInputActivity: () => void;
  setStoryState: (chapterId: number, lyricText: string | null) => void;
}

export const useGameStore = create<GameState>((set) => ({
  screen: 'MENU',
  mode: 'SINGLE',
  difficulty: 'EASY',
  isPaused: false,
  usingFallbackAudio: true,
  songDurationSec: 142,
  litRatio: 0.88,
  lastInputPerfMs: 0,
  activeChapterId: 1,
  activeLyricText: null,
  setMode: (mode) => set({ mode }),
  setDifficulty: (difficulty) => set({ difficulty }),
  setScreen: (screen) => set({ screen }),
  setPaused: (isPaused) => set({ isPaused }),
  setAudioMeta: (usingFallbackAudio, songDurationSec) => set({ usingFallbackAudio, songDurationSec }),
  setLitRatio: (litRatio) => set({ litRatio }),
  markInputActivity: () => set({ lastInputPerfMs: performance.now() }),
  setStoryState: (activeChapterId, activeLyricText) => set({ activeChapterId, activeLyricText }),
}));
