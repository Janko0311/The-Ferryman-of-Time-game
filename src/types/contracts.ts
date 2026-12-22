export type Lane = 'LEFT' | 'CENTER' | 'RIGHT';
export type PlayMode = 'SINGLE' | 'COOP';
export type DifficultyTier = 'EASY' | 'NORMAL' | 'HARD';
export type PlayerId = 'P1' | 'P2';
export type GameScreen = 'MENU' | 'WARMUP_GUIDE' | 'PLAYING' | 'POSTCARD';

export interface BeatNote {
  id: string;
  timeSec: number;
  lane: Lane;
  playerTarget: 'P1' | 'P2' | 'BOTH';
  type: 'TAP' | 'HOLD' | 'NOGO_SWIRL' | 'COOP_RESONANCE';
  durationSec?: number;
  landmarkTargetId?: string;
  memoryLabelZh?: string;
  judgedP1?: boolean;
  judgedP2?: boolean;
}

export interface BeatmapFile {
  titleZh: string;
  durationSec: number;
  bpm: number;
  offsetSec: number;
  notes: BeatNote[];
}

export interface RawTelemetrySample {
  sessionId: string;
  playerId: PlayerId;
  perfTimestampMs: number;
  audioTimeSec: number;
  lane: Lane;
  eventType: 'KEYDOWN' | 'KEYUP' | 'HOLD_TICK_60HZ';
  matchedNoteId: string | null;
  offsetMs: number | null;
  isTremorBounce: boolean;
  isFalseAlarmNoGo: boolean;
}

export interface ClinicalSessionSummary {
  sessionId: string;
  recordedAtIso: string;
  mode: PlayMode;
  difficulty: DifficultyTier;
  usingFallbackAudio: boolean;
  meanRtMs: number;
  sdRtMs: number;
  leftRightAsymmetryRatio: number;
  crossLateralSwitchMeanMs: number;
  holdPrematureReleaseCount: number;
  tremorBounceCount: number;
  noGoFalseAlarmRate: number;
  coopSyncMeanDeltaMs: number | null;
  fatigueSlopeMsPerMin: number;
}
