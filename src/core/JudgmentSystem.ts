import type { BeatNote, DifficultyTier, Lane, PlayerId } from '../types/contracts';
import { audioEngine } from './AudioEngine';
import { telemetryStore } from './TelemetryStore';

export const TIER_SETTINGS: Record<DifficultyTier, { windowMs: number; speedMult: number }> = {
  EASY: { windowMs: 400, speedMult: 0.6 },
  NORMAL: { windowMs: 220, speedMult: 1.0 },
  HARD: { windowMs: 140, speedMult: 1.25 },
};

class JudgmentSystem {
  private notes: BeatNote[] = [];
  private difficulty: DifficultyTier = 'EASY';
  private lastKeyDownPerf: Record<string, number> = {};
  private activeHoldNotes: Record<string, BeatNote | null> = {};
  private resonanceTimestamps: Record<string, { P1?: number; P2?: number }> = {};
  private litCount = 0;
  private totalLightable = 1;

  reset(notes: BeatNote[], difficulty: DifficultyTier): void {
    this.notes = notes.map((n) => ({ ...n, judgedP1: false, judgedP2: false }));
    this.difficulty = difficulty;
    this.lastKeyDownPerf = {};
    this.activeHoldNotes = {};
    this.resonanceTimestamps = {};
    this.litCount = 0;
    this.totalLightable = Math.max(1, notes.filter((n) => n.type !== 'NOGO_SWIRL').length);
  }

  getNotes(): BeatNote[] {
    return this.notes;
  }

  getLitRatio(): number {
    return Math.min(1, this.litCount / this.totalLightable);
  }

  handleKeyDown(playerId: PlayerId, lane: Lane, songTimeSec: number, perfMs: number): boolean {
    const keyId = `${playerId}_${lane}`;
    const prevPerf = this.lastKeyDownPerf[keyId] ?? -Infinity;
    const isTremorBounce = perfMs - prevPerf < 65;
    this.lastKeyDownPerf[keyId] = perfMs;

    if (isTremorBounce) {
      telemetryStore.recordEvent({
        playerId, perfTimestampMs: perfMs, audioTimeSec: songTimeSec, lane,
        eventType: 'KEYDOWN', matchedNoteId: null, offsetMs: null,
        isTremorBounce: true, isFalseAlarmNoGo: false,
      });
      return false;
    }

    const winSec = TIER_SETTINGS[this.difficulty].windowMs / 1000;
    const candidate = this.notes.find((n) => {
      const alreadyJudged = playerId === 'P1' ? n.judgedP1 : n.judgedP2;
      return !alreadyJudged && n.lane === lane && Math.abs(songTimeSec - n.timeSec) <= winSec;
    });

    if (candidate && candidate.type === 'NOGO_SWIRL') {
      if (playerId === 'P1') candidate.judgedP1 = true;
      else candidate.judgedP2 = true;
      audioEngine.adjustClarity(false);
      telemetryStore.recordEvent({
        playerId, perfTimestampMs: perfMs, audioTimeSec: songTimeSec, lane,
        eventType: 'KEYDOWN', matchedNoteId: candidate.id,
        offsetMs: (songTimeSec - candidate.timeSec) * 1000,
        isTremorBounce: false, isFalseAlarmNoGo: true,
      });
      return false;
    }

    if (candidate) {
      if (playerId === 'P1') candidate.judgedP1 = true;
      else candidate.judgedP2 = true;

      const offsetMs = (songTimeSec - candidate.timeSec) * 1000;
      if (candidate.type === 'HOLD') {
        this.activeHoldNotes[keyId] = candidate;
      }
      if (candidate.type === 'COOP_RESONANCE') {
        const entry = this.resonanceTimestamps[candidate.id] ?? {};
        entry[playerId] = perfMs;
        this.resonanceTimestamps[candidate.id] = entry;
        if (entry.P1 !== undefined && entry.P2 !== undefined) {
          telemetryStore.recordCoopSyncDelta(entry.P1 - entry.P2);
        }
      }

      this.litCount += candidate.playerTarget === 'BOTH' ? 0.5 : 1;
      audioEngine.triggerLaneFeedback(lane, candidate.type === 'COOP_RESONANCE');
      audioEngine.adjustClarity(true);

      telemetryStore.recordEvent({
        playerId, perfTimestampMs: perfMs, audioTimeSec: songTimeSec, lane,
        eventType: 'KEYDOWN', matchedNoteId: candidate.id, offsetMs,
        isTremorBounce: false, isFalseAlarmNoGo: false,
      });
      return true;
    }

    // Gentle free-paddle feedback even when pressing outside note window
    audioEngine.triggerLaneFeedback(lane, false);
    telemetryStore.recordEvent({
      playerId, perfTimestampMs: perfMs, audioTimeSec: songTimeSec, lane,
      eventType: 'KEYDOWN', matchedNoteId: null, offsetMs: null,
      isTremorBounce: false, isFalseAlarmNoGo: false,
    });
    return false;
  }

  handleKeyUp(playerId: PlayerId, lane: Lane, songTimeSec: number, perfMs: number): void {
    const keyId = `${playerId}_${lane}`;
    const held = this.activeHoldNotes[keyId];
    if (held && held.durationSec) {
      const endSec = held.timeSec + held.durationSec;
      if (songTimeSec < endSec - 0.18) {
        telemetryStore.recordPrematureHoldRelease();
      }
      this.activeHoldNotes[keyId] = null;
    }
    telemetryStore.recordEvent({
      playerId, perfTimestampMs: perfMs, audioTimeSec: songTimeSec, lane,
      eventType: 'KEYUP', matchedNoteId: held?.id ?? null, offsetMs: null,
      isTremorBounce: false, isFalseAlarmNoGo: false,
    });
  }

  tick60Hz(songTimeSec: number, perfMs: number): void {
    const winSec = TIER_SETTINGS[this.difficulty].windowMs / 1000;
    for (const n of this.notes) {
      if (!n.judgedP1 && n.type !== 'NOGO_SWIRL' && songTimeSec > n.timeSec + winSec) {
        n.judgedP1 = true;
        audioEngine.adjustClarity(false); // Soften filter slightly—zero failure state
      }
    }

    Object.entries(this.activeHoldNotes).forEach(([keyId, note]) => {
      if (!note || !note.durationSec) return;
      if (songTimeSec <= note.timeSec + note.durationSec) {
        const [playerId, lane] = keyId.split('_') as [PlayerId, Lane];
        telemetryStore.recordEvent({
          playerId, perfTimestampMs: perfMs, audioTimeSec: songTimeSec, lane,
          eventType: 'HOLD_TICK_60HZ', matchedNoteId: note.id, offsetMs: null,
          isTremorBounce: false, isFalseAlarmNoGo: false,
        });
      } else {
        this.activeHoldNotes[keyId] = null;
      }
    });
  }
}

export const judgmentSystem = new JudgmentSystem();
