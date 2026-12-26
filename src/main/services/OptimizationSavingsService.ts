export function projectMeasuredOutputBytes(durationSeconds: number, sampleOutputBytes: number, sampleDurationSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || !Number.isFinite(sampleOutputBytes) || sampleOutputBytes < 0 || !Number.isFinite(sampleDurationSeconds) || sampleDurationSeconds <= 0) throw new Error('Measured output projection requires valid bytes and durations')
  return Math.round(sampleOutputBytes / sampleDurationSeconds * durationSeconds)
}
