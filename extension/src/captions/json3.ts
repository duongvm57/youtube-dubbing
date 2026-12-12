import type { Cue } from "./model.ts";

export interface Json3Segment {
  utf8?: string;
}

export interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  segs?: Json3Segment[];
}

export interface Json3Document {
  events?: Json3Event[];
}

export function json3ToCues(_payload: Json3Document): Cue[] {
  throw new Error("chưa implement");
}
