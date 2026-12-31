// Copy geometry only into a new, otherwise cold qualification profile.
import { DatabaseSync } from 'node:sqlite'
import { mkdir, readFile } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'
import { optimStreamMeasurementKey, optimStreamSourceKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { planMeasuredSampleWindows } from '../src/main/services/transcoding/MeasuredSamplePlan.ts'
import defaults from '../src/main/config/defaults.json' with { type: 'json' }
import { validateFrozenSamplingPlan, resolveFrozenSamplingPlanIdentity, COMPLETED_OUTPUT_VALIDATION_POSITIONS, FINALIST_VALIDATION_POSITIONS } from '../src/main/services/OptimizationFinalistValidation.mjs'

const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)

/** Current v2 comparison plans require the exact previously issued report and
 * an independently pinned full plan digest. The report binds the geometry
 * contract; the digest binds the otherwise randomized ordered reveal plan. */
export function validateQualificationSeedPlan(plan,identity,envelope,expectedDigest){
  if(!validHash(identity))throw new Error('Invalid frozen sampling identity')
  if(envelope===undefined&&expectedDigest===undefined){
    // Explicit historical CLI contract; v2 must never fall back to this path.
    if(plan?.version!==1||!plan.contentSampling?.probabilitySampling||!plan.auditPlan?.independent)
      throw new Error('Version 2 requires an exact source-bound report and expected plan digest')
    return plan
  }
  const report=envelope?.report, sample=report?.samplePlan
  const sourceKey=optimStreamSourceKey(report?.sourceIdentity)
  if(envelope?.protocolVersion!==2||report?.runtimeMeasured!==true||report?.evidenceKind!=='local-file-sample'||
    !validHash(expectedDigest)||!validHash(sourceKey)||!validHash(report.measurementFingerprint)||
    !Number.isSafeInteger(report.measurementVersion)||!sample||sample.samplingPlanKey!==identity||
    !Array.isArray(sample.samplePositions)||!sample.samplePositions.length)
    throw new Error('Invalid source-bound qualification report')
  const {durationMs,samplePositions,sampleDurationSeconds}=sample
  const outputWindows=planMeasuredSampleWindows(durationMs,COMPLETED_OUTPUT_VALIDATION_POSITIONS,defaults.transcoding.sampleDurationSeconds)
  const resolved=resolveFrozenSamplingPlanIdentity({sourceKey,measurementFingerprint:report.measurementFingerprint,
    measurementVersion:report.measurementVersion,durationMs,samplePositions,sampleDurationSeconds,outputWindows},identity)
  if(resolved.version!==2||plan?.version!==resolved.version)throw new Error('Stale or mismatched v2 frozen sampling plan')
  const count=samplePositions.length
  const verified=validateFrozenSamplingPlan(plan,{version:resolved.version,durationSeconds:durationMs/1000,count,poolCount:3*count,
    auditCount:FINALIST_VALIDATION_POSITIONS.length,reservedOutputWindows:outputWindows})
  if(!isDeepStrictEqual(verified.windows,sample.windows)||!isDeepStrictEqual(verified.contentSampling,sample.contentSampling)||
    !isDeepStrictEqual(verified.sourceContent,sample.sourceContent)||!isDeepStrictEqual(verified.auditPlan,report.finalistValidation?.plan)||
    optimStreamMeasurementKey([verified])!==expectedDigest)
    throw new Error('Frozen sampling geometry or digest differs from the qualified report')
  return verified
}

async function main(){
  const [sourceDatabase,identity,destination,reportPath,expectedDigest,...extra]=process.argv.slice(2)
  if(extra.length||!path.isAbsolute(sourceDatabase??'')||!path.isAbsolute(destination??'')||!validHash(identity)||
     ((reportPath!==undefined||expectedDigest!==undefined)&&(!path.isAbsolute(reportPath??'')||!validHash(expectedDigest))))
    throw new Error('Expected absolute source database, samplingPlanKey, new absolute profile directory and (v2) absolute source report plus expected plan digest')
  const source=new DatabaseSync(sourceDatabase,{readOnly:true})
  let plan
  try {
    const row=source.prepare('SELECT payload FROM sampling_plans WHERE identity=?').get(identity)
    if(!row)throw new Error('Missing authoritative sampling plan')
    plan=JSON.parse(row.payload)
  } finally { source.close() }
  const envelope=reportPath===undefined?undefined:JSON.parse(await readFile(reportPath,'utf8'))
  plan=validateQualificationSeedPlan(plan,identity,envelope,expectedDigest)
  // Exclusive creation prevents adding evidence to an already seeded or warm profile.
  await mkdir(destination)
  await mkdir(path.join(destination,'scratch'))
  process.env.OPTIMSTREAM_DATA_DIR=destination
  process.env.TOTALITY_OPTIMSTREAM_DATA_DIR=destination
  const {withPolicy}=await import('./optimization-replay.mjs')
  const saved=await withPolicy(store=>store.recordSamplingPlan(identity,plan),false,null,false,true)
  if(JSON.stringify(saved)!==JSON.stringify(plan))throw new Error('Sampling plan changed during seeding')
  console.log(JSON.stringify({samplingPlanKey:identity,planDigest:optimStreamMeasurementKey([saved]),
    windows:saved.windows,auditWindows:saved.auditPlan.windows}))
}
if(import.meta.main)await main()
