export type AiProvider = 'deepseek' | 'local'

export interface AiStatus {
  ready: boolean
  provider: AiProvider
  model: string
  baseHost: string
  message: string
}

export interface AiUploadInfo {
  id: string
  filename: string
  mimeType: string
  kind: 'text' | 'image'
  size: number
  charCount: number
  truncated: boolean
  preview: string
}

export interface AiAnalysisResult {
  residentName: string
  healthScore: number
  healthSummary: string
  issues: string[]
  recommendation: '预约上门检测' | '先按基础方法自查' | '转人工处理'
  recommendationDetail: string
  leadNeed: string
  intent: '高' | '中' | '低'
  nextStep: string
  evidence: string[]
  suggestedScript: string
}

export interface AiAnalysisMeta {
  model: string
  provider: AiProvider
  durationMs: number
  totalTokens: number | null
  analyzedAt: string
  finishReason: string | null
}

export interface AiAnalyzeResponse {
  analysis: AiAnalysisResult
  meta: AiAnalysisMeta
}

export interface AiReport extends AiAnalysisResult {
  fileName: string
  model: string
  provider: AiProvider
  durationMs: number
  totalTokens: number | null
  analyzedAt: string
}

export const AI_MAX_FILE_BYTES = 5 * 1024 * 1024
export const AI_SUPPORTED_EXTENSIONS = [
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.json',
  '.log',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
] as const
export const AI_ACCEPT = AI_SUPPORTED_EXTENSIONS.join(',')

export class AiApiError extends Error {
  code: string
  status: number
  retryable: boolean

  constructor(message: string, code: string, status: number, retryable: boolean) {
    super(message)
    this.name = 'AiApiError'
    this.code = code
    this.status = status
    this.retryable = retryable
  }
}

function responseError(
  status: number,
  body: unknown,
  fallbackMessage: string,
) {
  const error = (body as { error?: { message?: string; code?: string; retryable?: boolean } })
    ?.error
  return new AiApiError(
    error?.message || `${fallbackMessage}（${status}）`,
    error?.code || 'AI_REQUEST_FAILED',
    status,
    error?.retryable ?? (status === 408 || status === 429 || status >= 500),
  )
}

export async function fetchAiStatus(): Promise<AiStatus> {
  let response: Response
  try {
    response = await fetch('/api/ai/status', { cache: 'no-store' })
  } catch {
    throw new AiApiError(
      '无法连接本地 AI 服务，请确认 Web 服务正在运行',
      'AI_PROXY_UNREACHABLE',
      0,
      true,
    )
  }
  let body: unknown = null
  try {
    body = await response.json()
  } catch {}
  if (!response.ok) {
    throw responseError(response.status, body, 'DeepSeek 状态检查失败')
  }
  return body as AiStatus
}

export function uploadAiFile(
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<AiUploadInfo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    let settled = false
    const finish = (callback: () => void) => {
      if (settled) return
      settled = true
      callback()
    }

    xhr.open('POST', `/api/ai/uploads?filename=${encodeURIComponent(file.name)}`)
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream')
    xhr.timeout = 30_000
    xhr.upload.onprogress = (event) => {
      if (!settled && event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(1, event.loaded / event.total))
      }
    }
    xhr.onload = () => {
      let body: unknown = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300 && (body as { upload?: unknown })?.upload) {
        finish(() => resolve((body as { upload: AiUploadInfo }).upload))
        return
      }
      finish(() => reject(responseError(xhr.status, body, '文件上传或解析失败')))
    }
    xhr.onerror = () => {
      finish(() =>
        reject(
          new AiApiError(
            '上传时无法连接本地 AI 服务，请检查网络后重试',
            'AI_PROXY_UNREACHABLE',
            0,
            true,
          ),
        ),
      )
    }
    xhr.ontimeout = () => {
      finish(() =>
        reject(
          new AiApiError(
            '文件上传超时，请重试',
            'UPLOAD_TIMEOUT',
            0,
            true,
          ),
        ),
      )
    }
    xhr.send(file)
  })
}

export async function analyzeAiUpload(uploadId: string): Promise<AiAnalyzeResponse> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 100_000)
  try {
    const response = await fetch('/api/ai/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uploadId }),
      signal: controller.signal,
    })
    let body: unknown = null
    try {
      body = await response.json()
    } catch {}
    if (
      !response.ok ||
      !(body as { analysis?: unknown })?.analysis ||
      !(body as { meta?: unknown })?.meta
    ) {
      throw responseError(response.status, body, 'DeepSeek 分析失败')
    }
    return body as AiAnalyzeResponse
  } catch (error) {
    if (error instanceof AiApiError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiApiError('DeepSeek 分析超时，请重试', 'AI_TIMEOUT', 0, true)
    }
    throw new AiApiError(
      '无法连接 DeepSeek 分析服务，请检查本地服务后重试',
      'AI_PROXY_UNREACHABLE',
      0,
      true,
    )
  } finally {
    window.clearTimeout(timeout)
  }
}
