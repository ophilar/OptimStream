
import { createHash } from 'node:crypto'

export interface PacketByteRecord {
  streamIndex: number
  bytes: number | null
  durationSeconds?: number
  ptsTicks?: number
  dtsTicks?: number
  durationTicks?: number
  dataHash?: string
  sideData?: Record<string, string>[]
}

export function parsePacketByteLine(line: string, includeSideData = false): PacketByteRecord | null {
  const normalizedLine = line.trim()
  if (!normalizedLine) return null
  const fields = normalizedLine.split('|')
  if (fields[0] !== 'packet') throw new Error(`Invalid FFprobe packet section: ${normalizedLine}`)

  const packetFields = new Map<string, string>()
  const sideData: Record<string, string>[] | undefined = includeSideData ? [] : undefined
  let insideSideData = false
  let side: Record<string, string> | undefined
  for (const field of fields.slice(1)) {
    if (!field) continue
    if (!field.includes('=') && (field === 'side_data' || field.startsWith('side_data_'))) {
      insideSideData = true
      if(sideData){side = Object.create(null) as Record<string, string>;sideData.push(side)}
      continue
    }
    if(insideSideData&&!sideData&&!field.startsWith('data_hash='))continue
    if (!field.includes('=')) throw new Error(`Invalid FFprobe packet field '${field}': ${normalizedLine}`)
    const separator = field.indexOf('=')
    const key = field.slice(0, separator)
    const value = field.slice(separator + 1)
    // FFprobe emits the packet's data_hash after nested side-data fields.
    if (side && key !== 'data_hash') {
      if (Object.hasOwn(side,key)) throw new Error(`Duplicate FFprobe side-data field '${key}'`)
      side[key] = value
      continue
    }
    if (packetFields.has(key)) throw new Error(`Duplicate FFprobe packet field '${key}': ${normalizedLine}`)
    packetFields.set(key, value)
  }

  const rawStreamIndex = packetFields.get('stream_index')
  if (rawStreamIndex === undefined || rawStreamIndex === '') {
    throw new Error(`FFprobe packet is missing stream_index: ${normalizedLine}`)
  }
  const streamIndex = Number(rawStreamIndex)
  const rawBytes = packetFields.get('size')?.trim()
  if (!Number.isSafeInteger(streamIndex) || streamIndex < 0) {
    throw new Error(`Invalid packet byte stream index: ${normalizedLine}`)
  }
  const bytes = rawBytes === undefined || rawBytes === 'N/A' || rawBytes === '' ? null : Number(rawBytes)
  if (bytes !== null && (!Number.isSafeInteger(bytes) || bytes < 0)) {
    throw new Error(`Invalid packet byte value: ${normalizedLine}`)
  }
  const timing: Pick<PacketByteRecord, 'ptsTicks' | 'dtsTicks' | 'durationTicks' | 'dataHash' | 'sideData'> = {}
  if(sideData?.length)timing.sideData=sideData
  const dataHash = packetFields.get('data_hash')
  if (dataHash && /^SHA256:[a-f0-9]{64}$/i.test(dataHash)) timing.dataHash = dataHash.slice(7).toLowerCase()
  for (const [field, property] of [['pts', 'ptsTicks'], ['dts', 'dtsTicks'], ['duration', 'durationTicks']] as const) {
    const value = packetFields.get(field)?.trim()
    if (value === undefined || value === '' || value === 'N/A') continue
    const ticks = Number(value)
    if (!Number.isSafeInteger(ticks) || (field === 'duration' && ticks < 0)) throw new Error(`Invalid packet ${field}: ${normalizedLine}`)
    timing[property] = ticks
  }
  const rawDuration = packetFields.get('duration_time')?.trim()
  if (rawDuration === undefined || rawDuration === '' || rawDuration === 'N/A') return { streamIndex, bytes, ...timing }
  const durationSeconds = Number(rawDuration)
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
    throw new Error(`Invalid packet duration: ${normalizedLine}`)
  }
  return { streamIndex, bytes, durationSeconds, ...timing }
}

export function parsePacketByteOutput(output: string): PacketByteRecord[] {
  return output.split(/\r?\n/)
    .map(parsePacketByteLine)
    .filter((record): record is PacketByteRecord => record !== null)
}

