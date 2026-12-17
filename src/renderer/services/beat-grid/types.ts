export interface Beat {
  timeSeconds: number;
  isDownbeat: boolean;
}

export interface CountInInfo {
  beats: number;
  beatDurationSeconds: number;
}
