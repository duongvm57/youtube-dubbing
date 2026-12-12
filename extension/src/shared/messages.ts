import type { Clip } from "../captions/model.ts";
import type { PlaybackState } from "./playback.ts";

export type ContentToServiceWorkerMessage =
  | {
      type: "playback-state";
      state: PlaybackState;
    }
  | {
      type: "tts-queue";
      videoId: string;
      epoch: number;
      playheadS: number;
      segmentIds: string[];
    };

export type ServiceWorkerToContentMessage =
  | {
      type: "clip";
      epoch: number;
      clip: Clip;
      audioBase64: string;
    }
  | {
      type: "playback-command";
      epoch: number;
      command: "pause" | "resume" | "discard-epoch";
    };

export type ExtensionRuntimeMessage = ContentToServiceWorkerMessage | ServiceWorkerToContentMessage;
