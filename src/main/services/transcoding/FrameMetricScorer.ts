import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { tmpdir } from 'node:os'
import type { MeasurementProcessRunner, SampleWindow } from '../MeasuredOptimizationService'
import { type OptimizationMetricBasis } from '../OptimizationMetricBasis'
import { isHdrVmafV1Model, isNativeVmafModel, isCambiEncoding, integratedCambiReceiptKey, type CambiEncoding } from '../OptimizationMetricContract.mjs'
import { PathUtils } from '../utils/PathUtils'
import { getErrorMessage } from '../utils/errorUtils'
import { FFMPEG_PROGRESS_ARGS, OptimStreamTerminationError } from './OptimStreamMediaProcess'
import { requireFfmpegVideoDecoders } from './FfmpegFilterCapabilities'

export interface VmafScoringOptions {
  model: OptimizationMetricBasis['model']
  preprocessing?: 'format=yuv420p10le'
  scaling?: string
  threads?: 1
  /** Actual pre-scoring distorted/encoded representation, not display dimensions. */
  cambiEncoding?: CambiEncoding
}

export interface FrameMetricRequest {
  binary: string
  distortedPath: string
  referencePath: string
  logPath: string
  expectedFrames: number
  window: SampleWindow
  signal?: AbortSignal
  frameLimit?: number
  distortedStartSeconds?: number
  referenceFilter?: string
  referenceInputArgs: readonly string[]
  metric: VmafScoringOptions
  distortedInputArgs: readonly string[]
  distortedFilter?: string
}

/** Equivalent implementations of the declared VMAF/CAMBI contract only.
 * Other metrics need a separately qualified metric basis, not a score alias.
 * The scorer writes its receipt to the caller-owned logPath; the caller
 * validates frame coverage, values, alignment, quality and publication. */
export interface FrameMetricScorer {
  readonly requiredFilters: readonly string[]
  fingerprint(binary: string, signal?: AbortSignal): Promise<string>
  score(request: FrameMetricRequest): Promise<{ vmafScores: number[]; cambiScores: number[] }>
}

export class FfmpegFrameMetricScorer implements FrameMetricScorer {
  readonly requiredFilters: readonly string[]
  constructor(private readonly runner: MeasurementProcessRunner,
    private readonly filterName: 'libvmaf' | 'vmafx' = 'libvmaf',
    private readonly backend?: 'cuda' | 'sycl' | 'hip' | 'metal' | 'cpu',
    private readonly scorerBinary?: string) {
    this.requiredFilters = scorerBinary ? [] : [filterName]
  }

  async fingerprint(binary: string, signal?: AbortSignal): Promise<string> {
    const executable = this.scorerBinary ?? binary
    const help = await this.runner.run(executable, ['-hide_banner', '-h', `filter=${this.filterName}`], signal)
    if (!this.backend) return help
    // FFmpeg's help exits zero even when the requested filter does not exist.
    if (!/^Filter vmafx\b/m.test(help)) throw new Error('Selected FFmpeg does not provide the VMAFx filter')
    const version = await this.runner.run(executable, ['-version'], signal)
    if (!/^ffmpeg version\b/m.test(version)) throw new Error('Cannot identify the selected VMAFx FFmpeg build')
    const diskIdentity = async (file: string) => {
      const info = await fs.stat(file, { bigint: true })
      return { file, bytes: String(info.size), modifiedNs: String(info.mtimeNs) }
    }
    const identity = this.scorerBinary ? await diskIdentity(executable) : undefined
    // The private Windows bundle ships the VMAFx engine alongside FFmpeg.
    const engine = identity && process.platform === 'win32'
      ? await diskIdentity(path.join(path.dirname(executable), 'vmafx-1.dll')).catch(error => {
          if (error?.code !== 'ENOENT') throw error
          return undefined
        })
      : undefined
    return JSON.stringify({ backend: this.backend, version, help, identity, engine })
  }

  async requireVideoDecoders(binary: string, required: readonly string[], signal?: AbortSignal): Promise<void> {
    const listing = await this.runner.run(this.scorerBinary ?? binary, ['-hide_banner', '-decoders'], signal)
    requireFfmpegVideoDecoders(listing, required)
  }

  async score(request: FrameMetricRequest) {
    return (await this.scoreMany([request]))[0]
  }

  /** One scoring pipeline, partitioned into the resource owner's admitted
   * batch size. Every request is scored; an execution error propagates. */
  async scorePartitioned(requests: readonly FrameMetricRequest[], capacity: 1 | 2) {
    if (!requests.length || (capacity !== 1 && capacity !== 2)) throw new Error('Invalid frame scoring batch')
    const results: Awaited<ReturnType<FfmpegFrameMetricScorer['scoreMany']>> = []
    for (let index = 0; index < requests.length; index += capacity)
      results.push(...await this.scoreMany(requests.slice(index, index + capacity)))
    return results
  }

