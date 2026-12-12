export type CaptionTrackKind = "manual" | "asr";
export type CaptionTrackSource = "page" | "server";

export interface CaptionTrack {
  videoId: string;
  lang: string;
  kind: CaptionTrackKind;
  source: CaptionTrackSource;
}

export interface Cue {
  id: string;
  startS: number;
  endS: number;
  text: string;
}

export interface Segment {
  id: string;
  startS: number;
  endS: number;
  cueIds: string[];
  sourceText: string;
}

export interface Translation {
  segmentId: string;
  provider: string;
  model: string;
  text: string;
}

export interface Clip {
  id: string;
  durationS: number;
}

export type BgTrackKey = string;
