import { useLinkStore } from "./linkStore";
import { stopGroundLink } from "./ground";

function fmtMs(v: number): string {
  return `${Math.round(v)} ms`;
}

/**
 * Ground-station datalink telemetry bar. Everything shown here is measured on
 * real frames that crossed the network (plus the simulated RF channel model).
 */
export function GcsLinkBar() {
  const wsStatus = useLinkStore((s) => s.wsStatus);
  const airborneOnline = useLinkStore((s) => s.airborneOnline);
  const transport = useLinkStore((s) => s.transport);
  const mode = useLinkStore((s) => s.mode);
  const latencyMs = useLinkStore((s) => s.latencyMs);
  const rttMs = useLinkStore((s) => s.rttMs);
  const lossPct = useLinkStore((s) => s.lossPct);
  const rxRateHz = useLinkStore((s) => s.rxRateHz);
  const rxFrames = useLinkStore((s) => s.rxFrames);
  const rxBadCrc = useLinkStore((s) => s.rxBadCrc);
  const rxGaps = useLinkStore((s) => s.rxGaps);
  const gapRecovered = useLinkStore((s) => s.gapRecovered);
  const gapPending = useLinkStore((s) => s.gapPending);
  const gapLost = useLinkStore((s) => s.gapLost);
  const lastFrameAgeMs = useLinkStore((s) => s.lastFrameAgeMs);
  const cmdStatus = useLinkStore((s) => s.cmdStatus);
  const cmdRttMs = useLinkStore((s) => s.cmdRttMs);
  const cmdName = useLinkStore((s) => s.cmdName);
  const cmdAttempts = useLinkStore((s) => s.cmdAttempts);

  const connected = wsStatus === "online";
  // Link health is peer presence, NOT frame cadence. The airborne tab's 50ms
  // TX timer is clamped to ~1Hz by Chrome whenever that tab is in the
  // background (which is always, while the operator watches this GCS tab), so
  // frame age routinely exceeds 1500ms on a healthy link. Judging "DOWN" by
  // age lied about a live link. A stale-but-present peer shows STALE, never DOWN.
  const streaming = airborneOnline && rxFrames > 0;
  const ageCritical = lastFrameAgeMs > 3000;

  const cmdColor =
    cmdStatus === "acked"
      ? "#10b981"
      : cmdStatus === "noack"
        ? "#ef4444"
        : cmdStatus === "retrying"
          ? "#f97316"
          : cmdStatus === "sent"
            ? "#eab308"
            : "#94a3b8";
  const cmdLabel =
    cmdStatus === "idle" ? "CMD IDLE" : cmdStatus === "acked" ? `${cmdName} ACK ${fmtMs(cmdRttMs)}` : cmdStatus === "noack" ? `${cmdName} NO ACK` : cmdStatus === "retrying" ? `${cmdName} RETRY ${cmdAttempts}/3` : `${cmdName} SENT…`;

  return (
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-border bg-panel/70 px-4 py-1.5 font-mono text-[9.5px]"
      role="status"
    >
      <span className="flex items-center gap-1.5 font-bold tracking-wider">
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${streaming ? "animate-pulse" : ""}`}
          style={{
            background: streaming ? "#10b981" : connected && !airborneOnline ? "#eab308" : "#ef4444",
            boxShadow: `0 0 8px ${streaming ? "#10b981" : connected && !airborneOnline ? "#eab308" : "#ef4444"}`,
          }}
        />
        <span style={{ color: streaming ? "#10b981" : connected && !airborneOnline ? "#eab308" : "#ef4444" }}>
          {streaming
            ? transport === "local"
              ? ageCritical
                ? `LINK ${mode} — LIVE · LOCAL · STALE`
                : `LINK ${mode} — LIVE · LOCAL`
              : ageCritical
                ? `LINK ${mode} — LIVE · STALE`
                : `LINK ${mode} — LIVE`
            : connected && !airborneOnline
              ? transport === "local"
                ? "LOCAL LINK — AWAITING AIRBORNE"
                : "LINK UP — AWAITING AIRBORNE"
              : "LINK DOWN"}
        </span>
      </span>

      <span className="text-muted-foreground">
        ONE-WAY <b style={{ color: ageCritical ? "#ef4444" : "#6fd8e8" }}>{fmtMs(latencyMs)}</b>
      </span>
      <span className="text-muted-foreground">
        RTT <b className="text-cyan">{fmtMs(rttMs)}</b>
      </span>
      <span className="text-muted-foreground" title="Frame loss estimated from sequence gaps — >2% needs investigation">
        LOSS <b style={{ color: lossPct > 2 ? "#ef4444" : lossPct > 0 ? "#f0a63c" : "#6fd8e8" }}>{lossPct.toFixed(2)}%</b>
      </span>
      <span className="text-muted-foreground" title="Frames decoded per second (target 20 Hz)">
        RX <b style={{ color: airborneOnline && rxRateHz === 0 ? "#ef4444" : rxRateHz < 8 && rxRateHz > 0 ? "#f0a63c" : "#6fd8e8" }}>{rxRateHz} Hz</b>
      </span>
      <span className="text-muted-foreground">
        FRAMES <b className="text-cyan">{rxFrames}</b> · CRC <b className="text-nominal">{rxBadCrc === 0 ? "OK" : `${rxBadCrc} BAD`}</b>
      </span>
      <span className="text-muted-foreground">
        GAPS <b className="text-amber">{rxGaps}</b>
      </span>
      <span className="text-muted-foreground" title="Store-and-forward: frames recovered by replaying the airborne buffer">
        S&F REC <b className="text-nominal">{gapRecovered}</b>
      </span>
      <span className="text-muted-foreground" title="Frames still missing — waiting on airborne replay">
        PEND {gapPending > 0 ? <b className="text-amber">{gapPending}</b> : <b className="text-cyan">0</b>}
      </span>
      {gapLost > 0 && (
        <span className="text-muted-foreground" title="Frames abandoned — gap exceeded the airborne ring window">
          LOST <b className="text-critical">{gapLost}</b>
        </span>
      )}
      <span className="text-muted-foreground" title="Time since the last telemetry frame was applied">
        LAST PKT <b style={{ color: ageCritical ? "#ef4444" : lastFrameAgeMs > 1500 ? "#f0a63c" : "#6fd8e8" }}>{fmtMs(lastFrameAgeMs)}</b>
        {ageCritical && <b className="text-critical"> STALE</b>}
      </span>
      <span className="text-muted-foreground">
        CMD <b style={{ color: cmdColor }}>{cmdLabel}</b>
      </span>
      {!airborneOnline && (
        <button
          onClick={() => {
            stopGroundLink();
          }}
          className="ml-auto border border-border px-2 py-0.5 text-[9px] text-muted-foreground transition-colors hover:border-amber/60 hover:text-amber cursor-pointer"
          title="Stop waiting for an airborne session and let this page run its own local simulation"
        >
          RUN LOCAL DEMO
        </button>
      )}
    </div>
  );
}
