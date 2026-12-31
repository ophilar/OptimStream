import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateQualificationSeedPlan } from './seed-qualification-plan.mjs'
import { optimStreamMeasurementKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'
import { planMeasuredSampleWindows } from '../src/main/services/transcoding/MeasuredSamplePlan.ts'
import defaults from '../src/main/config/defaults.json' with { type: 'json' }
import { resolveFrozenSamplingPlanIdentity, freezeSamplingRevealOrder, COMPLETED_OUTPUT_VALIDATION_POSITIONS } from '../src/main/services/OptimizationFinalistValidation.mjs'

const durationMs=1000000,samplePositions=[.1,.5,.9],sampleDurationSeconds=1
const outputWindows=planMeasuredSampleWindows(durationMs,COMPLETED_OUTPUT_VALIDATION_POSITIONS,defaults.transcoding.sampleDurationSeconds)
const sourceKey='a'.repeat(64),measurementFingerprint='b'.repeat(64),measurementVersion=39
const identity=resolveFrozenSamplingPlanIdentity({sourceKey,measurementFingerprint,measurementVersion,durationMs,samplePositions,sampleDurationSeconds,outputWindows}).key
const pool=[10,50,90,270,310,350,600,650,700].map(startSeconds=>({startSeconds,durationSeconds:1}))
const strata=[[0,1,2],[3,4,5],[6,7,8]].map(members=>({members,selected:members[0],medoid:members[1],inclusionProbability:1/3}))
const legacy={version:1,windows:strata.map(s=>pool[s.selected]),auditPlan:{independent:true,overlaps:[],positions:[.25,.65,.75],windows:[240,550,740].map(startSeconds=>({startSeconds,durationSeconds:1}))},sourceContent:{version:1,contract:'fixture',values:[.1,.2,.3,.4,.5,.6]},contentSampling:{candidateWindows:pool,strata,probabilitySampling:true,featureVersion:1,inferenceTarget:'declared-finite-panel'}}
const plan=freezeSamplingRevealOrder(legacy,{durationSeconds:1000,count:3,poolCount:9,auditCount:3,reservedOutputWindows:outputWindows},()=>0,'before-initial-scoring')
const digest=optimStreamMeasurementKey([plan])
const envelope={protocolVersion:2,report:{runtimeMeasured:true,evidenceKind:'local-file-sample',sourceIdentity:{kind:'filesystem-v1',key:sourceKey},measurementFingerprint,measurementVersion,samplePlan:{samplingPlanKey:identity,durationMs,samplePositions,sampleDurationSeconds,windows:plan.windows,contentSampling:plan.contentSampling,sourceContent:plan.sourceContent},finalistValidation:{plan:plan.auditPlan}}}

test('v2 qualification seeding retains the exact canonical independently validated geometry',()=>{
  assert.strictEqual(validateQualificationSeedPlan(plan,identity,envelope,digest),plan)
  assert.strictEqual(validateQualificationSeedPlan(legacy,resolveFrozenSamplingPlanIdentity({sourceKey,measurementFingerprint,measurementVersion,durationMs,samplePositions,sampleDurationSeconds,outputWindows}).legacyKey),legacy) // explicit historical v1 invocation
})
test('v2 qualification seeding rejects missing provenance, stale identity/version, altered geometry and digest',()=>{
  assert.throws(()=>validateQualificationSeedPlan(plan,identity),/requires an exact source-bound report/)
  assert.throws(()=>validateQualificationSeedPlan(plan,identity,envelope,'c'.repeat(64)),/geometry or digest differs/)
  const stale=structuredClone(envelope);stale.report.samplePlan.samplingPlanKey='d'.repeat(64)
  assert.throws(()=>validateQualificationSeedPlan(plan,'d'.repeat(64),stale,digest),/Stale selection sampling plan identity/)
  assert.throws(()=>validateQualificationSeedPlan(legacy,identity,envelope,digest),/Stale or mismatched/)
  const corrupted=structuredClone(plan);corrupted.contentSampling.strata[0].revealOrder=[0,0,2]
  assert.throws(()=>validateQualificationSeedPlan(corrupted,identity,envelope,digest),/Invalid frozen content sampling plan/)
  const altered=structuredClone(plan);altered.contentSampling.strata[0].revealOrder=[0,1,2]
  assert.notDeepEqual(altered,plan)
  assert.throws(()=>validateQualificationSeedPlan(altered,identity,envelope,digest),/geometry or digest differs/)
  const reportChanged=structuredClone(envelope);reportChanged.report.finalistValidation.plan.windows[0].startSeconds+=1
  assert.throws(()=>validateQualificationSeedPlan(plan,identity,reportChanged,digest),/geometry or digest differs/)
})