export function sumStreamBytes(records: PacketByteRecord[], streamIndex: number): number | null {
  const streamRecords = records.filter(record => record.streamIndex === streamIndex)
  if (streamRecords.length === 0 || streamRecords.some(record => record.bytes === null)) return null
  return streamRecords.reduce((sum, record) => {
    const total = sum + record.bytes!
    if (!Number.isSafeInteger(total)) throw new Error(`Packet byte total exceeds the safe integer range for stream ${streamIndex}`)
    return total
  }, 0)
}

function addPacketByteRecord(totals: Map<number, { bytes: number; complete: boolean }>, record: PacketByteRecord): void {
  const total = totals.get(record.streamIndex) ?? { bytes: 0, complete: true }
  if (record.bytes === null) {
    total.complete = false
  } else {
    total.bytes += record.bytes
    if (!Number.isSafeInteger(total.bytes)) {
      throw new Error(`Packet byte total exceeds the safe integer range for stream ${record.streamIndex}`)
    }
  }
  totals.set(record.streamIndex, total)
}

export function toStreamByteMap(records: PacketByteRecord[]): Record<number, number> {
  const totals = new Map<number, { bytes: number; complete: boolean }>()
  for (const record of records) addPacketByteRecord(totals, record)

  return Object.fromEntries([...totals].filter(([, total]) => total.complete).map(([index, total]) => [index, total.bytes]))
}

export interface PacketBitrateMetrics {
  peakBitrate: number
  avgBitrate: number
  bitrateVariance: number
  isVariableBitrate: boolean
}

class PacketBitrateAccumulator {
  private readonly windowSize = 1
  private currentWindowBytes = 0
  private currentWindowDuration = 0
  private readonly windowQueue: Array<{ bytes: number; duration: number }> = []
  private totalBytes = 0
  private totalDuration = 0
  private maxBitrate = 0
  private sampleCount = 0
  private sumBitrates = 0
  private sumSquaredBitrates = 0
  private packetCount = 0
  private complete = true

  add(record: PacketByteRecord): void {
    if (!this.complete) return
    this.packetCount++
    // An incomplete rate window cannot support a playback peak assertion.
    // Release the old queue once coverage is lost; byte and PTS evidence
    // continue independently through StreamByteAccumulator.
    if (record.bytes === null || record.durationSeconds === undefined || record.durationSeconds <= 0) {
      this.complete = false
      this.windowQueue.length = 0
      return
    }

    const { bytes, durationSeconds: duration } = record
    this.totalBytes += bytes
    this.totalDuration += duration
    this.currentWindowBytes += bytes
    this.currentWindowDuration += duration
    this.windowQueue.push({ bytes, duration })

    while (this.currentWindowDuration > this.windowSize && this.windowQueue.length > 0) {
      const first = this.windowQueue.shift()!
      this.currentWindowBytes -= first.bytes
      this.currentWindowDuration -= first.duration
    }

    if (this.currentWindowDuration > 0.5) {
      const bitrate = (this.currentWindowBytes * 8) / this.currentWindowDuration / 1000
      this.maxBitrate = Math.max(this.maxBitrate, bitrate)
      this.sampleCount++
      this.sumBitrates += bitrate
      this.sumSquaredBitrates += bitrate * bitrate
    }
  }

  finish(): PacketBitrateMetrics | undefined {
    if (!this.complete || this.packetCount < 10 || this.totalDuration <= 0 || this.sampleCount === 0) {
      return undefined
    }

    const average = (this.totalBytes * 8) / this.totalDuration / 1000
    const averageSquaredDifference = this.sumSquaredBitrates / this.sampleCount -
      2 * average * this.sumBitrates / this.sampleCount + average * average
    const standardDeviation = Math.sqrt(Math.max(0, averageSquaredDifference))

    return {
      peakBitrate: Math.round(this.maxBitrate),
      avgBitrate: Math.round(average),
      bitrateVariance: Math.round(standardDeviation),
      isVariableBitrate: standardDeviation > average * 0.1,
    }
  }
}

/** One exact ordered packet-payload digest, shared by mux and final
 * retained-stream verification. The digest binds packet boundaries/order. */
export interface OrderedPacketPayloadIdentity {
  version: 1
  packetCount: number
  bytes: number
  contentSha256: string
}

class OrderedPacketPayloadAccumulator {
  private readonly content = createHash('sha256')
  private complete = true
  private count = 0
  private bytes = 0

