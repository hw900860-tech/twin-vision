/**
 * Packet Console — terminal-style live view of the datalink.
 *
 * Demo proof that packets arrive from the twin: every telemetry frame,
 * command, ACK, region alert and sortie record the GCS receives (or sends)
 * shows up here as a timestamped line, with live RX/TX counters. The log is
 * fed by ground.ts via packetLog.ts and flushed at most every 200 ms.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Terminal, Trash2 } from "lucide-react";
import { Panel } from "@/components/hud/primitives";
import { usePacketLog, type PacketEntry } from "./packetLog";

type Filter = "ALL" | "TELEMETRY" | "COMMANDS" | "ALERTS" | "SYSTEM";

const FILTERS: Filter[] = ["ALL", "TELEMETRY", "COMMANDS", "ALERTS", "SYSTEM"];

function fmtTime(t: number): string {
  const d = new Date(t);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function lineColor(e: PacketEntry): string {
  if (e.ok === false) return "text-[#e2523f]";
  if (e.dir === "RX") return "text-nominal";
  if (e.dir === "TX") return "text-cyan";
  return "text-amber";
}

function matches(e: PacketEntry, filter: Filter): boolean {
  switch (filter) {
    case "TELEMETRY":
      return e.kind === "TELEMETRY";
    case "COMMANDS":
      return e.kind === "CMD" || e.kind === "ACK";
    case "ALERTS":
      return e.kind === "REGION_ALERT" || e.kind === "MISSION_RECORD" || e.ok === false;
    case "SYSTEM":
      return e.dir === "SYS";
    default:
      return true;
  }
}

export function PacketConsole() {
  const entries = usePacketLog((s) => s.entries);
  const rxFrames = usePacketLog((s) => s.rxFrames);
  const txFrames = usePacketLog((s) => s.txFrames);
  const rxBytes = usePacketLog((s) => s.rxBytes);
  const badCrc = usePacketLog((s) => s.badCrc);
  const paused = usePacketLog((s) => s.paused);
  const clear = usePacketLog((s) => s.clear);
  const setPaused = usePacketLog((s) => s.setPaused);
  const [filter, setFilter] = useState<Filter>("ALL");
  const scrollRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => entries.filter((e) => matches(e, filter)).slice(-80), [entries, filter]);

  // Live RX rate: RX entries logged in the last second (store flushes every 200 ms).
  const rxHz = useMemo(() => {
    const cutoff = Date.now() - 1000;
    return entries.filter((e) => e.dir === "RX" && e.t >= cutoff).length;
  }, [entries]);

  useEffect(() => {
    if (paused) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [filtered, paused]);

  const stats = [
    { k: "RX FRAMES", v: String(rxFrames), t: "text-nominal" },
    { k: "TX FRAMES", v: String(txFrames), t: "text-cyan" },
    { k: "RX BYTES", v: rxBytes >= 1024 ? `${(rxBytes / 1024).toFixed(1)} KB` : `${rxBytes} B`, t: "text-nominal" },
    { k: "RX RATE", v: `${rxHz} Hz`, t: "text-nominal" },
    { k: "CRC FAILS", v: String(badCrc), t: badCrc > 0 ? "text-[#e2523f]" : "text-muted-foreground" },
  ];

  return (
    <Panel label="PACKET CONSOLE — LIVE DATALINK TRAFFIC" corner={paused ? "PAUSED" : `LIVE · ${rxHz} Hz RX`}>
      <div className="flex flex-col gap-px bg-border">
        {/* Counters */}
        <div className="grid grid-cols-3 gap-px bg-border sm:grid-cols-5">
          {stats.map((s) => (
            <div key={s.k} className="bg-panel/90 p-2">
              <div className="label-xs text-[9px]">{s.k}</div>
              <div className={`readout mt-0.5 text-base ${s.t}`}>{s.v}</div>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5 bg-panel/90 p-2">
          <button
            onClick={() => setPaused(!paused)}
            className="flex items-center gap-1.5 border border-cyan/70 bg-cyan/15 px-2.5 py-1 font-mono text-[9px] font-bold tracking-wider text-cyan transition-colors hover:bg-cyan/25"
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {paused ? "RESUME" : "PAUSE"}
          </button>
          <button
            onClick={clear}
            className="flex items-center gap-1.5 border border-border bg-background/60 px-2.5 py-1 font-mono text-[9px] font-bold tracking-wider text-muted-foreground transition-colors hover:border-cyan/50 hover:text-cyan"
          >
            <Trash2 className="h-3 w-3" />
            CLEAR
          </button>
          <span className="mx-1 h-4 w-px bg-border" />
          {FILTERS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`border px-2 py-1 font-mono text-[9px] font-bold tracking-wider transition-colors ${
                filter === f
                  ? "border-cyan bg-cyan/20 text-cyan"
                  : "border-border text-muted-foreground hover:border-cyan/50 hover:text-foreground"
              }`}
            >
              {f}
            </button>
          ))}
          <span className="ml-auto hidden items-center gap-1.5 font-mono text-[9px] tracking-wider text-muted-foreground sm:flex">
            <Terminal className="h-3 w-3" />
            FRAMES AS RECEIVED OVER THE LINK
          </span>
        </div>

        {/* Terminal */}
        <div
          ref={scrollRef}
          className="h-[420px] overflow-y-auto bg-black/70 p-2 font-mono text-[10px] leading-[1.7]"
          role="log"
          aria-live="off"
        >
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Terminal className="h-5 w-5 text-cyan/60" />
              <div className="font-bold tracking-wider text-cyan/80">WAITING FOR PACKETS — START A FLIGHT IN /sim</div>
              <div className="text-muted-foreground">Telemetry frames appear here the moment the twin transmits.</div>
            </div>
          ) : (
            filtered.map((e) => (
              <div key={e.id} className="whitespace-pre-wrap break-words">
                <span className="text-muted-foreground">[{fmtTime(e.t)}] </span>
                <span className={lineColor(e)}>
                  {e.dir} {e.kind}
                </span>
                {typeof e.seq === "number" && <span className="text-foreground/80"> seq={e.seq}</span>}
                {typeof e.bytes === "number" && <span className="text-foreground/80"> {e.bytes}B</span>}
                {e.dir !== "SYS" && (
                  <span className={e.ok === false ? "text-[#e2523f]" : "text-nominal"}>
                    {" "}
                    {e.ok === false ? "CRC-FAIL" : "CRC-OK"}
                  </span>
                )}
                <span className="text-foreground/80"> {e.detail}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </Panel>
  );
}
