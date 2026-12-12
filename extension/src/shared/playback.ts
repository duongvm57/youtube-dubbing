export type PlaybackMode = "off" | "subsOnly" | "dub";
export type PlaybackPausedBy = "none" | "user" | "waitingForDub" | "ad";

export interface PlaybackState {
  mode: PlaybackMode;
  epoch: number;
  pausedBy: PlaybackPausedBy;
  userRate: number;
  appliedRate: number;
}