  add(record: PacketByteRecord): void {
    if (!this.complete) return
    if (record.bytes === null || !record.dataHash || !Number.isSafeInteger(this.bytes+record.bytes)) {
      this.complete = false
      return
    }
    this.content.update(JSON.stringify([record.bytes,record.dataHash]) + '\n')
    this.count++
    this.bytes += record.bytes
  }

  finish(): OrderedPacketPayloadIdentity | undefined {
    if(!this.complete)return undefined
    return {version:1,packetCount:this.count,bytes:this.bytes,contentSha256:this.content.digest('hex')}
  }
}

/** The supported semantic side-data fields are bound to packet order.
 * Unknown side data remains explicit, never silently discarded. Audio
 * service type may move to stream-level metadata when AC3 is remuxed. */
export interface OrderedRetainedPacketIdentity extends OrderedPacketPayloadIdentity {
  sideDataSha256: string
  unsupportedSideData: string[]
  audioServiceType?: { packetIndex: number; fields: Record<string,string> }
  intrinsicAc3ServiceType?: number
}

// AC3 (not E-AC3): validate one complete frame per packet before reading bsmod.
// FFmpeg n9.1 ac3_parser.c / aac_ac3_parser.c map bsmod 7 with >1 channel to karaoke.
function ac3FrameServiceType(header:string,bytes:number|null):number|undefined{
  if(!/^[a-f0-9]{16}$/i.test(header))return undefined
  const b=Buffer.from(header,'hex'),fscod=b[4]>>6,frmsizecod=b[4]&63,bsid=b[5]>>3
  const rates=[32,40,48,56,64,80,96,112,128,160,192,224,256,320,384,448,512,576,640]
  if(b[0]!==11||b[1]!==119||fscod===3||frmsizecod>=38||bsid>10)return undefined
  const bitrate=rates[frmsizecod>>1]
  const words=fscod===0?2*bitrate:fscod===1?Math.floor(320*bitrate/147)+(frmsizecod&1):3*bitrate
  if(bytes!==2*words)return undefined
  const bsmod=b[5]&7,acmod=b[6]>>5
  const lfePosition=3+(acmod&1&&acmod!==1?2:0)+(acmod&4?2:0)+(acmod===2?2:0)
  const channels=[2,1,2,3,3,4,4,5][acmod]+((b[6]>>(7-lfePosition))&1)
  return bsmod===7&&channels>1?8:bsmod
}

class OrderedRetainedPacketAccumulator {
  private readonly payload = new OrderedPacketPayloadAccumulator()
  private readonly sideData = createHash('sha256')
  private readonly unsupported = new Set<string>()
  private audioServiceType: OrderedRetainedPacketIdentity['audioServiceType']
  private count = 0
  private intrinsic: number | undefined
  private intrinsicComplete = true
  private readonly ac3Headers: boolean
  constructor(ac3Headers = false) { this.ac3Headers = ac3Headers }

  add(record: PacketByteRecord, header?: string): void {
    this.payload.add(record)
    if(this.ac3Headers){
      const service=header===undefined?undefined:ac3FrameServiceType(header,record.bytes)
      if(service===undefined||this.intrinsic!==undefined&&this.intrinsic!==service)this.intrinsicComplete=false
      else this.intrinsic=service
    }
    for (const entry of record.sideData ?? []) {
      const type = entry.side_data_type ?? 'unknown'
      const fields = Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a.localeCompare(b)))
      if (type === 'Audio Service Type' && this.count === 0 && !this.audioServiceType) {
        this.audioServiceType={packetIndex:this.count,fields}
      } else if (type === 'Skip Samples' &&
          ['skip_samples','discard_padding','skip_reason','discard_reason'].every(key=>/^\d+$/.test(entry[key]??''))) {
        this.sideData.update(JSON.stringify([this.count,fields])+'\n')
      } else this.unsupported.add(type)
    }
    this.count++
  }

  finish(): OrderedRetainedPacketIdentity | undefined {
    const payload=this.payload.finish()
    return payload&&{...payload,sideDataSha256:this.sideData.digest('hex'),
      unsupportedSideData:[...this.unsupported].sort(),...(this.audioServiceType?{audioServiceType:this.audioServiceType}:{}),
      ...(this.ac3Headers&&this.intrinsicComplete&&this.intrinsic!==undefined?{intrinsicAc3ServiceType:this.intrinsic}:{})}
  }
}

