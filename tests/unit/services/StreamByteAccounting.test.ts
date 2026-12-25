import { expect, it } from 'vitest'
import { StreamByteAccumulator } from '@main/services/transcoding/StreamByteAccounting'
import { verifyRetainedPacketPayloads } from '@main/services/transcoding/VerifyPlannedStreams'
import type { FFprobeOutput } from '@main/services/utils/ffprobeParser'

const normal = Array.from({ length: 12 }, (_, index) =>
  `packet|stream_index=0|pts=${index}|duration=1|duration_time=0.1|size=1000`)

function scan(rows: string[]) {
  const accumulator = new StreamByteAccumulator(0)
  accumulator.write(rows.join('\n'))
  return accumulator.finishWithBitrate()
}

it('reports progress only for complete accepted packet rows', () => {
  const acc = new StreamByteAccumulator(0)
  expect(acc.write(normal[0].slice(0, 19))).toBe(0)
  expect(acc.write(normal[0].slice(19) + '\n\n')).toBe(1)
  expect(acc.write(normal[1] + '\n' + normal[2] + '\n' + normal[3])).toBe(2)
  expect(acc.write('')).toBe(0)
  expect(acc.finishWithBitrate().streamBytes).toEqual({ 0: 4000 })
  const malformed = new StreamByteAccumulator()
  expect(() => malformed.write('packet|stream_index=x|size=1\n')).toThrow(/Invalid/)
})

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

// Two actual endpoint AC3 packet hashes from the 4,914-packet stream-copy
// witness; this bounded fixture checks the scanner and mapping invariants,
// not a claim to have reproduced the entire observed stream.
it('compares ordered retained AC3 payload independently of container timebase and mapped stream index',async()=>{
  const first='ccc63341c464c6ae4e154430bf6df67444f13234bf3f61e54c8a89ee60de7473'
  const last='dcf16aa6e61dd37cc1fbbd2e30e3078a65832acfa3716c3d930b71b046283cfa'
  const packet=(index:number,pts:number,duration:number,hash:string,sideData='')=>
    `packet|stream_index=${index}|pts=${pts}|dts=${pts}|duration=${duration}|duration_time=0.032000|size=896${sideData}|data_hash=SHA256:${hash}`
  const read=(index:number,rows:string[])=>{
    const acc=new StreamByteAccumulator(undefined,undefined,[index]);acc.write(rows.join('\n'));return acc.finishWithBitrate()
  }
  const sourceRows=[packet(1,0,1536,first),
    packet(1,7546368,1536,last)]
  const outputRows=[packet(4,0,32,first),packet(4,157216,32,last)]
  const meta=(index:number,time_base:string,service:number|false=0):FFprobeOutput=>({format:{filename:'fixture',nb_streams:1,nb_programs:0,format_name:'fixture'},
    streams:[{index:0,codec_type:'video',codec_name:'h264'},{index,codec_type:'audio',codec_name:'ac3',sample_rate:'48000',channels:2,channel_layout:'stereo',time_base,
      ...(service!==false?{side_data_list:[{side_data_type:'Audio Service Type',service_type:service}]}:{})}]})
  const plan={audioStreamIndexes:[1],subtitleStreamIndexes:[],defaultSubtitle:'preserve' as const}
  const source={metadata:meta(1,'1/48000'),metrics:read(1,sourceRows)}
  const output={metadata:meta(4,'1/1000'),metrics:read(4,outputRows)}
  expect(source.metrics.orderedRetainedPacketIdentities?.[1]).toMatchObject({packetCount:2,bytes:1792})
  expect(source.metrics.orderedRetainedPacketIdentities?.[1].contentSha256).toBe(output.metrics.orderedRetainedPacketIdentities?.[4].contentSha256)
  await expect(verifyRetainedPacketPayloads(plan,source,output)).resolves.toBeUndefined()
  // A redundant packet-level declaration is allowed to relocate to the
  // exact numeric stream-level AC3 service type; not an unknown side datum.
  const extraService=read(1,[packet(1,0,1536,first,'|side_data|side_data_type=Audio Service Type|service_type=0'),sourceRows[1]])
  await expect(verifyRetainedPacketPayloads(plan,{...source,metrics:extraService},output)).resolves.toBeUndefined()
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metadata:meta(4,'1/1000',1)})).rejects.toThrow(/side-data semantics changed/)
  for(const rows of [[outputRows[1],outputRows[0]],[outputRows[0]],[outputRows[0],packet(4,157216,32,first)]]){
    await expect(verifyRetainedPacketPayloads(plan,source,{...output,metrics:read(4,rows)})).rejects.toThrow(/ordered packet payload changed/)
  }
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metrics:read(4,[outputRows[0],outputRows[1].replace(/data_hash=SHA256:.+$/,'')])})).rejects.toThrow(/lacks complete ordered packet identity/)
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metrics:read(4,[packet(4,0,32,first,'|side_data|side_data_type=Unknown Data'),outputRows[1]])})).rejects.toThrow(/unsupported packet side data/)
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metadata:meta(4,'1/1000',false)})).rejects.toThrow(/side-data semantics changed/)
  // A compact frame-header fixture uses the actual uniform measured fields
  // (48 kHz, size code 22, bsid 8, bsmod 0, stereo, no LFE).
  const headerRow=(row:string,service:number)=>row.replace('|data_hash=',`|data=\\n00000000: 0b77 0000 16${(64+service).toString(16)} 4000|data_hash=`)
  const headerProof=(rows:string[],service:number)=>{
    const acc=new StreamByteAccumulator(undefined,undefined,[1],1)
    acc.write(rows.map(row=>headerRow(row,service)).join('\n'))
    return acc.finishWithBitrate().orderedRetainedPacketIdentities?.[1]
  }
  const proof=headerProof(sourceRows,0)
  expect(proof).toMatchObject({packetCount:2,bytes:1792,intrinsicAc3ServiceType:0,
    contentSha256:source.metrics.orderedRetainedPacketIdentities?.[1].contentSha256})
  const absent={...output,metadata:meta(4,'1/1000',false)}
  await expect(verifyRetainedPacketPayloads(plan,source,absent,async()=>proof)).resolves.toBeUndefined()
  await expect(verifyRetainedPacketPayloads(plan,source,absent,async()=>headerProof(sourceRows,1)))
    .rejects.toMatchObject({mismatchEvidence:{differences:[{field:'ac3AudioServiceType',
      source:{stream:0,intrinsic:1},output:{stream:null}}]}})
  await expect(verifyRetainedPacketPayloads(plan,source,absent,async()=>headerProof(sourceRows.slice(0,1),0)))
    .rejects.toThrow(/side-data semantics changed/)
  await expect(verifyRetainedPacketPayloads(plan,{...source,metadata:meta(1,'1/48000',false)},output,async()=>proof)).resolves.toBeUndefined()
  await expect(verifyRetainedPacketPayloads(plan,{...source,metadata:meta(1,'1/48000',false)},absent)).resolves.toBeUndefined()
  await expect(verifyRetainedPacketPayloads({...plan,audioStreamIndexes:[2]},source,output)).rejects.toThrow(/lacks mapped source stream/)
  const skip='|side_data|side_data_type=Skip Samples|skip_samples=32|discard_padding=0|skip_reason=0|discard_reason=0'
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metrics:read(4,[packet(4,0,32,first,skip),outputRows[1]])})).rejects.toThrow(/side-data semantics changed/)
})