  /** Shared decode experiment. Split native decoded frames before each
   * branch's existing trim, filter, scaling and metric chain. Keep separate
   * libvmaf instances and receipts; never pool primary and structural scores. */
  async scoreMany(requests: readonly FrameMetricRequest[]) {
    if (!requests.length) throw new Error('At least one metric request is required')
    if(requests.some(({metric})=>isNativeVmafModel(metric.model)&&!isCambiEncoding(metric.cambiEncoding)))
      throw new Error('Native VMAF requires verified CAMBI encoded dimensions and bit depth')
    const { binary, distortedPath, referencePath, window, signal, distortedStartSeconds,
      referenceInputArgs, distortedInputArgs } = requests[0]
    const inputScope = (request: FrameMetricRequest) => JSON.stringify([
      request.binary, request.distortedPath, request.referencePath, request.window,
      request.distortedStartSeconds, request.referenceInputArgs, request.distortedInputArgs,
    ])
    const scope = inputScope(requests[0])
    const absoluteLogPaths = requests.map(request => path.resolve(request.logPath))
    if (requests.some(request => inputScope(request) !== scope || request.signal !== signal) ||
        new Set(absoluteLogPaths).size !== requests.length ||
        absoluteLogPaths.some(file => path.dirname(file) !== path.dirname(absoluteLogPaths[0]))) {
      throw new Error('Shared frame scoring requires identical input scope, lifetime and distinct logs in one directory')
    }
    // Preserve the Windows short-path rule for every receipt.
    const metricDirectory = process.platform === 'win32' && absoluteLogPaths.some(file => file.length >= 260)
      ? await fs.mkdtemp(path.join(tmpdir(), 'ttl-vmaf-')) : undefined
    const metricLogPaths = absoluteLogPaths.map((file, i) => metricDirectory ? path.join(metricDirectory, requests.length === 1 ? 'score.json' : 'score-' + i + '.json') : file)
    const shared = requests.length > 1
    const labels = (prefix: string) => requests.map((_, i) => '[' + prefix + i + ']').join('')
    const splits = shared ? ['[0:v]split=' + requests.length + labels('di'), '[1:v]split=' + requests.length + labels('ri')] : []
    const graphs = requests.map(({ frameLimit, referenceFilter, distortedFilter, metric }, i) => {
      const escapedPath = path.basename(metricLogPaths[i]).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "'\\\\''")
      const prefix = 'trim=duration=' + window.durationSeconds + ',setpts=PTS-STARTPTS,'
      const limit = frameLimit === undefined ? '' : 'trim=end_frame=' + frameLimit + ','
      const normalize = metric.preprocessing ? metric.preprocessing + ',' : ''
      const scaling = metric.scaling ? metric.scaling + ',' : ''
      const branch = (input: string, filter: string | undefined, output: string) =>
        input + prefix + (filter ? filter + ',' : '') + scaling + normalize + limit + 'settb=AVTB,setpts=N[' + output + ']'
      const d = shared ? 'd' + i : 'd', r = shared ? 'r' + i : 'r'
      const native=isNativeVmafModel(metric.model)
      const encoded=metric.cambiEncoding
      const overrides=native&&encoded?`\\:cambi.enc_width=${encoded.width}\\:cambi.enc_height=${encoded.height}\\:cambi.enc_bitdepth=${encoded.bitDepth}`:''
      const model = native||this.filterName==='vmafx'
        ? `model='version=${metric.model}\\:name=vmaf${overrides}'${this.backend ? `:backend=${this.backend}` : ''}`
        : `model=version=${metric.model}`
      // Native v1 already registers CAMBI with its model-specific options.
      // A standalone CAMBI would measure a different quantity and waste work.
      const feature = native ? '' : (this.filterName === 'vmafx' ? ':feature=cambi' : ':feature=name=cambi')
      const workerOptions = metric.threads ? (this.filterName === 'vmafx' ? ':threads=' + metric.threads : ':n_threads=' + metric.threads) : ''
      return [branch(shared ? '[di' + i + ']' : '[0:v]', distortedFilter, d),
        branch(shared ? '[ri' + i + ']' : '[1:v]', referenceFilter, r),
        '[' + d + '][' + r + ']' + this.filterName + '=' + model + workerOptions + ':shortest=1:repeatlast=0' +
          feature + ":log_fmt=json:log_path='" + escapedPath + "'" + (shared ? '[score' + i + ']' : '')].join(';')
    })
    const graph = [...splits, ...graphs].join(';')
    const maps = shared ? requests.flatMap((_, i) => ['-map', '[score' + i + ']']) : []
    let terminationUnconfirmed = false
    try {
      if (process.platform === 'win32' && metricLogPaths.some(file => file.length >= 260)) throw new Error('FFmpeg metric log requires a shorter Windows temporary directory')
      await this.runner.run(this.scorerBinary ?? binary, [
        ...FFMPEG_PROGRESS_ARGS, '-v', 'error', ...distortedInputArgs,
        ...(distortedStartSeconds === undefined ? [] : ['-ss', String(distortedStartSeconds)]),
        '-i', PathUtils.sanitizeAbsolutePath(distortedPath),
        ...referenceInputArgs,
        '-ss', String(window.startSeconds), '-i', PathUtils.sanitizeAbsolutePath(referencePath),
        '-filter_complex', graph, ...maps, '-fps_mode', 'passthrough', '-an', '-sn', '-f', 'null', '-',
      ], signal, path.dirname(metricLogPaths[0]), undefined, 'ffmpeg')
      if (metricDirectory) for (const [i, file] of metricLogPaths.entries()) await fs.copyFile(file, absoluteLogPaths[i])
    } catch (error) {
      terminationUnconfirmed = error instanceof OptimStreamTerminationError
      if (terminationUnconfirmed) throw error
      signal?.throwIfAborted()
      if (requests.some(request => isHdrVmafV1Model(request.metric.model)) && /source colorimetry|model (?:could not|cannot|can.t) be loaded|could not load.*model|zimg.*(?:disabled|not enabled|not built)/i.test(getErrorMessage(error))) {
        throw new Error('HDR VMAF is unavailable in this FFmpeg/libvmaf build. It needs the native HDR model, zimg, and per-frame colorimetry forwarding; no SDR fallback was used.', { cause: error })
      }
      throw error
    } finally {
      if (metricDirectory && !terminationUnconfirmed) {
        for (const file of metricLogPaths) await fs.rm(file, { force: true })
        await fs.rmdir(metricDirectory)
      }
    }
    // Scoring is already complete; retain only the result vectors while reading
    // one full receipt at a time instead of overlapping full JSON buffers.
    const results: { vmafScores: number[]; cambiScores: number[] }[] = []
    for (const [i, { metric }] of requests.entries()) {
      const log = JSON.parse(await fs.readFile(absoluteLogPaths[i], 'utf8')) as {
        pooled_metrics: Record<string, { mean: number }>
        frames: Array<{ metrics: Record<string, number> }>
        backend_used?: string
        feature_backends?: Array<{ extractor?: string; backend?: string }>
      }
      if (this.filterName === 'vmafx' && this.backend &&
          (log.backend_used !== this.backend || !Array.isArray(log.feature_backends) || !log.feature_backends.length ||
           log.feature_backends.some(feature => !feature?.extractor || feature.backend !== this.backend))) {
        throw new Error(`VMAFx backend receipt did not prove exclusive ${this.backend} execution`)
      }
      const integratedKey=isNativeVmafModel(metric.model)?integratedCambiReceiptKey(Object.keys(log.pooled_metrics),metric.cambiEncoding):'cambi'
      if(!integratedKey)throw new Error('Native VMAF receipt did not prove exact encoded CAMBI options')
      if (isNativeVmafModel(metric.model) && this.backend && log.feature_backends?.filter(feature=>/^cambi(?:_|$)/.test(feature.extractor??'')).length!==1)
        throw new Error('Native backend receipt must contain exactly one integrated CAMBI extractor')
      const banding = integratedKey
      if ( !Number.isFinite(log.pooled_metrics.vmaf?.mean) || !Number.isFinite(log.pooled_metrics[banding]?.mean)) {
        throw new Error('VMAF/CAMBI measurements are incomplete')
      }
      if (!Array.isArray(log.frames)) throw new Error('VMAF frame receipt is malformed')
      const vmafScores = new Array<number>(log.frames.length), cambiScores = new Array<number>(log.frames.length)
      for (let index = 0; index < log.frames.length; index++) {
        const metrics = log.frames[index].metrics
        vmafScores[index] = metrics.vmaf
        cambiScores[index] = metrics[banding]
      }
      results.push({ vmafScores, cambiScores })
    }
    return results
  }
}

/** VMAFx scorer with an explicitly selected backend. It fails when the
 * requested filter or backend is unavailable and never falls back silently. */
export class VmafxFrameMetricScorer extends FfmpegFrameMetricScorer {
  constructor(runner: MeasurementProcessRunner, backend: 'cuda' | 'sycl' | 'hip' | 'metal' | 'cpu', scorerBinary?: string) {
    super(runner, 'vmafx', backend, scorerBinary)
  }
}
