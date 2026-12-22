import { telemetryStore } from '../core/TelemetryStore';

interface Props {
  onClose: () => void;
}

export function CaregiverDrawer({ onClose }: Props) {
  const s = telemetryStore.computeSummary();

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(6, 10, 20, 0.92)', display: 'grid', placeItems: 'center', zIndex: 40, padding: '24px' }}>
      <div style={{ maxWidth: '820px', width: '100%', background: '#131D33', border: '1px solid var(--gold-soft)', borderRadius: '16px', padding: '32px', fontFamily: 'var(--font-sans-zh)', color: 'var(--ink-ivory)' }}>
        <h2 style={{ margin: '0 0 16px 0', fontSize: '26px', color: 'var(--gold-radiant)' }}>
          Caregiver Motor Coordination Report · 照护者静默评估报告
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '20px', marginBottom: '26px' }}>
          <div><strong>Mean / SD Timing Offset:</strong> {s.meanRtMs} ms (±{s.sdRtMs} ms)</div>
          <div><strong>L/R Symmetry Ratio:</strong> {s.leftRightAsymmetryRatio}</div>
          <div><strong>Bilateral Switch Mean:</strong> {s.crossLateralSwitchMeanMs} ms</div>
          <div><strong>Premature Hold Releases:</strong> {s.holdPrematureReleaseCount}</div>
          <div><strong>Tremor Micro-Bounces (&lt;65ms):</strong> {s.tremorBounceCount}</div>
          <div><strong>No-Go False Alarm Rate:</strong> {(s.noGoFalseAlarmRate * 100).toFixed(1)}%</div>
          <div><strong>Co-op Sync Delta:</strong> {s.coopSyncMeanDeltaMs !== null ? `${s.coopSyncMeanDeltaMs} ms` : 'N/A'}</div>
          <div><strong>Fatigue Drift Slope:</strong> {s.fatigueSlopeMsPerMin} ms/min</div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <button className="luminous-cta" style={{ fontSize: '22px', minHeight: '62px', padding: '10px 28px' }} onClick={() => telemetryStore.downloadSummaryJson()}>
            Export Summary JSON
          </button>
          <button className="whisper-btn" onClick={() => telemetryStore.downloadRawCsv()}>
            Export Raw CSV
          </button>
          <button className="whisper-btn" onClick={onClose}>
            关闭报告
          </button>
        </div>
      </div>
    </div>
  );
}
