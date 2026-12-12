export const videoDurationS = 17;
export const frameRate = 5;
export const videoWidth = 256;
export const videoHeight = 144;
export const sampleRate = 48000;
export const lookaheadS = 3;
export const cueSlotS = 1.8;
export const cueStartsS = [1.2, 3.7, 6.2, 8.7, 11.2, 13.7];
export const cueRatios = [0.86, 1.12, 1.28, 0.94, 1.38, 1.04];
export const videoIds = ["fixture-spa-a", "fixture-spa-b"];
export const scenarioNames = ["rate", "seek", "pause-waiting", "ad", "quality", "spa"];

export function latencyForClip(index) {
  return 120 + index * 45 + (index === 2 ? 360 : 0) + (index === 4 ? 520 : 0);
}

export function cuesForVideo(videoId) {
  return cueStartsS.map((startS, index) => {
    const endS = startS + cueSlotS;
    return {
      videoId,
      id: `clip-${index}`,
      index,
      startS,
      endS,
      durationS: cueSlotS * cueRatios[index],
      latencyMs: latencyForClip(index),
      frequency: 520 + index * 45 + (videoId.endsWith("-b") ? 120 : 0)
    };
  });
}

export const allClips = videoIds.flatMap((videoId) => cuesForVideo(videoId));
