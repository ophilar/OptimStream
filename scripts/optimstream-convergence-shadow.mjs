import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { evaluateJointActionEconomics, jointEconomicStopReceipt } from '../src/main/services/OptimStreamRecommendationSet.mjs'

const fixedAxes = c => ['mean,p5,savings', 'mean,p5,savings,encode-effort'].includes(c?.frozenAxes?.join(',')) &&
  (c.frozenAxes.length === 3 || Number.isFinite(c.effortReference) && c.effortReference > 0)
const independentAudit = audit => audit?.independent === true && audit?.adaptiveExposure !== true &&
  Number.isSafeInteger(audit.plannedBlocks) && audit.plannedBlocks > 0 && audit.completedBlocks === audit.plannedBlocks
const finite = value => Number.isFinite(value) ? value : null

/** Shadow only. This is a projection of one recorded pre-action state; a
 * later audit never retroactively supplies the missing decision-time facts. */
export function shadowConvergenceDecision(event, sourceBytes) {
  const c = event?.continuation
  if (!c) return { state: 'unresolved', reason: 'no-decision-evidence' }
  const recordedBlockers = Array.isArray(c.stoppingBlockers) ? c.stoppingBlockers : []
  const exposure = event.acquisitionScope !== 'unrestricted' ||
    recordedBlockers.includes('quality-discovery') || c.utilityUnits !== 'normalized-recommendation-set-utility'
  const blockers = []
  if (exposure) blockers.push('restricted-or-different-objective')
  if (!fixedAxes(c) || c.projectionMatches !== true) blockers.push('incompatible-anchor')
  if (!['model-estimated-utility', 'calibrated-full-file'].includes(c.utilityBasis)) blockers.push('unknown-bound-basis')
  const domains = Array.isArray(c.domains) ? c.domains : []
  const economics = evaluateJointActionEconomics({ domains, valuation: c.opportunity?.ratePerSecond,
    remainingUtility: c.optimisticRemainingUtility })
  if (!economics.complete) blockers.push(economics.reason)
  const audit = event.shadowAuditState
  const auditComplete = independentAudit(audit)
  const budget = audit?.independent === true && audit?.adaptiveExposure !== true &&
    Number.isSafeInteger(audit.plannedBlocks) && Number.isSafeInteger(audit.completedBlocks) &&
    audit.completedBlocks >= 0 && audit.plannedBlocks > audit.completedBlocks &&
    Number.isFinite(audit.remainingMs) && Number.isFinite(audit.reserveMs) &&
    audit.reserveMs > 0 && audit.remainingMs >= audit.reserveMs
  if (!auditComplete && !budget) blockers.push(
    ['decision-time-panel-binding-unavailable','no-decision-time-independent-audit-plan'].includes(audit?.unavailableReason)
      ? audit.unavailableReason : 'no-decision-time-independent-audit-or-funded-reserve')
  const rawProbe = event.auditAcquisition?.probe
  const probe = Number.isFinite(rawProbe?.gainPerSecond) && Number.isFinite(rawProbe?.costSeconds) && rawProbe.costSeconds > 0
    ? { forecastGainPerSecond:rawProbe.gainPerSecond, forecastCostSeconds:rawProbe.costSeconds,
      opportunityRate:finite(event.auditAcquisition?.opportunityRate) } : null
  const marginalPositive = probe?.opportunityRate !== null && probe?.opportunityRate >= 0 &&
    probe.forecastGainPerSecond > probe.opportunityRate
  const knownPositiveProbe = !!marginalPositive && event.auditAcquisition?.selected?.kind === 'probe'
  if (knownPositiveProbe && !exposure && Number.isFinite(c.optimisticRemainingUtility) &&
      probe.forecastGainPerSecond * probe.forecastCostSeconds > c.optimisticRemainingUtility + Number.EPSILON)
    blockers.push('probe-gain-exceeds-reported-upper-bound')
  const enough = !blockers.length && jointEconomicStopReceipt(economics, sourceBytes)
  return {
    state: enough ? (auditComplete ? 'would-stop' : 'would-yield-to-funded-audit') : knownPositiveProbe ? 'continue' : 'unresolved',
    reason: enough ? economics.reason : knownPositiveProbe ? 'recorded-positive-probe-not-global-evidence' :
      blockers[0] ?? economics.reason,
    blockers, optimisticRemainingUtility: finite(c.optimisticRemainingUtility),
    minimumContinuationCostUtility: finite(economics.minimumCost),
    unresolvedDomains: economics.unresolved ?? [], localProbe: probe,
    domains: domains.map(d=>({kind:d.kind, pending:finite(d.pending), priced:finite(d.priced), complete:d.complete === true})),
    auditAtDecision: auditComplete ? 'complete-independent' : budget ? 'funded-reserve' : 'unknown-or-unfunded',
  }
}

