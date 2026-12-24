import { expect, it } from 'vitest'
import { StreamByteAccumulator } from '@main/services/transcoding/StreamByteAccounting'

const normal = Array.from({ length: 12 }, (_, index) =>
  `packet|stream_index=0|pts=${index}|duration=1|duration_time=0.1|size=1000`)

function scan(rows: string[]) {
  const accumulator = new StreamByteAccumulator(0)
  accumulator.write(rows.join('\n'))
  return accumulator.finishWithBitrate()
}

it('preserves complete target bitrate and independent byte and timing evidence', () => {
  const complete = scan([...normal, 'packet|stream_index=1|pts=0|duration=1|duration_time=N/A|size=100'])
  expect(complete.streamBytes).toEqual({0:12000, 1:100})
  expect(complete.streamDurationTicks).toEqual({0:12, 1:1})
  expect(complete.bitrate).toMatchObject({peakBitrate:80,avgBitrate:80})
})

it('withholds bitrate estimates when a target duration is unknown or zero', () => {
  for (const durationTime of ['N/A', '0']) {
    const changed = normal.map((row,index) => index===3 ? row.replace('duration_time=0.1', 'duration_time='+durationTime) : row)
    const incomplete = scan(changed)
    expect(incomplete.streamBytes).toEqual({0:12000})
    expect(incomplete.streamDurationTicks).toEqual({0:12})
    expect(incomplete.bitrate).toBeUndefined()
  }
})

it('does not infer missing target bytes or erase independent timestamp evidence', () => {
  const changed = normal.map((row,index) => index===3 ? row.replace('size=1000', 'size=N/A') : row)
  const incomplete = scan(changed)
  expect(incomplete.streamBytes).toEqual({})
  expect(incomplete.incompleteStreamIndexes).toEqual([0])
  expect(incomplete.bitrate).toBeUndefined()
  expect(incomplete.streamDurationTicks).toEqual({0:12})
})