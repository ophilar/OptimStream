import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { candidateEncodingKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { evaluateSampleToFullQualityShadow, resolveFullFileReferencePilot } from './optimstream-adaptive-calibration.mjs'

const h=i=>i.toString(16).padStart(64,'0')
const point={encoder:'nvenc_av1',gpuId:'gpu',preset:'p5',quality:28,measuredBitDepth:8}
const key=candidateEncodingKey(point)
const metricBasis={model:'vmaf_v1.0.16_3d0h',domain:'sdr',vmafMaximum:100,qualityContract:'uncalibrated',
  colorEvidence:'embedded',rangeEvidence:'embedded'}
const scores={vmafMean:93,vmafP5:89}
const floors={primaryMean:90,primaryP5:85,denoisedMean:90,denoisedP5:85}
const windows=[1,4,9].map(startSeconds=>({startSeconds,durationSeconds:1}))

function title(i,loss=1) {
  const sourceKey=h(i), sourceIdentity={kind:'filesystem-v1',key:sourceKey}
  const receipt={candidateKey:key, sourceKey, commandFingerprint:h(91), capabilityFingerprint:h(92),
    measurementFingerprint:h(93), auditResponseFingerprint:h(94), qualification:'audited-staging-recommendation',
    auditPlan:{independent:true,windows}, measurementVersion:33, qualificationTimingMode:'parallel',
    samplePositions:[.1,.5,.9],sampleDurationSeconds:1,grainPolicy:'preserve',qualityProfile:'balanced',outputContainer:'mkv'}
  const full={vmafMean:scores.vmafMean-loss,vmafP5:scores.vmafP5-loss}
  return {titleGroup:'title-'+i,discovery:{sourceIdentity,selectionReceipts:[receipt],recommendations:[{
    ...scores,metricBasis,candidateKey:key,sampleResponseFingerprint:h(94),pooledStructuralVmaf:{...scores,frames:72},
    qualityWindows:windows.map(w=>({...w,frames:24})),
  }]},capture:{evidenceKind:'bounded-full-file-reference-pilot-v1',sourceIdentity,capabilityFingerprint:h(92),
    measurementFingerprint:h(93), reference:{sourceKey,sourceFrames:240,fullFileEvidence:{
      coverage:'all-aligned-frames',catalogueComplete:false,coordinateCount:1,
    },rows:[{...point,...full,metricBasis,commandFingerprint:h(91),frameCount:240,outputFrameCount:240,
      pooledStructuralVmaf:{...full,frames:240},streamsVerified:true,actualOutputBytes:1200,actualEncodeWallMs:50}]}}}
}

test('reference pilot binds source and only requested legal coordinates',()=>{
  const other={...point,quality:26}
  const plan={sourceKey:h(1),candidateKeys:[key],timeoutSeconds:30}
  assert.deepEqual(resolveFullFileReferencePilot(plan,h(1),[other,point]),{points:[point],timeoutSeconds:30})
  assert.equal(resolveFullFileReferencePilot(true,h(1),[point]),undefined)
  assert.throws(()=>resolveFullFileReferencePilot(plan,h(2),[point]),/Invalid bounded/)
  assert.throws(()=>resolveFullFileReferencePilot(plan,h(1),[other]),/outside the capability catalogue/)
  assert.throws(()=>resolveFullFileReferencePilot({...plan,candidateKeys:[key,key]},h(1),[point]),/Invalid bounded/)
})

test('shadow does not invent a 95% bound from a handful of titles',()=>{
  const result=evaluateSampleToFullQualityShadow({training:[title(1),title(2)],calibration:[title(3)],
    validation:[title(4)],floors})
  assert.equal(result.status,'insufficient-independent-titles')
  assert.equal(result.publicationQualified,false)
  assert.equal(result.widths,undefined)
})

test('joint envelope is frozen before unseen outcomes and reports misses without authorizing outputs',()=>{
  const calibration=Array.from({length:19},(_,i)=>title(i+10,2))
  const result=evaluateSampleToFullQualityShadow({training:[title(1),title(2)],calibration,
    validation:[title(3,1),title(4,4)],floors})
  assert.equal(result.status,'shadow-evaluated')
  assert.deepEqual(result.widths,[2,2,2,2])
  assert.equal(result.heldOutCoverage.coveredTitles,1)
  assert.ok(result.heldOutCoverage.lower95<.5)
  assert.equal(result.signals.falseAccept,1)
  assert.equal(result.liveQualification,false)
})

test('shadow rejects a reused title, a wrong command, incomplete frames, and incompatible scope',()=>{
  const check=value=>evaluateSampleToFullQualityShadow({
    training:[title(1),title(2)],calibration:[title(3)],validation:[value],floors,
  })
  assert.throws(()=>check({...title(4),titleGroup:'title-1'}),/overlapping/)
  assert.throws(()=>check({...title(1),titleGroup:'copy'}),/overlapping/)
  const wrong=title(4);wrong.capture.reference.rows[0].commandFingerprint=h(77)
  assert.throws(()=>check(wrong),/Missing comparable/)
  const clipped=title(4);clipped.capture.reference.rows[0].outputFrameCount--
  assert.throws(()=>check(clipped),/Missing comparable/)
  const shifted=title(4);shifted.discovery.recommendations[0].qualityWindows[0].startSeconds++
  assert.throws(()=>check(shifted),/Missing comparable/)
  const incompatible=title(4);incompatible.discovery.selectionReceipts[0].measurementVersion++
  assert.throws(()=>check(incompatible),/Incompatible quality shadow/)
})

test('offline runner loads relative evidence paths and returns incomplete for a small cohort',()=>{
  const directory=mkdtempSync(path.join(os.tmpdir(),'optimstream-shadow-contract-'))
  try {
    const groups=[[title(1),title(2)],[title(3)],[title(4)]]
    const manifest={floors}
    ;['training','calibration','validation'].forEach((role,i)=>{
      manifest[role]=groups[i].map(({titleGroup,discovery,capture})=>{
        const a=titleGroup+'-discovery.json',b=titleGroup+'-capture.json'
        writeFileSync(path.join(directory,a),JSON.stringify({report:discovery}))
        writeFileSync(path.join(directory,b),JSON.stringify(capture))
        return {titleGroup,discovery:a,capture:b}
      })
    })
    const input=path.join(directory,'cohort.json')
    writeFileSync(input,JSON.stringify(manifest))
    const result=spawnSync(process.execPath,['scripts/optimization-research.mjs','--evaluate-output-quality-shadow',input],
      {encoding:'utf8',timeout:15_000})
    assert.equal(result.status,2,result.stderr)
    assert.equal(JSON.parse(result.stdout).status,'insufficient-independent-titles')
  } finally {
    rmSync(directory,{recursive:true,force:true})
  }
})
