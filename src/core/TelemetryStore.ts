import type {
  ClinicalSessionSummary,
  DifficultyTier,
  PlayMode,
  RawTelemetrySample,
} from '../types/contracts';

class TelemetryStore {
  private sessionId = '';
  private mode: PlayMode = 'SINGLE';
  private difficulty: DifficultyTier = 'EASY';
  private usingFallbackAudio = true;
  private samples: RawTelemetrySample[] = [];
  private noGoTotalCount = 0;
  private prematureHoldReleases = 0;
  private coopSyncDeltasMs: number[] = [];

  startSession(mode: PlayMode, difficulty: DifficultyTier, usingFallbackAudio: boolean, noGoCount: number): void {
    this.sessionId = `session_${Date.now()}`;
    this.mode = mode;
    this.difficulty = difficulty;
    this.usingFallbackAudio = usingFallbackAudio;
    this.samples = [];
    this.noGoTotalCount = noGoCount;
    this.prematureHoldReleases = 0;
    this.coopSyncDeltasMs = [];
  }

  recordEvent(sample: Omit<RawTelemetrySample, 'sessionId'>): void {
    this.samples.push({ sessionId: this.sessionId, ...sample });
  }

  recordPrematureHoldRelease(): void {
    this.prematureHoldReleases += 1;
  }

  recordCoopSyncDelta(deltaMs: number): void {
    this.coopSyncDeltasMs.push(Math.abs(deltaMs));
  }

  computeSummary(): ClinicalSessionSummary {
    const validKeydowns = this.samples.filter(
      (s) => s.eventType === 'KEYDOWN' && !s.isTremorBounce && s.offsetMs !== null
    );
    const absOffsets = validKeydowns.map((s) => Math.abs(s.offsetMs ?? 0));
    const meanRtMs = absOffsets.length
      ? absOffsets.reduce((a, b) => a + b, 0) / absOffsets.length
      : 0;
    const variance = absOffsets.length
      ? absOffsets.reduce((acc, v) => acc + Math.pow(v - meanRtMs, 2), 0) / absOffsets.length
      : 0;

    const leftOffsets = validKeydowns.filter((s) => s.lane === 'LEFT').map((s) => Math.abs(s.offsetMs ?? 0));
    const rightOffsets = validKeydowns.filter((s) => s.lane === 'RIGHT').map((s) => Math.abs(s.offsetMs ?? 0));
    const meanL = leftOffsets.length ? leftOffsets.reduce((a, b) => a + b, 0) / leftOffsets.length : 1;
    const meanR = rightOffsets.length ? rightOffsets.reduce((a, b) => a + b, 0) / rightOffsets.length : 1;

    // Cross-lateral L->R and R->L intervals
    const lateralDowns = this.samples.filter(
      (s) => s.eventType === 'KEYDOWN' && !s.isTremorBounce && (s.lane === 'LEFT' || s.lane === 'RIGHT')
    );
    const switchIntervals: number[] = [];
    for (let i = 1; i < lateralDowns.length; i++) {
      if (lateralDowns[i].lane !== lateralDowns[i - 1].lane && lateralDowns[i].playerId === lateralDowns[i - 1].playerId) {
        switchIntervals.push(lateralDowns[i].perfTimestampMs - lateralDowns[i - 1].perfTimestampMs);
      }
    }

    const falseAlarms = this.samples.filter((s) => s.isFalseAlarmNoGo).length;
    const tremorBounces = this.samples.filter((s) => s.isTremorBounce).length;

    // Fatigue slope (ms offset change per minute)
    let fatigueSlope = 0;
    if (validKeydowns.length >= 4) {
      const mid = Math.floor(validKeydowns.length / 2);
      const firstHalfMean = absOffsets.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
      const secondHalfMean = absOffsets.slice(mid).reduce((a, b) => a + b, 0) / (absOffsets.length - mid);
      const spanMin = Math.max(0.5, (validKeydowns[validKeydowns.length - 1].audioTimeSec - validKeydowns[0].audioTimeSec) / 60);
      fatigueSlope = (secondHalfMean - firstHalfMean) / spanMin;
    }

    return {
      sessionId: this.sessionId,
      recordedAtIso: new Date().toISOString(),
      mode: this.mode,
      difficulty: this.difficulty,
      usingFallbackAudio: this.usingFallbackAudio,
      meanRtMs: Number(meanRtMs.toFixed(1)),
      sdRtMs: Number(Math.sqrt(variance).toFixed(1)),
      leftRightAsymmetryRatio: Number((meanL / Math.max(1, meanR)).toFixed(2)),
      crossLateralSwitchMeanMs: switchIntervals.length
        ? Number((switchIntervals.reduce((a, b) => a + b, 0) / switchIntervals.length).toFixed(1))
        : 0,
      holdPrematureReleaseCount: this.prematureHoldReleases,
      tremorBounceCount: tremorBounces,
      noGoFalseAlarmRate: this.noGoTotalCount > 0 ? Number((falseAlarms / this.noGoTotalCount).toFixed(3)) : 0,
      coopSyncMeanDeltaMs: this.coopSyncDeltasMs.length
        ? Number((this.coopSyncDeltasMs.reduce((a, b) => a + b, 0) / this.coopSyncDeltasMs.length).toFixed(1))
        : null,
      fatigueSlopeMsPerMin: Number(fatigueSlope.toFixed(2)),
    };
  }

