/**
 * Packet log — the terminal-style live datalink console's data source.
 *
 * The ground side taps its receive/send paths (ground.ts) and pushes one
 * entry per frame or link event. Telemetry arrives at 20 Hz, so pushes are
 * batched: entries and counters live outside the zustand store and are
 * flushed into it at most every 200 ms, so the console re-renders 5×/s
 * instead of 20×/s. logPacket() never throws — packet logging must never
 * break the datalink hot path.
 */
import { create } from "zustand";

export type PacketDirection = "RX" | "TX" | "SYS";

export interface PacketEntry {
  id: number;
  /** Wall-clock ms when the packet was logged. */
  t: number;
  dir: PacketDirection;
  /** Frame kind: TELEMETRY, CMD, ACK, REGION_ALERT, MISSION_RECORD, LINK. */
  kind: string;
  seq?: number;
  bytes?: number;
  /** One-line human summary, e.g. "alt=6284ft spd=82kt rpm=5120 cht1=162C". */
  detail: string;
  /** false = CRC failure / error; true or undefined = ok. */
  ok?: boolean;
}

export interface PacketInput {
  dir: PacketDirection;
  kind: string;
  seq?: number;
  bytes?: number;
  detail: string;
  ok?: boolean;
}

const MAX_ENTRIES = 200;
const FLUSH_MS = 200;

interface PacketLogState {
  entries: PacketEntry[];
  rxFrames: number;
  txFrames: number;
  rxBytes: number;
  txBytes: number;
  badCrc: number;
  paused: boolean;
  clear: () => void;
  setPaused: (paused: boolean) => void;
}

let nextId = 1;
let pending: PacketEntry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
// Counters accumulate outside the store so 20 Hz pushes never re-render.
let counters = { rxFrames: 0, txFrames: 0, rxBytes: 0, txBytes: 0, badCrc: 0 };

export const usePacketLog = create<PacketLogState>()((set) => ({
  entries: [],
  rxFrames: 0,
  txFrames: 0,
  rxBytes: 0,
  txBytes: 0,
  badCrc: 0,
  paused: false,
  clear: () => {
    pending = [];
    counters = { rxFrames: 0, txFrames: 0, rxBytes: 0, txBytes: 0, badCrc: 0 };
    set({ entries: [], rxFrames: 0, txFrames: 0, rxBytes: 0, txBytes: 0, badCrc: 0 });
  },
  setPaused: (paused) => {
    set({ paused });
    if (!paused) scheduleFlush();
  },
}));

function flush(): void {
  flushTimer = null;
  if (pending.length === 0) return;
  const batch = pending;
  pending = [];
  // Frozen display: hold the batch for the resume flush instead of rendering.
  if (usePacketLog.getState().paused) {
    pending = batch.concat(pending).slice(-MAX_ENTRIES * 2);
    return;
  }
  const merged = [...usePacketLog.getState().entries, ...batch].slice(-MAX_ENTRIES);
  usePacketLog.setState({ entries: merged, ...counters });
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(flush, FLUSH_MS);
}

/** Log one packet. Never throws; safe to call from the datalink hot path. */
export function logPacket(input: PacketInput): void {
  try {
    const entry: PacketEntry = { id: nextId++, t: Date.now(), ...input };
    if (input.dir === "RX") {
      counters.rxFrames++;
      counters.rxBytes += input.bytes ?? 0;
      if (input.ok === false) counters.badCrc++;
    } else if (input.dir === "TX") {
      counters.txFrames++;
      counters.txBytes += input.bytes ?? 0;
    }
    pending.push(entry);
    if (pending.length > MAX_ENTRIES * 2) pending.splice(0, pending.length - MAX_ENTRIES * 2);
    scheduleFlush();
  } catch {
    /* packet logging must never break the datalink */
  }
}
