// Copy geometry only into a new, otherwise cold qualification profile.
import { DatabaseSync } from 'node:sqlite'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { withPolicy } from './optimization-replay.mjs'
import { optimStreamMeasurementKey } from '../src/main/services/transcoding/OptimStreamSourceIdentity.mjs'

const [sourceDatabase,identity,destination,...extra]=process.argv.slice(2)
if(extra.length||!path.isAbsolute(sourceDatabase??'')||!path.isAbsolute(destination??'')||
   !/^[a-f0-9]{64}$/.test(identity??''))
  throw new Error('Expected absolute source database, samplingPlanKey and new absolute profile directory')
const source=new DatabaseSync(sourceDatabase,{readOnly:true})
let plan
try {
  const row=source.prepare('SELECT payload FROM sampling_plans WHERE identity=?').get(identity)
  if(!row)throw new Error('Missing authoritative sampling plan')
  plan=JSON.parse(row.payload)
} finally { source.close() }
if(plan?.version!==1||!plan.contentSampling?.probabilitySampling||!plan.auditPlan?.independent)
  throw new Error('Expected a frozen stratified plan with independent validation')
// Exclusive creation prevents adding evidence to an already seeded or warm profile.
await mkdir(destination)
await mkdir(path.join(destination,'scratch'))
process.env.OPTIMSTREAM_DATA_DIR=destination
process.env.TOTALITY_OPTIMSTREAM_DATA_DIR=destination
const saved=await withPolicy(store=>store.recordSamplingPlan(identity,plan),false,null,false,true)
if(JSON.stringify(saved)!==JSON.stringify(plan))throw new Error('Sampling plan changed during seeding')
console.log(JSON.stringify({samplingPlanKey:identity,planDigest:optimStreamMeasurementKey([saved]),
  windows:saved.windows,auditWindows:saved.auditPlan.windows}))