/** Streaming identity for one video packet sequence. Relative timestamps are
 * integral ticks in the independently verified stream time base, not floats.
 * Packet order and missing-DTS positions are part of the digest. */
export interface OrderedVideoPacketIdentity {
  version: 1
  packetCount: number
  firstPtsTicks: number
  knownDtsCount: number
  contentSha256: string
  relativeTimingSha256: string
}

class OrderedVideoPacketAccumulator {
  private readonly content = new OrderedPacketPayloadAccumulator()
  private readonly timing = createHash('sha256')
  private complete = true
  private count = 0
  private firstPts: number | undefined
  private knownDts = 0

  add(record: PacketByteRecord): void {
    if (!this.complete) return
    if (record.bytes === null || record.bytes <= 0 || !record.dataHash ||
        record.ptsTicks === undefined || record.durationTicks === undefined || record.durationTicks <= 0) {
      this.complete = false
      return
    }
    this.firstPts ??= record.ptsTicks
    const origin = BigInt(this.firstPts)
    const relative = (value: number) => (BigInt(value) - origin).toString()
    this.content.add(record)
    this.timing.update(JSON.stringify([relative(record.ptsTicks),
      record.dtsTicks === undefined ? null : relative(record.dtsTicks),record.durationTicks]) + '\n')
    this.count++
    if (record.dtsTicks !== undefined) this.knownDts++
  }

  finish(): OrderedVideoPacketIdentity | undefined {
    if (!this.complete || !this.count || this.firstPts === undefined || !this.knownDts) return undefined
    const content=this.content.finish()
    if(!content)return undefined
    return {version:1,packetCount:this.count,firstPtsTicks:this.firstPts,knownDtsCount:this.knownDts,
      contentSha256:content.contentSha256,relativeTimingSha256:this.timing.digest('hex')}
  }
}

export class StreamByteAccumulator {
  private pendingLine = ''
  private readonly totals = new Map<number, { bytes: number; complete: boolean }>()
  private readonly timings = new Map<number, { first: number; last: number; end: number; lastHasDuration: boolean; complete: boolean }>()
  private targetVideoStreamIndex: number | undefined
  private findFirstPacketStream: boolean
  private bitrate: PacketBitrateAccumulator | null = null
  private readonly orderedVideo: OrderedVideoPacketAccumulator | undefined
  private readonly orderedVideoStreamIndex: number | undefined
  private readonly orderedRetained = new Map<number,OrderedRetainedPacketAccumulator>()

  private readonly ac3HeaderStreamIndex?: number
  constructor(videoStreamIndex?: number | 'first', orderedVideoStreamIndex?: number, orderedRetainedStreamIndexes?: readonly number[], ac3HeaderStreamIndex?:number) {
    this.ac3HeaderStreamIndex = ac3HeaderStreamIndex
    for(const index of orderedRetainedStreamIndexes??[]){
      if(!Number.isSafeInteger(index)||index<0||this.orderedRetained.has(index))throw new Error('Invalid ordered retained stream index')
      this.orderedRetained.set(index,new OrderedRetainedPacketAccumulator(index===ac3HeaderStreamIndex))
    }
    this.orderedVideoStreamIndex = orderedVideoStreamIndex
    if (orderedVideoStreamIndex !== undefined) {
      if (!Number.isSafeInteger(orderedVideoStreamIndex) || orderedVideoStreamIndex < 0) throw new Error('Invalid ordered video stream index')
      this.orderedVideo = new OrderedVideoPacketAccumulator()
    }
    this.findFirstPacketStream = videoStreamIndex === 'first'
    if (typeof videoStreamIndex === 'number') {
      this.targetVideoStreamIndex = videoStreamIndex
      this.bitrate = new PacketBitrateAccumulator()
    }
  }

  /** Progress is the number of complete parsed packet rows, not bytes received. */
  write(chunk: string): number {
    const lines = (this.pendingLine + chunk).split(/\r?\n/)
    this.pendingLine = lines.pop() ?? ''
    let accepted = 0
    for (const line of lines) if (this.addLine(line)) accepted++
    return accepted
  }