  downloadSummaryJson(): void {
    const summary = this.computeSummary();
    this.triggerDownload(`${this.sessionId}_summary.json`, JSON.stringify(summary, null, 2), 'application/json');
  }

  downloadRawCsv(): void {
    const headers = [
      'sessionId', 'playerId', 'perfTimestampMs', 'audioTimeSec', 'lane',
      'eventType', 'matchedNoteId', 'offsetMs', 'isTremorBounce', 'isFalseAlarmNoGo',
    ];
    const rows = this.samples.map((s) =>
      [
        s.sessionId, s.playerId, s.perfTimestampMs.toFixed(2), s.audioTimeSec.toFixed(3),
        s.lane, s.eventType, s.matchedNoteId ?? '', s.offsetMs !== null ? s.offsetMs.toFixed(1) : '',
        s.isTremorBounce, s.isFalseAlarmNoGo,
      ].join(',')
    );
    this.triggerDownload(`${this.sessionId}_raw.csv`, [headers.join(','), ...rows].join('\n'), 'text/csv');
  }

  private triggerDownload(filename: string, content: string, mime: string): void {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}
export interface LifeChapter {
  id: number;
  startSec: number;
  endSec: number;
  chapterLabelZh: string;
  titleZh: string;
  subtitleZh: string;
  skyTopHex: string;
  skyHorizonHex: string;
  waterDeepHex: string;
  glowAccentHex: string;
}

export interface LyricMoment {
  id: string;
  startSec: number;
  endSec: number;
  textZh: string;
}

export const LIFE_CHAPTERS: LifeChapter[] = [
  {
    id: 1,
    startSec: 0,
    endSec: 35,
    chapterLabelZh: '第一章 · 垂髫之年',
    titleZh: '纸船听雨',
    subtitleZh: '外婆折起一叶白纸，放入门前初夏的溪流',
    skyTopHex: '#091024',
    skyHorizonHex: '#1D2D50',
    waterDeepHex: '#0D182E',
    glowAccentHex: '#7CA5D8',
  },
  {
    id: 2,
    startSec: 35,
    endSec: 72,
    chapterLabelZh: '第二章 · 青衿韶华',
    titleZh: '微风轻衫',
    subtitleZh: '单车铃声穿过梧桐树影，远方有汽笛与星辰',
    skyTopHex: '#121B38',
    skyHorizonHex: '#35497A',
    waterDeepHex: '#15223E',
    glowAccentHex: '#9AC1F0',
  },
  {
    id: 3,
    startSec: 72,
    endSec: 110,
    chapterLabelZh: '第三章 · 烟火流年',
    titleZh: '万家灯火',
    subtitleZh: '屋檐下亮起一盏暖黄的灯，风雨里总有人并肩',
    skyTopHex: '#1F1833',
    skyHorizonHex: '#7A4942',
    waterDeepHex: '#221A2E',
    glowAccentHex: '#E89F65',
  },
  {
    id: 4,
    startSec: 110,
    endSec: 145,
    chapterLabelZh: '第四章 · 岁月澄明',
    titleZh: '满船星河',
    subtitleZh: '原来人生虽短，每一朵涟漪都曾闪闪发光',
    skyTopHex: '#3B241E',
    skyHorizonHex: '#D99B43',
    waterDeepHex: '#2C1E18',
    glowAccentHex: '#F7CE76',
  },
];

export const LYRIC_MOMENTS: LyricMoment[] = [
  { id: 'l1', startSec: 6, endSec: 16, textZh: '那年夏夜的风很慢，外婆摇着蒲扇，教我折第一只纸船' },
  { id: 'l2', startSec: 21, endSec: 31, textZh: '青石桥下的流水清澈，载着儿时数不清的梦向远方漂去' },
  { id: 'l3', startSec: 41, endSec: 52, textZh: '后来我们骑着单车穿过长街，阳光落在肩头，以为时光漫长' },
  { id: 'l4', startSec: 57, endSec: 68, textZh: '站台的汽笛声响起，每一次挥手告别，都是奔赴下一场山海' },
  { id: 'l5', startSec: 78, endSec: 89, textZh: '岁月化作屋檐下的三餐四季，平淡的烟火里藏着最深的温柔' },
  { id: 'l6', startSec: 94, endSec: 106, textZh: '纵使江面偶有夜雾微凉，只要心灯尚暖，便不惧路远迢迢' },
  { id: 'l7', startSec: 116, endSec: 127, textZh: '回首望去，两岸早已灯火万千——你走过的每一步都算数' },
  { id: 'l8', startSec: 130, endSec: 140, textZh: '人生如星河泛舟；愿那些美好的瞬间，在心底久久回响' },
];

export function getActiveChapter(songTimeSec: number): LifeChapter {
  for (let i = LIFE_CHAPTERS.length - 1; i >= 0; i--) {
    if (songTimeSec >= LIFE_CHAPTERS[i].startSec) {
      return LIFE_CHAPTERS[i];
    }
  }
  return LIFE_CHAPTERS[0];
}

export function getActiveLyric(songTimeSec: number): LyricMoment | null {
  return LYRIC_MOMENTS.find((m) => songTimeSec >= m.startSec && songTimeSec <= m.endSec) ?? null;
}


export const telemetryStore = new TelemetryStore();
