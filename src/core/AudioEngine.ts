import type { Lane } from '../types/contracts';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private usingFallback = true;
  private songStartCtxSec = 0;
  private pausedElapsedSec = 0;
  private isPlaying = false;
  private fallbackTimer: number | null = null;
  private currentCutoff = 6500;

  async unlockAndInit(): Promise<boolean> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.filterNode = this.ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.value = this.currentCutoff;
      this.filterNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    if (!this.bgmBuffer) {
      try {
        const res = await fetch('/audio/bgm.mp3');
        if (res.ok) {
          const arr = await res.arrayBuffer();
          this.bgmBuffer = await this.ctx.decodeAudioData(arr);
          this.usingFallback = false;
        }
      } catch {
        this.usingFallback = true;
      }
    }
    return !this.usingFallback;
  }

  isUsingFallback(): boolean {
    return this.usingFallback;
  }

  startSong(): void {
    if (!this.ctx || !this.filterNode) return;
    this.stopSong();
    this.pausedElapsedSec = 0;
    this.songStartCtxSec = this.ctx.currentTime;
    this.isPlaying = true;
    this.startPlaybackFrom(0);
  }

  private startPlaybackFrom(offsetSec: number): void {
    if (!this.ctx || !this.filterNode) return;
    if (this.bgmBuffer && !this.usingFallback) {
      this.bgmSource = this.ctx.createBufferSource();
      this.bgmSource.buffer = this.bgmBuffer;
      this.bgmSource.connect(this.filterNode);
      this.bgmSource.start(0, offsetSec);
    } else {
      // 82 BPM warm pentatonic solo-piano fallback loop
      const scaleHz = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
      let step = Math.floor(offsetSec / (60 / 82));
      this.fallbackTimer = window.setInterval(() => {
        if (!this.isPlaying) return;
        const freq = scaleHz[step % scaleHz.length];
        this.playWarmTone(freq, 0.65, 'triangle', 0.08);
        if (step % 4 === 0) this.playWarmTone(freq / 2, 1.4, 'sine', 0.09);
        step++;
      }, (60 / 82) * 1000);
    }
  }

  pauseSong(): void {
    if (!this.ctx || !this.isPlaying) return;
    this.pausedElapsedSec = this.getSongTimeSec();
    this.isPlaying = false;
    this.clearSources();
  }

  resumeSong(): void {
    if (!this.ctx || this.isPlaying) return;
    this.songStartCtxSec = this.ctx.currentTime - this.pausedElapsedSec;
    this.isPlaying = true;
    this.startPlaybackFrom(this.pausedElapsedSec);
  }

  stopSong(): void {
    this.isPlaying = false;
    this.clearSources();
  }

  private clearSources(): void {
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch { /* ignore */ }
      this.bgmSource.disconnect();
      this.bgmSource = null;
    }
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  getSongTimeSec(): number {
    if (!this.ctx) return 0;
    if (!this.isPlaying) return this.pausedElapsedSec;
    return Math.max(0, this.ctx.currentTime - this.songStartCtxSec);
  }

  triggerLaneFeedback(lane: Lane, isResonance = false): void {
    if (!this.ctx) return;
    if (lane === 'LEFT') {
      this.playWarmTone(587.33, 0.45, 'sine', 0.14); // High music-box D5
    } else if (lane === 'RIGHT') {
      this.playWarmTone(220.0, 0.55, 'triangle', 0.16); // Warm cello A3
    } else {
      this.playWarmTone(440.0, 0.7, 'sine', 0.15);
      if (isResonance) this.playWarmTone(659.25, 0.85, 'triangle', 0.14);
    }
    this.playPaperPaddleFoley();
  }

  adjustClarity(hitSuccess: boolean): void {
    if (!this.ctx || !this.filterNode) return;
    this.currentCutoff = hitSuccess
      ? Math.min(15000, this.currentCutoff + 1800)
      : Math.max(950, this.currentCutoff - 1100);
    this.filterNode.frequency.setTargetAtTime(this.currentCutoff, this.ctx.currentTime, 0.25);
  }

  private playWarmTone(freq: number, dur: number, type: OscillatorType, peakGain: number): void {
    if (!this.ctx || !this.filterNode) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.filterNode);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playPaperPaddleFoley(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.07);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    const g = this.ctx.createGain();
    g.gain.value = 0.04; // Gentle 15-20% tactile mix
    noise.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    noise.start();
  }
}

export const audioEngine = new AudioEngine();