  finish(): Record<number, number> {
    this.addLine(this.pendingLine)
    this.pendingLine = ''
    return Object.fromEntries([...this.totals].filter(([, total]) => total.complete).map(([index, total]) => [index, total.bytes]))
  }

  finishWithBitrate(): { streamBytes: Record<number, number>; bitrate?: PacketBitrateMetrics; streamDurationTicks?: Record<number, number>; incompleteStreamIndexes?: number[]; orderedVideoPacketIdentity?: OrderedVideoPacketIdentity; orderedRetainedPacketIdentities?: Record<number,OrderedRetainedPacketIdentity> } {
    const streamBytes = this.finish()
    const bitrate = this.bitrate?.finish()
    const streamDurationTicks = Object.fromEntries([...this.timings].filter(([, t]) => t.complete && t.lastHasDuration && Number.isSafeInteger(t.end - t.first) && t.end > t.first).map(([index, t]) => [index, t.end - t.first]))
    const incompleteStreamIndexes = [...this.totals].filter(([, total]) => !total.complete).map(([index]) => index)
    const orderedVideoPacketIdentity = this.orderedVideo?.finish()
    const orderedRetainedPacketIdentities=Object.fromEntries([...this.orderedRetained].flatMap(([index,accumulator])=>{
      const identity=accumulator.finish()
      return identity?[[index,identity]]:[]
    }))
    return { streamBytes, ...(bitrate ? { bitrate } : {}), ...(Object.keys(streamDurationTicks).length ? { streamDurationTicks } : {}),
      ...(incompleteStreamIndexes.length ? { incompleteStreamIndexes } : {}), ...(orderedVideoPacketIdentity ? {orderedVideoPacketIdentity} : {}),
      ...(this.orderedRetained.size?{orderedRetainedPacketIdentities}:{}) }
  }

  private addLine(line: string): boolean {
    let ac3Header:string|undefined
    if(this.ac3HeaderStreamIndex!==undefined&&line.trim()){
      // The AC3-only FFprobe scope emits an escaped hexdump followed by its
      // packet digest. Strip the raw dump before the ordinary packet parser;
      // never retain it or include it in diagnostics.
      const start=line.indexOf('|data='),end=line.lastIndexOf('|data_hash=')
      if(start<0||end<=start)throw new Error('Missing scoped AC3 packet header/hash')
      ac3Header=/^\\n00000000: ([a-f0-9]{4} [a-f0-9]{4} [a-f0-9]{4} [a-f0-9]{4})/i
        .exec(line.slice(start+6,start+80))?.[1].replaceAll(' ','')
      line=line.slice(0,start)+line.slice(end)
    }
    const record = parsePacketByteLine(line,this.orderedRetained.size>0)
    if (!record) return false
    addPacketByteRecord(this.totals, record)
    if (record.streamIndex === this.orderedVideoStreamIndex) this.orderedVideo?.add(record)
    if(this.ac3HeaderStreamIndex!==undefined&&record.streamIndex!==this.ac3HeaderStreamIndex)throw new Error('Unexpected stream in scoped AC3 proof')
    this.orderedRetained.get(record.streamIndex)?.add(record,ac3Header)
    const timing = this.timings.get(record.streamIndex) ?? { first: Infinity, last: -Infinity, end: -Infinity, lastHasDuration: false, complete: true }
    // An initial AAC priming packet in Matroska can have no duration.
    // Presentation extent requires every PTS and a known terminal packet end,
    // not the duration of each interior packet.
    if (record.ptsTicks === undefined) {
      timing.complete = false
    } else {
      const pts = record.ptsTicks
      const duration = record.durationTicks
      const hasEnd = duration !== undefined && duration > 0 && Number.isSafeInteger(pts + duration)
      timing.first = Math.min(timing.first, pts)
      if (pts > timing.last) {
        timing.last = pts
        timing.lastHasDuration = hasEnd
      } else if (pts === timing.last) {
        timing.lastHasDuration &&= hasEnd
      }
      if (hasEnd) timing.end = Math.max(timing.end, pts + duration!)
    }
    this.timings.set(record.streamIndex, timing)
    if (this.findFirstPacketStream) {
      this.targetVideoStreamIndex = record.streamIndex
      this.findFirstPacketStream = false
      this.bitrate = new PacketBitrateAccumulator()
    }
    if (record.streamIndex === this.targetVideoStreamIndex) this.bitrate?.add(record)
    return true
  }
}