function outputSequenceEvidence(shadows) {
  const counts = { records:0, unpriced:0, valuable:0, nonpositive:0, unresolved:0 }
  for (const row of shadows) {
    if (!['probe-audit-completion','same-state-probe-audit','joint-acquisition-completion'].includes(row.kind))continue
    counts.records++
    const evidence=row.continuation?.objective==='single-verified-output'
      ? row.continuation.actions : row.objective==='single-verified-output' ? row.priced : undefined
    const actions=Array.isArray(evidence) ? evidence.filter(a=>a.kind==='probe'||a.kind==='measurement') : []
    if(!actions.length) { counts.unpriced++; continue }
    if(actions.some(a=>Number.isFinite(a.incrementalNet)&&a.incrementalNet>0))counts.valuable++
    else if(actions.every(a=>Number.isFinite(a.incrementalNet)&&a.incrementalNet<=0))counts.nonpositive++
    else counts.unresolved++
  }
  return counts
}

export function replayConvergenceShadow(report, events) {
  const snapshots=events.filter(e=>e.phase==='acquisition-decision'&&e.continuation)
  const decisions=snapshots.map(e=>shadowConvergenceDecision(e,report.sourceBytes))
  const unrestricted=snapshots.findLastIndex(e=>e.acquisitionScope==='unrestricted')
  const a=report.finalistValidation
  const audited=independentAudit({...a, independent:a?.plan?.independent, adaptiveExposure:report.recommendationPanel?.adaptiveExposure})
  const stopReason=report.catalogueCoverage?.stop ?? null
  const reductions={records:snapshots.length, continue:0, unresolved:0,'would-stop':0,'would-yield-to-funded-audit':0}
  for(const d of decisions)reductions[d.state]++
  return { evidenceKind:'audit-aware-convergence-offline-shadow-v1', changesSearch:false, optimalityCertified:false,
    states:reductions, lastDecision:decisions.at(-1)??shadowConvergenceDecision(), latestUnrestricted:decisions[unrestricted]??null,
    probeToVerifiedOutput:outputSequenceEvidence(report.terminalAuditShadow??[]),
    auditOnlyEvidence:{records:(report.terminalAuditShadow??[]).filter(row=>['joint-audit-reveal','audit-completion'].includes(row.kind)).length,
      unpriced:(report.terminalAuditShadow??[]).filter(row=>['joint-audit-reveal','audit-completion'].includes(row.kind)&&row.measurementPriced!==true).length},
    terminal:{ state:stopReason==='measurement-deadline'?'deadline':report.jointSearchCompletion?.status??'unresolved',
      operationalReason:stopReason, audit:audited?'complete-independent':'incomplete-or-not-attested',
      completedAuditBlocks:a?.completedBlocks??null, plannedAuditBlocks:a?.plannedBlocks??null,
      retainedAuditReserveMs:report.searchTimeline?.finalistReserve?.retainedMs??null, stagingReceipts:report.selectionReceipts?.length??0 },
  }
}

const readJson = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
function readTrace(file) {
  return fs.readFileSync(file,'utf8').split(/\r?\n/).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line))
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const files=process.argv.slice(2)
  if(!files.length||files.length%2)throw Error('Usage: node scripts/optimstream-convergence-shadow.mjs <report.json> <progress.jsonl> [...]')
  const out=[]
  for (let i=0;i<files.length;i+=2) {
    const doc=readJson(files[i]);out.push(replayConvergenceShadow(doc.report??doc,readTrace(files[i+1])))
  }
  console.log(JSON.stringify(out,null,2))
}