// Actual single PNG packet from the native MP4 artwork witness.
it('checks static PNG artwork packet bytes and disposition separately from playable video',async()=>{
  const hash='7d7710898e4ea89842a32988c8fc22c43df57b22b4d9327009b5342e4b253e7f'
  const read=(index:number,digest=hash)=>{const acc=new StreamByteAccumulator(undefined,undefined,[index]);
    acc.write(`packet|stream_index=${index}|pts=N/A|dts=N/A|duration=N/A|duration_time=N/A|size=122|data_hash=SHA256:${digest}`);return acc.finishWithBitrate()}
  const meta=(index:number,attached=1)=>({format:{filename:'fixture',nb_streams:2,nb_programs:0,format_name:'mp4'},streams:[
    {index:0,codec_type:'video',codec_name:'h264'},{index,codec_type:'video',codec_name:'png',width:32,height:32,disposition:{attached_pic:attached}}]}) as FFprobeOutput
  const plan={audioStreamIndexes:[],subtitleStreamIndexes:[],defaultSubtitle:'preserve' as const}
  const source={metadata:meta(1),metrics:read(1)}, output={metadata:meta(3),metrics:read(3)}
  await expect(verifyRetainedPacketPayloads(plan,source,output)).resolves.toBeUndefined()
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metrics:read(3,'a'.repeat(64))})).rejects.toThrow(/ordered packet payload changed/)
  await expect(verifyRetainedPacketPayloads(plan,source,{...output,metadata:meta(3,0)})).rejects.toThrow(/playable video stream count changed/)
})
