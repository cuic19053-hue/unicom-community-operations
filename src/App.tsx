import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  DragEvent,
  FormEvent,
  ReactNode,
} from 'react'
import {
  chatSteps,
  demands,
  impactData,
  initialLeads,
  initialLogs,
  statusMeta,
  strategies,
} from './data'
import type {
  AuditEntry,
  ChatOption,
  ChatStep,
  Demand,
  DemandId,
  Lead,
  LeadStatus,
  Strategy,
  StrategyId,
  View,
} from './data'
import { BrandMark, Icon } from './icons'
import type { IconName } from './icons'
import {
  AI_ACCEPT,
  AI_MAX_FILE_BYTES,
  AI_SUPPORTED_EXTENSIONS,
  AiApiError,
  analyzeAiUpload,
  fetchAiStatus,
  uploadAiFile,
} from './ai'
import type {
  AiAnalyzeResponse,
  AiReport,
  AiStatus,
  AiUploadInfo,
} from './ai'

type CopyKind = keyof Strategy['copies']
type CopyDrafts = Record<StrategyId, Record<CopyKind, string>>
type ResidentScenario = 'health' | 'complaint'
type RoleView = '区域运营' | '营业员' | '服务主管'
type ScenarioId = 'conservative' | 'base' | 'positive'
type AgentStepStatus =
  | 'completed'
  | 'waiting'
  | 'blocked'
  | 'transferred'
  | 'failed'

interface ProjectedMetrics {
  reach: number
  consultations: number
  leads: number
  bookings: number
  deals: number
  budget: number
  costPerLead: number
}

interface DemoEvents {
  consultations: number
  leads: number
  bookings: number
  deals: number
}

interface AiReportRecord {
  id: string
  report: AiReport
  outcome: 'lead' | 'transferred' | 'internal'
  leadId?: string
  createdAt: string
}

interface AgentStep {
  id: string
  title: string
  trigger: string
  tool: string
  inputs: string
  rule: string
  output: string
  confidence: string
  status: AgentStepStatus
  actor: string
  time: string
  humanConfirmed: boolean
}

interface BottleneckInsight {
  id: 'consultations' | 'leads' | 'bookings' | 'deals'
  label: string
  headline: string
  explanation: string
  action: string
  nextRound: string
  nextRoundDetail: string
  metric: string
}

interface PersistedDemoState {
  version: 2
  view: View
  selectedDemandId: DemandId
  selectedStrategy: StrategyId
  scenario: ScenarioId
  copyTab: CopyKind
  copyDrafts: CopyDrafts
  published: boolean
  campaignOpened: boolean
  sandboxTouched: boolean
  leads: Lead[]
  activeLeadId: string
  logs: AuditEntry[]
  consent: ConsentState
  role: RoleView
  residentScenario: ResidentScenario
  chatMessages: ChatMessage[]
  chatStepIndex: number
  answers: Array<ChatOption & { stepId: ChatStep['id'] }>
  showFinal: boolean
  chatDraft: string
  booked: boolean
  nextRoundAccepted: boolean
  agentSteps: AgentStep[]
  ignoredLeadIds: string[]
  demoEvents: DemoEvents
  aiReports: AiReportRecord[]
}

interface ChatMessage {
  id: string
  sender: 'service' | 'resident'
  text: string
}

interface ToastState {
  id: number
  text: string
}

interface ConsentState {
  service: boolean
  marketing: boolean
}

interface LiveEvent {
  text: string
  meta: string
  time: string
}

type CapabilityId = 'graph' | 'sandbox' | 'orchestration'

const STORAGE_KEY = 'unicom-community-operations-demo-v2'

const scenarioConfig: Record<
  ScenarioId,
  { label: string; helper: string; factor: number }
> = {
  conservative: { label: '保守', helper: '下游转化按基准的 82% 测算', factor: 0.82 },
  base: { label: '基准', helper: '使用当前策略的基础测算参数', factor: 1 },
  positive: { label: '积极', helper: '下游转化按基准的 116% 测算', factor: 1.16 },
}

const strategyConsultations: Record<StrategyId, number> = {
  'health-check': 236,
  'speed-experience': 168,
  'bill-care': 102,
}

const strategyDealRates: Record<StrategyId, number> = {
  'health-check': 0.56,
  'speed-experience': 0.52,
  'bill-care': 0.47,
}

const initialAgentSteps: AgentStep[] = [
  {
    id: 'agent-demand',
    title: '整理社区需求证据',
    trigger: '读取已授权居民反馈',
    tool: '需求分析 / 主题聚类',
    inputs: '1,284 条授权服务记录与主动咨询',
    rule: '按需求主题聚合，并比较近 7 日反馈变化',
    output: '晚间网络卡顿占 34%，较上周上升 12.4%',
    confidence: '依据完整 / 92%',
    status: 'completed',
    actor: '规则模拟引擎',
    time: '09:12',
    humanConfirmed: false,
  },
  {
    id: 'agent-boundary',
    title: '检查人工与授权边界',
    trigger: '生成对外活动建议前',
    tool: '授权与规则检查',
    inputs: '服务分析授权 / 营销触达授权 / 人工确认规则',
    rule: '对外发布必须先取得营销授权，并由运营人员确认',
    output: '允许进入经营测算，发布动作保持待确认',
    confidence: '规则校验通过',
    status: 'completed',
    actor: '规则模拟引擎',
    time: '09:13',
    humanConfirmed: false,
  },
]

function projectStrategy(strategy: Strategy, scenario: ScenarioId): ProjectedMetrics {
  const factor = scenarioConfig[scenario].factor
  const consultations = Math.max(
    1,
    Math.round(strategyConsultations[strategy.id] * factor),
  )
  const leads = Math.max(1, Math.round(strategy.metrics.leads * factor))
  const bookings = Math.max(0, Math.round(strategy.metrics.booking * factor))
  const deals = Math.max(
    0,
    Math.round(bookings * strategyDealRates[strategy.id]),
  )
  const budget = Math.round(strategy.metrics.cost * strategy.metrics.leads)

  return {
    reach: strategy.metrics.reach,
    consultations,
    leads,
    bookings,
    deals,
    budget,
    costPerLead: budget / leads,
  }
}

function getBottleneck(metrics: ProjectedMetrics): BottleneckInsight {
  const rates = {
    consultations: metrics.consultations / Math.max(metrics.reach, 1),
    leads: metrics.leads / Math.max(metrics.consultations, 1),
    bookings: metrics.bookings / Math.max(metrics.leads, 1),
    deals: metrics.deals / Math.max(metrics.bookings, 1),
  }
  const benchmarks = {
    consultations: 0.22,
    leads: 0.5,
    bookings: 0.6,
    deals: 0.7,
  }
  const stage = (
    Object.keys(rates) as Array<keyof typeof rates>
  ).reduce((largest, key) =>
    benchmarks[key] - rates[key] > benchmarks[largest] - rates[largest]
      ? key
      : largest,
  )

  if (stage === 'consultations') {
    return {
      id: stage,
      label: '活动咨询',
      headline: '活动入口的咨询转化，是下一轮要补的地方。',
      explanation: `当前咨询率为 ${(rates.consultations * 100).toFixed(1)}%，低于本次演示采用的 22% 经营参考线。`,
      action: '把居民最常提到的“晚间卡顿”放进活动标题首屏，并减少泛化套餐表述。',
      nextRound: '先讲问题，再给入口',
      nextRoundDetail: '活动标题突出晚间网络卡顿，首屏直接说明免费体检范围。',
      metric: `咨询率 ${(rates.consultations * 100).toFixed(1)}%`,
    }
  }
  if (stage === 'leads') {
    return {
      id: stage,
      label: '有效线索',
      headline: '咨询后的需求确认，还可以更准确。',
      explanation: `当前有效线索率为 ${(rates.leads * 100).toFixed(1)}%，需要减少无关问答并保留居民原始表达。`,
      action: '在体检中增加卡顿时段和覆盖位置确认，把原始回答作为需求证据。',
      nextRound: '体检时先确认关键场景',
      nextRoundDetail: '补充卡顿时段、设备数量和覆盖位置，减少只有泛咨询的线索。',
      metric: `有效线索率 ${(rates.leads * 100).toFixed(1)}%`,
    }
  }
  if (stage === 'bookings') {
    return {
      id: stage,
      label: '预约检测',
      headline: '预约环节，是下一轮要补的地方。',
      explanation: `当前预约转化率为 ${(rates.bookings * 100).toFixed(1)}%，居民主要顾虑集中在是否收费和上门后是否会被推销。`,
      action: '把“免费检测，检测后再谈方案”放在报告首屏，资费解释后移。',
      nextRound: '先检测，后方案',
      nextRoundDetail: '首屏明确免费检测范围和人工确认边界，淡化套餐名称。',
      metric: `预约转化率 ${(rates.bookings * 100).toFixed(1)}%`,
    }
  }
  return {
    id: stage,
    label: '办理结果',
    headline: '预约后的办理跟进，还有提升空间。',
    explanation: `当前办理转化率为 ${(rates.deals * 100).toFixed(1)}%，需要及时确认装维结果和居民异议。`,
    action: '把预约后的提醒、装维反馈和居民确认放入同一条跟进记录。',
    nextRound: '把预约后的每一步跟上',
    nextRoundDetail: '在预约后自动提醒营业员确认装维任务，并记录居民最终选择。',
    metric: `办理转化率 ${(rates.deals * 100).toFixed(1)}%`,
  }
}

function createInitialDemoState(): PersistedDemoState {
  return {
    version: 2,
    view: 'overview',
    selectedDemandId: 'latency',
    selectedStrategy: 'health-check',
    scenario: 'base',
    copyTab: 'community',
    copyDrafts: createCopyDrafts(),
    published: false,
    campaignOpened: false,
    sandboxTouched: false,
    leads: initialLeads,
    activeLeadId: 'lead-zhao',
    logs: initialLogs,
    consent: { service: true, marketing: true },
    role: '区域运营',
    residentScenario: 'health',
    chatMessages: initialChatMessages,
    chatStepIndex: 0,
    answers: [],
    showFinal: false,
    chatDraft: '',
    booked: false,
    nextRoundAccepted: false,
    agentSteps: initialAgentSteps,
    ignoredLeadIds: [],
    demoEvents: { consultations: 0, leads: 0, bookings: 0, deals: 0 },
    aiReports: [],
  }
}

function loadDemoState(): PersistedDemoState {
  if (typeof window === 'undefined') return createInitialDemoState()
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialDemoState()
    const parsed = JSON.parse(raw) as Partial<PersistedDemoState>
    if (
      parsed.version !== 2 ||
      !Array.isArray(parsed.leads) ||
      !Array.isArray(parsed.logs) ||
      !Array.isArray(parsed.agentSteps) ||
      !parsed.copyDrafts
    ) {
      return createInitialDemoState()
    }
    return { ...createInitialDemoState(), ...parsed }
  } catch {
    return createInitialDemoState()
  }
}

const capabilities: Array<{
  id: CapabilityId
  label: string
  eyebrow: string
  title: string
  detail: string
  metric: string
  metricLabel: string
  flow: string[]
}> = [
  {
    id: 'graph',
    label: '社区资源',
    eyebrow: '居民、商户和活动',
    title: '查清楚社区里谁在服务谁',
    detail: '按楼栋查看居民反馈、合作商户和已开展活动，方便决定下一步联系谁、做什么活动。',
    metric: '12',
    metricLabel: '家合作商户',
    flow: ['居民反馈', '合作商户', '活动安排'],
  },
  {
    id: 'sandbox',
    label: '活动预估',
    eyebrow: '发布前测算',
    title: '发布前先看预计能带来多少咨询',
    detail: '填写活动周期、渠道和合作商户后，查看预计触达、咨询、预约和单条线索成本。',
    metric: '236',
    metricLabel: '次预计咨询',
    flow: ['活动参数', '预计结果', '发布活动'],
  },
  {
    id: 'orchestration',
    label: '触达安排',
    eyebrow: '居民联系计划',
    title: '把消息发到合适的居民手里',
    detail: '按楼栋、问题和时间安排企微消息、社群发布和营业员联系，减少重复触达。',
    metric: '19:30',
    metricLabel: '建议开始时间',
    flow: ['选择居民', '安排时间', '发送消息'],
  },
]

const navItems: Array<{ id: View; label: string; icon: IconName }> = [
  { id: 'overview', label: '获客总览', icon: 'home' },
  { id: 'campaign', label: '活动获客', icon: 'calendar' },
  { id: 'resident', label: '居民触达', icon: 'chat' },
  { id: 'leads', label: '客户跟进', icon: 'pipeline' },
  { id: 'impact', label: '效果复盘', icon: 'chart' },
]

const viewLabels: Record<View, string> = {
  overview: '获客总览',
  campaign: '活动获客',
  resident: '居民触达',
  leads: '客户跟进',
  impact: '效果复盘',
}

const copyTabs: Array<{ id: CopyKind; label: string }> = [
  { id: 'community', label: '社群首发' },
  { id: 'moments', label: '朋友圈' },
  { id: 'sales', label: '营业员话术' },
]

const initialChatMessages: ChatMessage[] = [
  {
    id: 'm-0',
    sender: 'resident',
    text: '晚上八点后刷视频总卡，孩子上网课也不稳定。',
  },
]

const complaintMessages: ChatMessage[] = [
  {
    id: 'c-0',
    sender: 'resident',
    text: '这个月话费为什么多扣了？我要求马上处理，别再给我推荐任何业务了。',
  },
  {
    id: 'c-1',
    sender: 'service',
    text: '已停止业务推荐。我会保留您的问题摘要，并将费用争议与服务诉求转交服务主管优先处理。',
  },
]

const roleDescriptions: Record<RoleView, string> = {
  区域运营: '可见社区级需求汇总与活动方案，不直接查看完整联系方式。',
  营业员: '仅可见分配给自己的线索摘要与脱敏字段。',
  服务主管: '可接管投诉、隐私与低置信度会话，并查看完整操作留痕。',
}

function createCopyDrafts(): CopyDrafts {
  return Object.fromEntries(
    strategies.map((strategy) => [strategy.id, { ...strategy.copies }]),
  ) as CopyDrafts
}

function formatNumber(value: number) {
  return value.toLocaleString('zh-CN')
}

function nowTime() {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function PageIntro({
  context,
  title,
  titleId,
  description,
  aside,
}: {
  context: string
  title: string
  titleId: string
  description: string
  aside?: ReactNode
}) {
  return (
    <header className="page-intro">
      <div className="intro-context">
        <span className="intro-rule" />
        {context}
      </div>
      <div className="intro-main">
        <div>
          <h1 id={titleId}>{title}</h1>
          <p>{description}</p>
        </div>
        {aside && <div className="intro-aside">{aside}</div>}
      </div>
    </header>
  )
}

function Sidebar({
  view,
  onNavigate,
  onOpenCompliance,
  newLeadCount,
}: {
  view: View
  onNavigate: (view: View) => void
  onOpenCompliance: () => void
  newLeadCount: number
}) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark size={38} />
        <div className="brand-copy">
          <strong>联通社区获客中台</strong>
          <span>社区场景运营 / 郑州联通</span>
        </div>
      </div>

      <div className="community-card">
        <div className="community-card-top">
          <span>经营社区</span>
          <span className="live-label">
            <i />
            服务中
          </span>
        </div>
        <strong>金色港湾社区</strong>
        <span>金水区 / 未来路街道</span>
      </div>

      <nav className="side-nav" aria-label="主导航">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${view === item.id ? 'active' : ''}`}
            onClick={() => onNavigate(item.id)}
            aria-current={view === item.id ? 'page' : undefined}
          >
            <Icon name={item.icon} size={19} />
            <span>{item.label}</span>
            {item.id === 'leads' && newLeadCount > 0 && (
              <em className="nav-badge">{newLeadCount}</em>
            )}
          </button>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button
          type="button"
          className="compliance-link"
          onClick={onOpenCompliance}
        >
          <span className="compliance-icon">
            <Icon name="shield" size={18} />
          </span>
          <span>
            <strong>权限与记录</strong>
            <small>授权 / 脱敏 / 留痕</small>
          </span>
          <span className="online-dot" aria-hidden="true" />
        </button>
        <div className="operator-card">
          <span className="operator-avatar">林</span>
          <span>
            <strong>林冉</strong>
            <small>区域运营</small>
          </span>
        </div>
      </div>
    </aside>
  )
}

function Topbar({
  view,
  onReset,
  onOpenCompliance,
  onOpenAgent,
  agentStepCount,
  currentTime,
}: {
  view: View
  onReset: () => void
  onOpenCompliance: () => void
  onOpenAgent: () => void
  agentStepCount: number
  currentTime: string
}) {
  return (
    <header className="topbar">
      <div className="crumbs" aria-label="当前位置">
        <span>社区获客</span>
        <i>/</i>
        <span>金色港湾社区</span>
        <i>/</i>
        <strong>{viewLabels[view]}</strong>
      </div>
      <div className="topbar-actions">
        <span className="demo-pill">
          <i />
          演示模式 / 模拟数据
        </span>
        <span className="agent-online desktop-only">
          <i />
          更新时间 {currentTime}
        </span>
        <button
          type="button"
          className="icon-button"
          onClick={onReset}
          aria-label="重置样例"
          title="重置样例"
        >
          <Icon name="reset" size={17} />
          <span className="desktop-only">重置样例</span>
        </button>
        <button
          type="button"
          className="icon-button agent-top-button"
          onClick={onOpenAgent}
          aria-label="打开 Agent 执行轨迹"
        >
          <Icon name="bolt" size={17} />
          <span className="desktop-only">Agent 轨迹</span>
          <em className="agent-button-count">{agentStepCount}</em>
        </button>
        <button
          type="button"
          className="icon-button compliance-top-button"
          onClick={onOpenCompliance}
          aria-label="打开合规与审计"
        >
          <Icon name="shield" size={17} />
          <span className="desktop-only">合规</span>
        </button>
      </div>
    </header>
  )
}

const guideSteps: Array<{
  label: string
  helper: string
  view: View
}> = [
  { label: '发现需求', helper: '看居民证据', view: 'overview' },
  { label: '经营沙盘', helper: '比较策略情景', view: 'campaign' },
  { label: '确认发布', helper: '人工确认边界', view: 'campaign' },
  { label: '居民体检', helper: '形成有效线索', view: 'resident' },
  { label: '跟进复盘', helper: '结果驱动下一轮', view: 'impact' },
]

function DemoGuide({
  completion,
  onNavigate,
}: {
  completion: boolean[]
  onNavigate: (view: View) => void
}) {
  const [open, setOpen] = useState(true)
  const current = completion.findIndex((done) => !done)
  const activeIndex = current === -1 ? guideSteps.length - 1 : current

  return (
    <section className={`demo-guide ${open ? 'open' : 'collapsed'}`}>
      <button
        type="button"
        className="guide-toggle"
        onClick={() => setOpen((previous) => !previous)}
        aria-expanded={open}
      >
        <span className="guide-toggle-mark">
          <Icon name="info" size={15} />
        </span>
        <span>
          <strong>5 分钟演示路径</strong>
          <small>
            {completion.every(Boolean)
              ? '主流程已完成，可以继续自由体验'
              : `当前 ${activeIndex + 1} / ${guideSteps.length} / ${guideSteps[activeIndex].helper}`}
          </small>
        </span>
        <Icon name="chevron" size={15} />
      </button>
      {open && (
        <ol className="guide-steps">
          {guideSteps.map((step, index) => {
            const done = completion[index]
            const active = index === activeIndex
            return (
              <li key={step.label} className={done ? 'done' : active ? 'active' : ''}>
                <button type="button" onClick={() => onNavigate(step.view)}>
                  <span className="guide-step-index">
                    {done ? <Icon name="check" size={11} /> : index + 1}
                  </span>
                  <span>
                    <strong>{step.label}</strong>
                    <small>{step.helper}</small>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      <span className="guide-sim-note">演示数据 / 规则模拟</span>
    </section>
  )
}

const liveEvents: LiveEvent[] = [
  { text: '张女士完成家庭网络体检', meta: '3 号楼 / 待跟进', time: '刚刚' },
  { text: '恒安家电维修确认加入体检周', meta: '合作商户 / 联营活动', time: '1 分钟前' },
  { text: '晚间卡顿反馈新增 6 条', meta: '居民反馈 / 近 14 天', time: '3 分钟前' },
]

function OverviewPage({
  selectedDemand,
  onSelectDemand,
  onOpenCampaign,
  liveEvent,
  strategy,
  metrics,
  published,
  guideCompletion,
}: {
  selectedDemand: Demand
  onSelectDemand: (id: DemandId) => void
  onOpenCampaign: () => void
  liveEvent: LiveEvent
  strategy: Strategy
  metrics: ProjectedMetrics
  published: boolean
  guideCompletion: boolean[]
}) {
  const currentStep = guideCompletion.findIndex((done) => !done)
  const activeGuideStep =
    currentStep === -1 ? guideSteps.length - 1 : currentStep

  return (
    <section className="page overview-page" aria-labelledby="overview-title">
      <header className="page-intro overview-intro">
        <div className="intro-context">
          <span className="intro-rule" />
          金水区 / 未来路街道
        </div>
        <div className="intro-main">
          <div>
            <h1 id="overview-title">金色港湾社区</h1>
            <p>围绕居民需求，持续获取有效客户。</p>
          </div>
        </div>
      </header>

      <section className="live-strip" aria-live="polite">
        <span className="live-strip-label"><i />最近更新</span>
        <strong key={liveEvent.text}>{liveEvent.text}</strong>
        <span>{liveEvent.meta}</span>
        <time>{liveEvent.time}</time>
      </section>

      <section className="operating-brief" aria-label="社区获客概览">
        <div className="brief-focus">
          <span className="brief-label">本周获客主题</span>
          <div className="brief-focus-main">
            <i style={{ background: 'var(--red)' }} aria-hidden="true" />
            <strong>{strategy.activityName}</strong>
            <em>{published ? '已发布' : '沙盘预测'}</em>
          </div>
          <p>
            {strategy.tagline} / 先测算经营策略，再由人工确认发布
          </p>
        </div>
        <div className="brief-stat">
          <span className="brief-label">触达居民</span>
          <strong>{formatNumber(metrics.reach)}</strong>
          <small>户</small>
        </div>
        <div className="brief-stat">
          <span className="brief-label">预计咨询</span>
          <strong className="red-number">{formatNumber(metrics.consultations)}</strong>
          <small>次</small>
        </div>
        <div className="brief-stat brief-state">
          <span className="brief-label">预计线索</span>
          <strong>{formatNumber(metrics.leads)}</strong>
          <small><i aria-hidden="true" />有效客户</small>
        </div>
      </section>

      <div className="overview-grid">
        <section className="panel feedback-panel" aria-labelledby="feedback-title">
          <div className="panel-head">
            <div>
              <h2 id="feedback-title">居民反馈</h2>
              <p>近 14 天 / 1,284 条服务记录</p>
            </div>
              <span className="panel-action">用于活动选题</span>
          </div>

          <div className="feedback-list" role="list">
            {demands.map((demand) => {
              const selected = selectedDemand.id === demand.id
              return (
                <button
                  key={demand.id}
                  type="button"
                  className={`feedback-row ${selected ? 'selected' : ''}`}
                  onClick={() => onSelectDemand(demand.id)}
                  aria-pressed={selected}
                >
                  <span className="feedback-share">{demand.share}%</span>
                  <span className="feedback-copy">
                    <strong>{demand.label}</strong>
                    <span>{demand.evidence[0].text}</span>
                    <small>{demand.evidence[0].meta}</small>
                  </span>
                  <em className={demand.delta < 0 ? 'down' : ''}>
                    {demand.delta > 0 ? '+' : ''}{demand.delta}%
                  </em>
                </button>
              )
            })}
          </div>
        </section>

        <aside className="overview-side">
          <section
            key={selectedDemand.id}
            className="panel signal-panel"
            aria-live="polite"
            aria-labelledby="signal-title"
          >
            <div className="signal-meta">
              <span className="signal-share">{selectedDemand.share}% 的反馈</span>
              <span
                className={`signal-trend ${selectedDemand.delta < 0 ? 'down' : ''}`}
              >
                {selectedDemand.delta > 0 ? '↑' : '↓'}{' '}
                {Math.abs(selectedDemand.delta)}% 较上周
              </span>
            </div>
            <h2 id="signal-title">{selectedDemand.label}</h2>
            <p className="signal-summary">{selectedDemand.summary}</p>
            <div className="evidence-list">
              {selectedDemand.evidence.slice(0, 2).map((item) => (
                <div className="evidence-row" key={item.text}>
                  <span className="quote-mark">“</span>
                  <div>
                    <p>{item.text}</p>
                    <span>{item.meta}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="signal-action">
              <Icon name="arrow" size={15} />
              <span>联动活动：{strategy.activityName}</span>
            </div>
          </section>

          <section className="panel trace-panel" aria-labelledby="trace-title">
            <div className="panel-head compact">
              <div>
                <h2 id="trace-title">获客进度</h2>
              </div>
              <span className="trace-live">
                {guideCompletion.every(Boolean)
                  ? '闭环已完成'
                  : `进行中 ${activeGuideStep + 1} / ${guideSteps.length}`}
              </span>
            </div>
            <ol className="trace-list">
              {guideSteps.map((step, index) => (
                <li
                  key={step.label}
                  className={
                    guideCompletion[index]
                      ? 'done'
                      : index === activeGuideStep
                        ? 'active'
                        : 'queued'
                  }
                >
                  <span className="trace-node">
                    {guideCompletion[index] && <Icon name="check" size={11} />}
                    {index === activeGuideStep && <Icon name="clock" size={11} />}
                  </span>
                  <span>{step.label}</span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      <section className="recommendation-ribbon">
        <div className="ribbon-copy">
          <span className="ribbon-kicker">
            <Icon name="calendar" size={14} />
            本周获客活动
          </span>
          <h2>{strategy.activityName}</h2>
          <p>
            {strategy.description}
          </p>
        </div>
        <div className="ribbon-facts">
          <div>
            <span>居民入口</span>
            <strong>{strategy.channels[0]}</strong>
          </div>
          <div>
            <span>合作商户</span>
            <strong>{strategy.partner.split('、').length} 家</strong>
          </div>
          <div>
            <span>目标咨询</span>
            <strong>{formatNumber(metrics.consultations)} 次</strong>
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={onOpenCampaign}>
          查看获客活动
          <Icon name="arrow" size={17} />
        </button>
      </section>

      <CapabilityPanel />
    </section>
  )
}

function CapabilityPanel() {
  const [activeId, setActiveId] = useState<CapabilityId>('graph')
  const active = capabilities.find((item) => item.id === activeId) ?? capabilities[0]

  return (
    <section className="capability-panel" aria-labelledby="capability-title">
      <div className="capability-head">
        <div>
          <span className="capability-kicker">联通社区获客中台 / 运营工具</span>
          <h2 id="capability-title">把活动前后的工作放在一起。</h2>
        </div>
        <span className="capability-status"><i />后续接入</span>
      </div>
      <div className="capability-body">
        <div className="capability-tabs" role="tablist" aria-label="获客能力">
          {capabilities.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeId === item.id}
              className={activeId === item.id ? 'active' : ''}
              onClick={() => setActiveId(item.id)}
            >
              <span>{item.label}</span>
              <small>{item.eyebrow}</small>
            </button>
          ))}
        </div>
        <article className="capability-detail" key={active.id}>
          <div className="capability-detail-top">
            <span>{active.eyebrow}</span>
            <strong>{active.metric}</strong>
            <small>{active.metricLabel}</small>
          </div>
          <h3>{active.title}</h3>
          <p>{active.detail}</p>
          <div className="capability-flow" aria-label="能力流程">
            {active.flow.map((item, index) => (
              <span key={item}>
                {item}
                {index < active.flow.length - 1 && <i>→</i>}
              </span>
            ))}
          </div>
        </article>
      </div>
    </section>
  )
}

function CampaignPage({
  strategy,
  selectedId,
  drafts,
  copyTab,
  published,
  canPublish,
  scenario,
  onSelectScenario,
  onSelectStrategy,
  onSelectCopyTab,
  onUpdateCopy,
  onCopy,
  onOpenPublish,
  onGoResident,
}: {
  strategy: Strategy
  selectedId: StrategyId
  drafts: CopyDrafts
  copyTab: CopyKind
  published: boolean
  canPublish: boolean
  scenario: ScenarioId
  onSelectScenario: (scenario: ScenarioId) => void
  onSelectStrategy: (id: StrategyId) => void
  onSelectCopyTab: (tab: CopyKind) => void
  onUpdateCopy: (value: string) => void
  onCopy: (value: string) => void
  onOpenPublish: () => void
  onGoResident: () => void
}) {
  const strategyIndex = strategies.findIndex((item) => item.id === selectedId) + 1
  const currentCopy = drafts[selectedId][copyTab]
  const projections = Object.fromEntries(
    strategies.map((item) => [item.id, projectStrategy(item, scenario)]),
  ) as Record<StrategyId, ProjectedMetrics>
  const recommendation = strategies.reduce((best, item) =>
    projections[item.id].leads > projections[best.id].leads ? item : best,
  )
  const publishBlocked = !canPublish

  return (
    <section className="page campaign-page" aria-labelledby="campaign-title">
      <PageIntro
        context="活动获客"
        title="把居民需求变成获客入口。"
        titleId="campaign-title"
        description="确认活动内容、合作商户和居民入口后发布。"
        aside={
          <div
            className={`state-banner ${
              published && canPublish ? 'success' : 'pending'
            }`}
          >
            <span className="state-dot" />
            <div>
              <small>当前状态</small>
              <strong>
                {published
                  ? canPublish
                    ? '已发布 / 居民入口已开'
                    : '已发布 / 触达已暂停'
                  : '未发布 / 等待确认'}
              </strong>
            </div>
          </div>
        }
      />

      <section className="panel sandbox-panel" aria-labelledby="sandbox-title">
        <div className="sandbox-head">
          <div>
            <span className="sandbox-kicker">发布前经营测算</span>
            <h2 id="sandbox-title">先比较三种做法，再决定把资源放在哪里。</h2>
            <p>
              仅改变咨询后的转化比例；活动触达与总投入保持基准值。结果为规则模拟。
            </p>
          </div>
          <div className="scenario-tabs" role="tablist" aria-label="经营情景">
            {(Object.keys(scenarioConfig) as ScenarioId[]).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={scenario === id}
                className={scenario === id ? 'active' : ''}
                disabled={published}
                onClick={() => onSelectScenario(id)}
              >
                {scenarioConfig[id].label}
              </button>
            ))}
          </div>
        </div>
        <p className="scenario-helper">
          {scenarioConfig[scenario].helper} / 每一步均可回溯到居民证据和人工确认。
          {published && ' 活动已发布，本轮策略与情景已锁定。'}
        </p>
        <div className="sandbox-grid">
          {strategies.map((item) => {
            const projected = projections[item.id]
            const active = selectedId === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`sandbox-option ${active ? 'active' : ''}`}
                disabled={published}
                onClick={() => onSelectStrategy(item.id)}
                aria-pressed={active}
              >
                <div className="sandbox-option-head">
                  <span className="strategy-radio" aria-hidden="true" />
                  <div>
                    <strong>{item.name}</strong>
                    <small>{item.kicker}</small>
                  </div>
                  {item.id === recommendation.id && (
                    <span className="sandbox-best">线索优先</span>
                  )}
                </div>
                <div className="sandbox-metrics">
                  <div>
                    <span>有效线索</span>
                    <strong>{projected.leads}</strong>
                  </div>
                  <div>
                    <span>预约检测</span>
                    <strong>{projected.bookings}</strong>
                  </div>
                  <div>
                    <span>单线索成本</span>
                    <strong>¥{projected.costPerLead.toFixed(1)}</strong>
                  </div>
                </div>
                <div className="sandbox-option-foot">
                  <span>预计咨询 {projected.consultations}</span>
                  <span>风险 {item.risk}</span>
                  <span>{active ? '当前选择' : '选择此策略'}</span>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <div className="campaign-grid">
        <article className="brief-sheet">
          <div className="sheet-stamp">{published ? '已发布' : '待发布'}</div>
          <div className="sheet-top">
            <span className="tag tag-red">{strategy.kicker}</span>
            <span className="sheet-index">
              方案 {strategyIndex} / {strategies.length}
            </span>
          </div>
          <h2>{strategy.title}</h2>
          <p className="sheet-lede">{strategy.description}</p>

          <dl className="brief-facts">
            <div>
              <dt>活动名称</dt>
              <dd>{strategy.activityName}</dd>
            </div>
            <div>
              <dt>目标人群</dt>
              <dd>{strategy.audience}</dd>
            </div>
            <div>
              <dt>活动周期</dt>
              <dd>{strategy.period}</dd>
            </div>
            <div>
              <dt>触达渠道</dt>
              <dd>{strategy.channels.join(' / ')}</dd>
            </div>
            <div>
              <dt>合作商户</dt>
              <dd>{strategy.partner}</dd>
            </div>
          </dl>

          <div className="copy-workbench">
            <div className="copy-toolbar">
              <div className="copy-tabs" role="tablist" aria-label="活动文案类型">
                {copyTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={copyTab === tab.id}
                    className={copyTab === tab.id ? 'active' : ''}
                    onClick={() => onSelectCopyTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="copy-button"
                onClick={() => onCopy(currentCopy)}
              >
                <Icon name="copy" size={15} />
                复制文案
              </button>
            </div>
            <textarea
              key={`${selectedId}-${copyTab}`}
              value={currentCopy}
              onChange={(event) => onUpdateCopy(event.target.value)}
              aria-label={`${copyTabs.find((tab) => tab.id === copyTab)?.label}文案`}
              spellCheck={false}
              rows={7}
            />
          </div>
        </article>

        <aside className="campaign-side">
          <section className="panel strategy-panel" aria-labelledby="strategy-title">
            <div className="panel-head compact">
              <div>
                <h2 id="strategy-title">当前发布测算</h2>
                <p>
                  {scenarioConfig[scenario].label}情景 / 7 天模拟
                </p>
              </div>
              <span className="sim-chip">规则模拟</span>
            </div>
            <div className="selected-projection">
              <div className="selected-projection-title">
                <span>{strategy.kicker}</span>
                <strong>{strategy.name}</strong>
                <p>{strategy.tagline}</p>
              </div>
              <dl>
                <div>
                  <dt>预计线索</dt>
                  <dd>{projections[selectedId].leads}</dd>
                </div>
                <div>
                  <dt>预约检测</dt>
                  <dd>{projections[selectedId].bookings}</dd>
                </div>
                <div>
                  <dt>预计办理</dt>
                  <dd>{projections[selectedId].deals}</dd>
                </div>
                <div>
                  <dt>总投入</dt>
                  <dd>¥{formatNumber(projections[selectedId].budget)}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="panel checked-panel" aria-labelledby="checked-title">
            <div className="panel-head compact">
              <div>
                <h2 id="checked-title">规则核验</h2>
              </div>
              <span className="verified-mark">
                <Icon name="shield" size={14} />
                12 项规则通过
              </span>
            </div>
            <ul className="rule-list">
              {strategy.rules.map((rule) => (
                <li key={rule}>
                  <span>
                    <Icon name="check" size={12} />
                  </span>
                  {rule}
                </li>
              ))}
            </ul>
          </section>

          <section
            className={`publish-panel ${published && canPublish ? 'published' : ''} ${
              publishBlocked ? 'blocked' : ''
            }`}
          >
            <div>
              <span className="publish-kicker">
                {publishBlocked
                  ? '授权边界'
                  : published
                    ? '活动已上线'
                    : '最后一步'}
              </span>
              <h3>
                {publishBlocked
                  ? '营销触达已暂停。'
                  : published
                    ? '居民入口已经开启。'
                    : '确认内容后再发布。'}
              </h3>
              <p>
                {publishBlocked
                  ? '草稿和历史活动记录已保留。请先在「权限与记录」中恢复营销触达授权，再继续对外动作。'
                  : published
                    ? '下一步查看居民会话，跟进张女士的体检结果。'
                    : '发布后，居民可以从活动入口完成体检并预约上门。操作人和时间会写入记录。'}
              </p>
            </div>
            {published && canPublish ? (
              <button type="button" className="btn btn-light" onClick={onGoResident}>
                查看居民会话
                <Icon name="arrow" size={17} />
              </button>
            ) : publishBlocked ? (
              <button type="button" className="btn btn-primary" disabled>
                等待恢复营销授权
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onOpenPublish}
              >
                确认并发布
                <Icon name="arrow" size={17} />
              </button>
            )}
          </section>
        </aside>
      </div>
    </section>
  )
}

function ResidentPage({
  scenario,
  published,
  serviceAvailable,
  messages,
  isTyping,
  stepIndex,
  answers,
  showFinal,
  healthScore,
  draft,
  booked,
  onScenarioChange,
  onAnswer,
  onDraftChange,
  onSend,
  onBook,
  onGoLeads,
  onOpenCompliance,
  onOpenAiAnalysis,
}: {
  scenario: ResidentScenario
  published: boolean
  serviceAvailable: boolean
  messages: ChatMessage[]
  isTyping: boolean
  stepIndex: number
  answers: Array<ChatOption & { stepId: ChatStep['id'] }>
  showFinal: boolean
  healthScore: number
  draft: string
  booked: boolean
  onScenarioChange: (scenario: ResidentScenario) => void
  onAnswer: (answer: ChatOption, step: ChatStep) => void
  onDraftChange: (value: string) => void
  onSend: () => void
  onBook: () => void
  onGoLeads: () => void
  onOpenCompliance: () => void
  onOpenAiAnalysis: () => void
}) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const currentStep = stepIndex < chatSteps.length ? chatSteps[stepIndex] : undefined
  const progress = Math.min(answers.length, chatSteps.length)
  const circumference = 301.6
  const dashOffset = circumference * (1 - healthScore / 100)
  const tone = healthScore >= 78 ? 'good' : healthScore >= 65 ? 'watch' : 'alert'
  const healthLabel =
    healthScore >= 78 ? '状态良好' : healthScore >= 65 ? '需要关注' : '需要处理'

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTo({
        top: bodyRef.current.scrollHeight,
        behavior: 'smooth',
      })
    }
  }, [messages, isTyping, scenario])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSend()
  }

  return (
    <section className="page resident-page" aria-labelledby="resident-title">
      <PageIntro
        context="居民会话"
        title={scenario === 'health' ? '先把居民的问题处理好。' : '有投诉，先转人工处理。'}
        titleId="resident-title"
        description={
          scenario === 'health'
            ? '完成家庭网络体检，获取结果并预约上门服务。'
            : '出现投诉或费用争议时，停止业务推荐并转人工。'
        }
        aside={
          <div className="resident-tools">
            <div className="scenario-switch" role="group" aria-label="演示场景">
              <button
                type="button"
                className={scenario === 'health' ? 'active' : ''}
                onClick={() => onScenarioChange('health')}
              >
                张女士 / 网络体检
              </button>
              <button
                type="button"
                className={scenario === 'complaint' ? 'active complaint' : ''}
                onClick={() => onScenarioChange('complaint')}
              >
                费用争议 / 投诉
              </button>
            </div>
            <button
              type="button"
              className="btn btn-dark ai-open-button"
              aria-haspopup="dialog"
              onClick={onOpenAiAnalysis}
            >
              <Icon name="upload" size={15} />
              上传资料 · AI 分析
            </button>
          </div>
        }
      />

      {scenario === 'health' ? (
        <div className="resident-grid">
          <section className="chat-panel" aria-label="居民会话">
            <div className="chat-head">
              <div className="resident-identity">
                <span className="resident-avatar">张</span>
                <div>
                  <strong>张女士</strong>
                  <span>金色港湾 / 3 号楼 / 已授权服务记录</span>
                </div>
              </div>
              <span className={`service-state ${serviceAvailable ? 'live' : 'draft'}`}>
                <i />
                {serviceAvailable
                  ? '活动服务中'
                  : published
                    ? '营销触达已暂停'
                    : '草稿预览 / 尚未发布'}
              </span>
            </div>

            <div className="chat-body" ref={bodyRef} aria-live="polite">
              <div className="chat-day">今天 09:42</div>
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`message-row ${message.sender === 'resident' ? 'resident' : 'service'}`}
                >
                  {message.sender === 'service' && (
                    <span className="message-service-mark">
                      <Icon name="chat" size={15} />
                    </span>
                  )}
                  <div className="message-bubble">{message.text}</div>
                </div>
              ))}
              {isTyping && (
                <div className="message-row service">
                  <span className="message-service-mark">
                    <Icon name="chat" size={15} />
                  </span>
                  <div className="message-bubble typing-bubble" aria-label="正在回复">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              )}
              {showFinal && !isTyping && (
                <div className="chat-complete-note">
                  <span>
                    <Icon name="check" size={13} />
                  </span>
                  家庭网络体检已完成，报告已同步到右侧
                </div>
              )}
            </div>

            <div className="chat-compose">
              {currentStep && !showFinal && (
                <div className="quick-replies" aria-label="可选回答">
                  {currentStep.options.map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      disabled={isTyping || !serviceAvailable}
                      onClick={() => onAnswer(option, currentStep)}
                    >
                      <span>{option.label}</span>
                      <small>{option.detail}</small>
                    </button>
                  ))}
                  {stepIndex === 0 && (
                    <button
                      type="button"
                      className="complaint-shortcut"
                      disabled={isTyping || !serviceAvailable}
                      onClick={() => onScenarioChange('complaint')}
                    >
                      我要投诉
                    </button>
                  )}
                </div>
              )}
              <form className="message-form" onSubmit={handleSubmit}>
                <input
                  value={draft}
                  onChange={(event) => onDraftChange(event.target.value)}
                  disabled={isTyping || showFinal || !serviceAvailable}
                  placeholder={
                    showFinal
                      ? '体检已完成，可在右侧预约上门检测'
                      : !serviceAvailable
                        ? published
                          ? '营销触达已暂停，请先恢复授权'
                          : '请先由运营人员确认发布活动'
                      : currentStep
                        ? '也可以直接说说家里的情况…'
                        : '请稍候…'
                  }
                  aria-label="输入居民消息"
                />
                <button
                  type="submit"
                  className="send-button"
                  disabled={
                    isTyping || showFinal || !draft.trim() || !serviceAvailable
                  }
                  aria-label="发送消息"
                >
                  <Icon name="send" size={17} />
                </button>
              </form>
            </div>
          </section>

          <aside className="report-panel" aria-labelledby="report-title">
            <div className="report-head">
              <div>
                <span className="section-kicker">
                  <Icon name="wifi" size={15} />
                  体检结果
                </span>
                <h2 id="report-title">家庭网络健康报告</h2>
              </div>
              <span className="report-progress">{progress} / 3</span>
            </div>

            <div className={`score-block ${tone} ${progress === 0 ? 'empty' : ''}`}>
              <div className="score-ring">
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle className="score-track" cx="60" cy="60" r="48" />
                  <circle
                    className="score-value"
                    cx="60"
                    cy="60"
                    r="48"
                    strokeDasharray={circumference}
                    strokeDashoffset={progress === 0 ? circumference : dashOffset}
                  />
                </svg>
                <div className="score-number">
                  <strong>{progress === 0 ? '—' : healthScore}</strong>
                  <span>{progress === 0 ? '待评估' : healthLabel}</span>
                </div>
              </div>
              <div className="score-copy">
                <span>健康评分 / 满分 100</span>
                <p>
                  {progress === 0
                    ? '根据网络使用情况、设备年限与覆盖位置综合判断。'
                    : progress < 3
                      ? '正在补充信息，评分会随回答实时更新。'
                      : healthScore < 65
                        ? '晚间多设备并发与穿墙衰减叠加，可以安排上门检测。'
                        : healthScore < 78
                          ? '存在一定体验问题，可以先按基础方法自查。'
                          : '整体网络状态良好，暂无明显高风险项。'}
                </p>
              </div>
            </div>

            <div className="findings-block">
              <div className="findings-title">
                <span>居民提到的情况</span>
                <span>{answers.length} 项</span>
              </div>
              <ul className="finding-list">
                {chatSteps.map((step, index) => {
                  const answer = answers.find((item) => item.stepId === step.id)
                  const placeholder = ['联网设备数量', '路由器使用年限', '主要卡顿位置'][index]
                  return (
                    <li key={step.id} className={answer ? 'revealed' : ''}>
                      <span className="finding-status">
                        {answer ? (
                          <Icon name="check" size={12} />
                        ) : (
                          <span className="waiting-dot" />
                        )}
                      </span>
                      <div>
                        <strong>{answer ? answer.finding : `待补充：${placeholder}`}</strong>
                        {answer && <small>居民回答：{answer.label}</small>}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>

            <div className={`recommendation-card ${showFinal ? 'ready' : ''}`}>
              <div className="recommendation-title">
                <span className="rec-icon">
                  <Icon name="clipboard" size={17} />
                </span>
                <div>
                  <small>处理方式</small>
                  <strong>
                    {showFinal
                      ? healthScore < 78
                        ? '预约一次上门检测'
                        : '先按基础方法自查'
                      : '完成问答后显示处理方式'}
                  </strong>
                </div>
              </div>
              <p>
                {showFinal
                  ? healthScore < 78
                    ? '优先检查路由器制式与卧室覆盖，检测后再确认是否需要全屋 Wi-Fi 或提速服务。'
                    : '暂不需要上门。可先重启路由器、调整摆放位置，观察晚间使用情况。'
                  : '不急着推荐业务，先把问题问清楚。'}
              </p>
            </div>

            {booked ? (
              <div className="booking-success" aria-live="polite">
                <span className="booking-check">
                  <Icon name="check" size={18} />
                </span>
                <div>
                  <small>预约已记录 / L-0417</small>
                  <strong>已分配给营业员李珂跟进</strong>
                </div>
                <button type="button" className="btn btn-dark" onClick={onGoLeads}>
                  查看线索
                  <Icon name="arrow" size={16} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary report-cta"
                disabled={!showFinal || !serviceAvailable}
                onClick={onBook}
              >
                {showFinal
                  ? healthScore < 78
                    ? '预约上门检测'
                    : '预约上门复测'
                  : `还需完成 ${chatSteps.length - progress} 个问题`}
                <Icon name="arrow" size={17} />
              </button>
            )}
            <p className="report-disclaimer">
              本报告用于基础排查与服务预约，不构成故障结论，最终以装维现场检测为准。
            </p>
          </aside>
        </div>
      ) : (
        <div className="resident-grid complaint-grid">
          <section className="chat-panel" aria-label="投诉会话">
            <div className="chat-head">
              <div className="resident-identity">
                <span className="resident-avatar complaint-avatar">王</span>
                <div>
                  <strong>王先生</strong>
                  <span>金色港湾 / 8 号楼 / 授权服务会话</span>
                </div>
              </div>
              <span className="service-state risk">
                <i />
                费用争议 / 投诉
              </span>
            </div>
            <div className="chat-body">
              <div className="chat-day">今天 09:47</div>
              {complaintMessages.map((message) => (
                <div
                  key={message.id}
                  className={`message-row ${message.sender === 'resident' ? 'resident' : 'service'}`}
                >
                  {message.sender === 'service' && (
                    <span className="message-service-mark warning">
                      <Icon name="shield" size={15} />
                    </span>
                  )}
                  <div className="message-bubble">{message.text}</div>
                </div>
              ))}
              <div className="risk-stop-marker">
                <span />
                已暂停业务推荐
                <span />
              </div>
            </div>
            <div className="complaint-foot">
              <Icon name="shield" size={16} />
              <span>已停止营销，也不会创建线索。</span>
              <button type="button" onClick={() => onScenarioChange('health')}>
                返回网络体检
              </button>
            </div>
          </section>

          <aside className="report-panel complaint-report" aria-labelledby="risk-title">
            <div className="report-head">
              <div>
                <span className="section-kicker risk">
                  <Icon name="alert" size={15} />
                  已转人工
                </span>
                <h2 id="risk-title">服务转交记录</h2>
              </div>
              <span className="risk-badge">已暂停推荐</span>
            </div>
            <div className="risk-hero">
              <span className="risk-stamp">
                <Icon name="shield" size={28} />
              </span>
              <div>
                  <small>需要人工处理</small>
                <strong>负面情绪 + 费用争议 + 明确拒绝营销</strong>
                <p>
                  已暂停业务推荐，费用争议交给服务主管处理。
                </p>
              </div>
            </div>
            <ol className="risk-actions">
              <li>
                <span>
                  <Icon name="check" size={12} />
                </span>
                <div>
                  <strong>后续业务推荐已暂停</strong>
                  <small>营销授权标记不会覆盖用户本次明确拒绝</small>
                </div>
              </li>
              <li>
                <span>
                  <Icon name="check" size={12} />
                </span>
                <div>
                  <strong>已转交服务主管 王敏</strong>
                  <small>优先处理费用争议与账单核对</small>
                </div>
              </li>
              <li>
                <span>
                  <Icon name="check" size={12} />
                </span>
                <div>
                  <strong>仅保留必要会话摘要</strong>
                  <small>联系方式保持脱敏，不创建营销线索</small>
                </div>
              </li>
            </ol>
            <div className="risk-audit-note">
              <Icon name="info" size={15} />
              <span>投诉、授权和人工接管动作已写入服务记录。</span>
            </div>
            <div className="risk-buttons">
              <button
                type="button"
                className="btn btn-outline"
                onClick={onOpenCompliance}
              >
                <Icon name="shield" size={16} />
                查看审计留痕
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onScenarioChange('health')}
              >
                返回网络体检
                <Icon name="arrow" size={16} />
              </button>
            </div>
          </aside>
        </div>
      )}
    </section>
  )
}

const stageOrder: Array<{ id: LeadStatus; label: string; helper: string }> = [
  { id: 'new', label: '新咨询', helper: '等待首次联系' },
  { id: 'following', label: '待跟进', helper: '已联系，等待安排' },
  { id: 'scheduled', label: '已预约', helper: '进入服务日程' },
  { id: 'completed', label: '已办理', helper: '进入结果复盘' },
]

function LeadsPage({
  leads,
  activeLead,
  marketingAllowed,
  ignoredLeadIds,
  onSelectLead,
  onAdvanceLead,
  onDismissSuggestion,
  onCopyScript,
  onReviewLead,
}: {
  leads: Lead[]
  activeLead: Lead
  marketingAllowed: boolean
  ignoredLeadIds: string[]
  onSelectLead: (id: string) => void
  onAdvanceLead: (lead: Lead) => void
  onDismissSuggestion: (lead: Lead) => void
  onCopyScript: (script: string) => void
  onReviewLead: (lead: Lead) => void
}) {
  const newCount = leads.filter((lead) => lead.status === 'new').length
  const primaryLabel =
    activeLead.status === 'new'
      ? '确认跟进'
      : activeLead.status === 'following'
        ? '标记已预约'
        : activeLead.status === 'scheduled'
          ? '标记已办理'
          : '已完成办理'
  const suggestion = {
    new: {
      title: '今天完成首次联系，先确认卡顿时段与授权范围',
      reason:
        '线索来自居民主动表达，需求证据完整；先核对场景，再决定是否建议上门检测。',
      action: '确认跟进',
    },
    following: {
      title: '确认上门检测时间，并再次说明免费范围和人工边界',
      reason:
        '居民已进入待跟进阶段，当前最影响预约的是对费用和上门后推销的顾虑。',
      action: '登记预约为已预约',
    },
    scheduled: {
      title: '核对预约时间与装维任务，服务完成后记录办理结果',
      reason:
        '预约已进入服务日程；营业员确认结果后，办理数才会进入效果复盘。',
      action: '确认办理',
    },
    completed: {
      title: '本次服务已完成，保留结果和居民选择用于复盘',
      reason:
        '办理结果已经进入漏斗，不再重复触达；下一轮策略将据此调整。',
      action: '查看复盘',
    },
  }[activeLead.status]
  const blockedByConsent =
    !marketingAllowed &&
    (activeLead.status === 'new' || activeLead.status === 'following')
  const suggestionIgnored = ignoredLeadIds.includes(activeLead.id)

  return (
    <section className="page leads-page" aria-labelledby="leads-title">
      <PageIntro
        context="客户跟进"
        title="把每一个咨询跟到办理。"
        titleId="leads-title"
        description="处理咨询、预约和办理记录，及时跟进每一位有效客户。"
        aside={
          <div className="leads-summary-inline">
            <div>
              <small>当前客户</small>
              <strong>{leads.length}</strong>
            </div>
            <i />
            <div>
              <small>待首次联系</small>
              <strong className="red-number">{newCount}</strong>
            </div>
          </div>
        }
      />

      <div className="leads-grid">
        <section className="pipeline-board" aria-label="客户跟进看板">
          {stageOrder.map((stage) => {
            const columnLeads = leads.filter((lead) => lead.status === stage.id)
            return (
              <div className="pipeline-col" key={stage.id}>
                <header className="column-head">
                  <div>
                    <span
                      className="stage-dot"
                      style={{ background: statusMeta[stage.id].color }}
                    />
                    <h2>{stage.label}</h2>
                    <span className="column-count">{columnLeads.length}</span>
                  </div>
                  <p>{stage.helper}</p>
                </header>
                <div className="column-cards">
                  {columnLeads.map((lead) => (
                    <button
                      key={lead.id}
                      type="button"
                      className={`lead-card ${activeLead.id === lead.id ? 'active' : ''}`}
                      onClick={() => onSelectLead(lead.id)}
                      aria-pressed={activeLead.id === lead.id}
                    >
                      {lead.status === 'new' && (
                        <span className="ai-new-tag">
                          {lead.aiReport ? 'AI 体检' : '新咨询'}
                        </span>
                      )}
                      <div className="lead-card-top">
                        <div className="lead-person">
                          <span className="mini-avatar">{lead.initial}</span>
                          <strong>{lead.name}</strong>
                        </div>
                        <span className={`intent-chip ${lead.score === '高' ? 'high' : ''}`}>
                          {lead.score}意向
                        </span>
                      </div>
                      <p className="lead-need">{lead.need}</p>
                      <div className="lead-card-meta">
                        <span>{lead.source}</span>
                        <span>{lead.time}</span>
                      </div>
                      <div className="lead-assignee">
                        <span className="assignee-dot">{lead.assignee.slice(0, 1)}</span>
                        <span>{lead.assignee}</span>
                        <Icon name="arrow" size={13} />
                      </div>
                    </button>
                  ))}
                  {columnLeads.length === 0 && (
                    <div className="empty-column">
                      <span>暂无</span>
                      <small>等待新的确认动作</small>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </section>

        <aside className="panel lead-detail" aria-labelledby="lead-detail-title">
          <div className="detail-head">
            <div className="detail-person">
              <span className="detail-avatar">{activeLead.initial}</span>
              <div>
                <div className="detail-name-row">
                  <h2 id="lead-detail-title">{activeLead.name}</h2>
                  <span
                    className="status-pill"
                    style={{
                      color: statusMeta[activeLead.status].color,
                      borderColor: `${statusMeta[activeLead.status].color}44`,
                      background: `${statusMeta[activeLead.status].color}0D`,
                    }}
                  >
                    <i style={{ background: statusMeta[activeLead.status].color }} />
                    {statusMeta[activeLead.status].label}
                  </span>
                </div>
                <p>
                  {activeLead.source} / {activeLead.time} / 负责人 {activeLead.assignee}
                </p>
              </div>
            </div>
          </div>

          {activeLead.aiReport && (
            <section className="ai-lead-report" aria-label="AI 体检报告摘要">
              <div className="ai-lead-report-head">
                <span>
                  <Icon name="sparkles" size={13} />
                  AI 体检报告
                </span>
                <strong>{activeLead.aiReport.healthScore} 分</strong>
              </div>
              <p>{activeLead.aiReport.healthSummary}</p>
              <div className="ai-lead-issues">
                {activeLead.aiReport.issues.map((issue) => (
                  <span key={issue}>{issue}</span>
                ))}
              </div>
              <div className="ai-lead-reco">
                <strong>{activeLead.aiReport.recommendation}</strong>
                <span>{activeLead.aiReport.recommendationDetail}</span>
              </div>
              <small>
                {activeLead.aiReport.model} / {activeLead.aiReport.fileName}
              </small>
            </section>
          )}

          <div className="detail-section">
            <span className="detail-label">客户需求</span>
            <p className="detail-summary">{activeLead.summary}</p>
            <div className="evidence-tags">
              {activeLead.evidence.map((item) => (
                <span key={item}>“{item}”</span>
              ))}
            </div>
          </div>

          <div
            className={`agent-next-action ${
              blockedByConsent ? 'blocked' : ''
            } ${suggestionIgnored ? 'ignored' : ''}`}
          >
            <div className="agent-next-head">
              <span>
                <Icon
                  name={blockedByConsent ? 'shield' : 'bolt'}
                  size={15}
                />
              </span>
              <div>
                <small>Agent 下一步建议 / 规则模拟</small>
                <strong>
                  {blockedByConsent
                    ? '营销授权已暂停，不发起新的对外触达'
                    : suggestion.title}
                </strong>
              </div>
            </div>
            <p>
              {blockedByConsent
                ? '服务记录和历史跟进不会删除；恢复授权后由营业员再次确认，Agent 不会自动发送。'
                : suggestion.reason}
            </p>
            {activeLead.appointment && (
              <span className="appointment-time">
                已记录时间 / {activeLead.appointment}
              </span>
            )}
            {activeLead.status !== 'completed' && !suggestionIgnored && (
              <div className="agent-next-actions">
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={blockedByConsent}
                  onClick={() => onAdvanceLead(activeLead)}
                >
                  {blockedByConsent ? '等待恢复授权' : `采纳并${suggestion.action}`}
                  {!blockedByConsent && <Icon name="arrow" size={15} />}
                </button>
                <button
                  type="button"
                  className="agent-ignore"
                  onClick={() => onDismissSuggestion(activeLead)}
                >
                  暂不采纳
                </button>
              </div>
            )}
            {suggestionIgnored && activeLead.status !== 'completed' && (
              <div className="agent-ignored-note">
                已忽略本次建议 / 营业员仍可在下方手动推进，操作会写入审计
              </div>
            )}
          </div>

          <div className="detail-section script-section">
            <div className="detail-label-row">
              <span className="detail-label">联系内容</span>
              <button
                type="button"
                className="copy-button"
                onClick={() => onCopyScript(activeLead.script)}
              >
                <Icon name="copy" size={14} />
                复制
              </button>
            </div>
            <blockquote>{activeLead.script}</blockquote>
          </div>

          <div className="detail-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                activeLead.status === 'completed' ||
                blockedByConsent
              }
              onClick={() => onAdvanceLead(activeLead)}
            >
              {primaryLabel}
              {activeLead.status === 'completed' ? (
                <Icon name="check" size={16} />
              ) : (
                <Icon name="arrow" size={16} />
              )}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => onReviewLead(activeLead)}
            >
              请主管查看
            </button>
          </div>
          <p className="human-note">
            <Icon name="shield" size={14} />
            对外联系前由营业员确认，居民服务记录会保留在档案中。
          </p>
        </aside>
      </div>
    </section>
  )
}

function ImpactPage({
  published,
  nextRoundAccepted,
  metrics,
  deltas,
  strategy,
  onAcceptNext,
}: {
  published: boolean
  nextRoundAccepted: boolean
  metrics: ProjectedMetrics
  deltas: { consultations: number; leads: number; bookings: number; deals: number }
  strategy: Strategy
  onAcceptNext: (insight: BottleneckInsight) => void
}) {
  const { baseline } = impactData
  const insight = getBottleneck(metrics)
  const conversion = (value: number, previous: number) =>
    previous > 0 ? `${((value / previous) * 100).toFixed(1)}%` : '—'
  const funnel = [
    {
      label: '活动触达',
      value: metrics.reach,
      width: 100,
      next: '—',
      color: 'var(--slate-12)',
    },
    {
      label: '发起咨询',
      value: metrics.consultations,
      width: Math.max(5, (metrics.consultations / Math.max(metrics.reach, 1)) * 100),
      next: conversion(metrics.consultations, metrics.reach),
      color: 'var(--slate-10)',
    },
    {
      label: '有效线索',
      value: metrics.leads,
      width: Math.max(5, (metrics.leads / Math.max(metrics.reach, 1)) * 100),
      next: conversion(metrics.leads, metrics.consultations),
      color: 'var(--teal-9)',
    },
    {
      label: '预约检测',
      value: metrics.bookings,
      width: Math.max(4, (metrics.bookings / Math.max(metrics.reach, 1)) * 100),
      next: conversion(metrics.bookings, metrics.leads),
      color: 'var(--amber-9)',
    },
    {
      label: '完成办理',
      value: metrics.deals,
      width: Math.max(3, (metrics.deals / Math.max(metrics.reach, 1)) * 100),
      next: conversion(metrics.deals, metrics.bookings),
      color: 'var(--tomato-9)',
    },
  ]
  const leadRate =
    metrics.reach > 0 ? ((metrics.leads / metrics.reach) * 100).toFixed(1) : '0.0'
  const bookingRate =
    metrics.leads > 0 ? ((metrics.bookings / metrics.leads) * 100).toFixed(1) : '0.0'
  const dealRate =
    metrics.bookings > 0 ? ((metrics.deals / metrics.bookings) * 100).toFixed(1) : '0.0'
  const savedCost =
    baseline.costPerLead > 0
      ? ((baseline.costPerLead - metrics.costPerLead) / baseline.costPerLead) * 100
      : 0
  const demoDeltaCount = deltas.consultations + deltas.leads + deltas.bookings + deltas.deals

  return (
    <section className="page impact-page" aria-labelledby="impact-title">
      <PageIntro
        context="效果复盘"
        title="线上获客，结果看得见。"
        titleId="impact-title"
        description="查看触达、咨询、预约和办理结果，为下一轮活动提供依据。"
        aside={
          <div className="impact-status-note">
            <span className="sim-chip">演示模拟</span>
            <span>
              {published
                ? demoDeltaCount > 0
                  ? `预测基线 + 本次演示新增 ${demoDeltaCount} 项`
                  : '已发布 / 等待居民与跟进操作'
                : '活动前经营沙盘'}
            </span>
          </div>
        }
      />

      <section className="kpi-ledger" aria-label="核心经营指标">
        <div className="ledger-cell main">
          <span className="ledger-label">活动触达</span>
          <div className="ledger-number-row">
            <strong>{formatNumber(metrics.reach)}</strong>
            <small>户</small>
          </div>
          <p>
            摆摊基线 {baseline.reach} 户
            <span className="positive">
              +{formatNumber(Math.max(0, metrics.reach - baseline.reach))}
            </span>
          </p>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">有效线索</span>
          <div className="ledger-number-row">
            <strong>{formatNumber(metrics.leads)}</strong>
            <small>条</small>
          </div>
          <p>
            摆摊基线 {baseline.leads} 条
            <span className="positive">
              +{Math.max(0, metrics.leads - baseline.leads)}
            </span>
            {published && deltas.leads > 0 && (
              <em className="demo-delta">本次 +{deltas.leads}</em>
            )}
          </p>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">单有效线索成本</span>
          <div className="ledger-number-row">
            <strong>¥{metrics.costPerLead.toFixed(1)}</strong>
          </div>
          <p>
            摆摊基线 ¥{baseline.costPerLead}
            <span className={savedCost >= 0 ? 'positive' : 'negative'}>
              {savedCost >= 0 ? '↓' : '↑'}
              {Math.abs(savedCost).toFixed(1)}%
            </span>
          </p>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">经营情景投入</span>
          <div className="ledger-number-row">
            <strong>¥{formatNumber(metrics.budget)}</strong>
          </div>
          <p>
            摆摊基线 ¥{baseline.cost}
            <span className={metrics.budget <= baseline.cost ? 'positive' : 'negative'}>
              {metrics.budget <= baseline.cost ? '↓' : '↑'}
              ¥{formatNumber(Math.abs(metrics.budget - baseline.cost))}
            </span>
          </p>
        </div>
      </section>

      <div className="impact-grid">
        <section className="panel funnel-panel" aria-labelledby="funnel-title">
          <div className="panel-head compact">
            <div>
              <h2 id="funnel-title">线上经营漏斗</h2>
              <p>
                {published ? strategy.activityName : '发布前预测'} / 规则计算
              </p>
            </div>
            <span className="funnel-rate">有效线索率 {leadRate}%</span>
          </div>
          <div className="funnel-list">
            {funnel.map((stage, index) => (
              <div className="funnel-row" key={stage.label}>
                <div className="funnel-meta">
                  <div>
                    <span className="stage-index">{index + 1}</span>
                    <strong>{stage.label}</strong>
                  </div>
                  <div className="funnel-values">
                    <strong>{formatNumber(stage.value)}</strong>
                    <span>转化 {stage.next}</span>
                  </div>
                </div>
                <div className="funnel-track">
                  <span
                    className="funnel-fill"
                    style={{
                      width: `${stage.width}%`,
                      background: stage.color,
                      animationDelay: `${index * 70}ms`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="funnel-foot">
            <span>
              预约转化率 <strong>{bookingRate}%</strong>
            </span>
            <i />
            <span>
              办理转化率 <strong>{dealRate}%</strong>
            </span>
            <i />
            <span>
              有效线索成本 <strong>¥{metrics.costPerLead.toFixed(1)}</strong>
            </span>
          </div>
        </section>

        <section className="panel review-panel" aria-labelledby="review-title">
          <div className="review-head">
            <span className="review-mark">
              <Icon name="clipboard" size={16} />
            </span>
            <div>
              <span>动态瓶颈判断 / {insight.metric}</span>
              <h2 id="review-title">{insight.headline}</h2>
            </div>
          </div>
          <p className="review-lede">
            {insight.explanation}
            {demoDeltaCount > 0 &&
              ` 本次演示操作已新增咨询 ${deltas.consultations}、线索 ${deltas.leads}、预约 ${deltas.bookings}、办理 ${deltas.deals}。`}
          </p>
          <div className="review-findings">
            <div className="review-finding">
              <span className="finding-tag red">{insight.label}</span>
              <div>
                <strong>{insight.action}</strong>
                <p>
                  该建议由当前漏斗中最需要改善的环节生成，操作完成后会重新计算。
                </p>
              </div>
            </div>
            <div className="review-finding">
              <span className="finding-tag amber">策略</span>
              <div>
                <strong>{strategy.activityName}</strong>
                <p>
                  目标人群：{strategy.audience} / 当前风险等级：{strategy.risk}。
                </p>
              </div>
            </div>
            <div className="review-finding">
              <span className="finding-tag teal">边界</span>
              <div>
                <strong>{strategy.rules[0]}</strong>
                <p>
                  方案、推荐和下一轮计划都必须由人工确认，不在前端自动对外执行。
                </p>
              </div>
            </div>
          </div>
          <div className={`next-round-box ${nextRoundAccepted ? 'accepted' : ''}`}>
            <div>
              <small>下一轮安排</small>
              <strong>
                {nextRoundAccepted ? '已加入下一轮活动计划' : insight.nextRound}
              </strong>
              <p>
                {nextRoundAccepted
                  ? '已加入活动安排，并记录负责人、触发指标和本次人工确认。'
                  : insight.nextRoundDetail}
              </p>
            </div>
            <button
              type="button"
              className={nextRoundAccepted ? 'btn btn-success' : 'btn btn-dark'}
              disabled={nextRoundAccepted}
              onClick={() => onAcceptNext(insight)}
            >
              {nextRoundAccepted ? (
                <>
                  <Icon name="check" size={16} />
                  已采纳
                </>
              ) : (
                <>
                  加入下一轮活动
                  <Icon name="arrow" size={16} />
                </>
              )}
            </button>
          </div>
          <p className="impact-disclaimer">
            说明：以上均为演示模拟数据与规则推演结果，不代表真实经营承诺。
          </p>
        </section>
      </div>
    </section>
  )
}

function PublishModal({
  open,
  strategy,
  onClose,
  onConfirm,
}: {
  open: boolean
  strategy: Strategy
  onClose: () => void
  onConfirm: () => void
}) {
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose()
      }}
    >
      <section
        className="publish-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-title"
      >
        <div className="modal-top">
          <span className="modal-mark">
            <Icon name="shield" size={20} />
          </span>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭发布确认"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <span className="modal-kicker">发布确认</span>
        <h2 id="publish-title">发布前，再看一眼。</h2>
        <p className="modal-desc">
          《{strategy.activityName}》已经准备好。确认后将以林冉的名义发布，并写入操作记录。
        </p>
        <div className="confirm-list">
          <div>
            <span>
              <Icon name="check" size={13} />
            </span>
            <div>
              <strong>已核对活动时间与服务范围</strong>
              <small>{strategy.period} / {strategy.channels.join('、')}</small>
            </div>
          </div>
          <div>
            <span>
              <Icon name="check" size={13} />
            </span>
            <div>
              <strong>已确认资费与权益表述</strong>
              <small>由产品知识库提供，不承诺固定网速或处理结果</small>
            </div>
          </div>
          <div>
            <span>
              <Icon name="check" size={13} />
            </span>
            <div>
              <strong>仅触达已授权用户</strong>
              <small>拒绝营销、投诉与隐私场景不进入本活动</small>
            </div>
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            返回修改
          </button>
          <button type="button" className="btn btn-primary" onClick={onConfirm} autoFocus>
            确认发布
            <Icon name="arrow" size={16} />
          </button>
        </div>
      </section>
    </div>
  )
}

function ComplianceDrawer({
  open,
  logs,
  aiReports,
  consent,
  role,
  onClose,
  onToggleConsent,
  onRoleChange,
}: {
  open: boolean
  logs: AuditEntry[]
  aiReports: AiReportRecord[]
  consent: ConsentState
  role: RoleView
  onClose: () => void
  onToggleConsent: (key: keyof ConsentState) => void
  onRoleChange: (role: RoleView) => void
}) {
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose()
      }}
    >
      <aside
        className="compliance-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="compliance-title"
      >
        <header className="drawer-head">
          <div className="drawer-title-row">
            <span className="drawer-mark">
              <Icon name="shield" size={20} />
            </span>
            <div>
              <span>数据合规控制台</span>
              <h2 id="compliance-title">合规与审计</h2>
            </div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭合规与审计"
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="drawer-body">
          <div className="drawer-banner">
            <span className="pulse-dot" />
            <p>
              演示模式：全部为脱敏样例。真实场景仅使用用户授权后的服务记录与主动咨询。
            </p>
          </div>

          <section className="drawer-section">
            <div className="drawer-section-title">
              <h3>用户授权</h3>
              <span>
                {consent.service && consent.marketing ? '2 项已授权' : '授权已调整'}
              </span>
            </div>
            <div className="consent-row">
              <div>
                <strong>使用居民服务记录</strong>
                <small>只处理授权范围内的脱敏内容</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={consent.service}
                aria-label="使用居民服务记录授权"
                className={`toggle ${consent.service ? 'on' : ''}`}
                onClick={() => onToggleConsent('service')}
              >
                <span />
              </button>
            </div>
            <div className="consent-row">
              <div>
                <strong>营销与服务信息触达</strong>
                <small>关闭后，停止一切业务推荐</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={consent.marketing}
                aria-label="营销与服务信息触达授权"
                className={`toggle ${consent.marketing ? 'on' : ''}`}
                onClick={() => onToggleConsent('marketing')}
              >
                <span />
              </button>
            </div>
            <div className="consent-row locked">
              <div>
                <strong>敏感字段脱敏展示</strong>
                <small>已锁定 / 界面不展示完整手机号与住址</small>
              </div>
              <span className="locked-switch">
                <Icon name="lock" size={14} />
                已锁定
              </span>
            </div>
          </section>

          <section className="drawer-section">
            <div className="drawer-section-title">
              <h3>角色视角</h3>
              <span>演示切换</span>
            </div>
            <div className="role-tabs" role="group" aria-label="角色视角切换">
              {(['区域运营', '营业员', '服务主管'] as RoleView[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={role === item ? 'active' : ''}
                  onClick={() => onRoleChange(item)}
                  aria-pressed={role === item}
                >
                  {item}
                </button>
              ))}
            </div>
            <p className="role-desc">{roleDescriptions[role]}</p>
          </section>

          <section className="drawer-section">
            <div className="drawer-section-title">
              <h3>脱敏样例</h3>
              <span>仅展示必要字段</span>
            </div>
            <div className="masked-grid">
              <div>
                <small>手机号</small>
                <strong>138****2048</strong>
              </div>
              <div>
                <small>住址</small>
                <strong>3 号楼 ****</strong>
              </div>
              <div>
                <small>授权凭证</small>
                <strong>AU-****-7291</strong>
              </div>
            </div>
          </section>

          <section className="drawer-section ai-archive-section">
            <div className="drawer-section-title">
              <h3>体检报告归档</h3>
              <span>{aiReports.length} 份结构化报告</span>
            </div>
            {aiReports.length === 0 ? (
              <p className="ai-archive-empty">
                暂无归档。在「居民触达」上传资料并完成人工确认后，结构化结论会保存在这里。
              </p>
            ) : (
              <div className="ai-archive-list">
                {aiReports.map((record) => (
                  <article key={record.id} className="ai-archive-item">
                    <div className="ai-archive-head">
                      <strong>
                        {record.report.residentName} ·{' '}
                        {record.report.healthScore} 分
                      </strong>
                      <em className={record.outcome}>
                        {record.outcome === 'lead'
                          ? '已生成线索'
                          : record.outcome === 'transferred'
                            ? '已转人工'
                            : '仅内部归档'}
                      </em>
                    </div>
                    <p>{record.report.healthSummary}</p>
                    <small>
                      {record.report.recommendation} · {record.report.fileName} ·{' '}
                      {record.report.model} ·{' '}
                      {formatAiDuration(record.report.durationMs)}
                    </small>
                  </article>
                ))}
              </div>
            )}
            <p className="ai-archive-note">
              仅保存结构化结论；上传原文与图片不写入浏览器本地存储。
            </p>
          </section>

          <section className="drawer-section audit-section">
            <div className="drawer-section-title">
              <h3>操作留痕</h3>
              <span>{logs.length} 条记录</span>
            </div>
            <div className="audit-list">
              {logs.map((log) => (
                <article className="audit-item" key={log.id}>
                  <div className="audit-rail">
                    <span className={log.kind}>{log.kind === 'auto' ? '记' : '人'}</span>
                  </div>
                  <div className="audit-copy">
                    <div className="audit-meta">
                      <span>{log.time}</span>
                      <span>{log.actor}</span>
                      <em>{log.kind === 'auto' ? '自动记录' : '人工操作'}</em>
                    </div>
                    <strong>{log.action}</strong>
                    <p>{log.detail}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      </aside>
    </div>
  )
}

const agentStatusMeta: Record<
  AgentStepStatus,
  { label: string; short: string }
> = {
  completed: { label: '已完成', short: '完' },
  waiting: { label: '等待人工确认', short: '等' },
  blocked: { label: '已阻止', short: '止' },
  transferred: { label: '已转人工', short: '转' },
  failed: { label: '执行失败', short: '错' },
}

function AgentDrawer({
  open,
  steps,
  onClose,
}: {
  open: boolean
  steps: AgentStep[]
  onClose: () => void
}) {
  const [expandedId, setExpandedId] = useState<string | null>(steps[0]?.id ?? null)

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className="compliance-drawer agent-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-drawer-title"
      >
        <div className="drawer-head">
          <div className="drawer-title-row">
            <span className="drawer-mark agent-drawer-mark">
              <Icon name="bolt" size={18} />
            </span>
            <div>
              <span>Agent 执行轨迹 / 规则模拟与 DeepSeek 分析</span>
              <h2 id="agent-drawer-title">每一步判断都有依据。</h2>
            </div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭 Agent 执行轨迹"
          >
            <Icon name="close" size={17} />
          </button>
        </div>
        <div className="drawer-body">
          <div className="drawer-banner agent-banner">
            <span className="pulse-dot" />
            <p>
              运营策略与规则判断由前端规则引擎模拟；上传资料后的体检分析会调用 DeepSeek。所有 AI 输出仅供工作人员辅助判断，生成报告和线索前必须人工确认。
            </p>
          </div>
          <div className="agent-ledger-summary">
            <div>
              <strong>{steps.length}</strong>
              <span>执行步骤</span>
            </div>
            <div>
              <strong>{steps.filter((step) => step.humanConfirmed).length}</strong>
              <span>人工确认</span>
            </div>
            <div>
              <strong>
                {steps.filter((step) => step.status === 'blocked').length}
              </strong>
              <span>规则阻止</span>
            </div>
          </div>
          <div className="agent-step-list">
            {steps.map((step) => {
              const expanded = expandedId === step.id
              const meta = agentStatusMeta[step.status]
              return (
                <article
                  key={step.id}
                  className={`agent-step ${step.status} ${expanded ? 'expanded' : ''}`}
                >
                  <button
                    type="button"
                    className="agent-step-summary"
                    onClick={() =>
                      setExpandedId((previous) =>
                        previous === step.id ? null : step.id,
                      )
                    }
                    aria-expanded={expanded}
                  >
                    <span className="agent-step-status">{meta.short}</span>
                    <span className="agent-step-copy">
                      <span>
                        {step.time} / {step.actor}
                      </span>
                      <strong>{step.title}</strong>
                      <small>{step.output}</small>
                    </span>
                    <span className="agent-step-state">
                      {meta.label}
                      <Icon name="chevron" size={13} />
                    </span>
                  </button>
                  {expanded && (
                    <div className="agent-step-detail">
                      <dl>
                        <div>
                          <dt>触发</dt>
                          <dd>{step.trigger}</dd>
                        </div>
                        <div>
                          <dt>调用工具</dt>
                          <dd>{step.tool}</dd>
                        </div>
                        <div>
                          <dt>输入数据</dt>
                          <dd>{step.inputs}</dd>
                        </div>
                        <div>
                          <dt>规则 / 计算</dt>
                          <dd>{step.rule}</dd>
                        </div>
                        <div>
                          <dt>输出结果</dt>
                          <dd>{step.output}</dd>
                        </div>
                        <div>
                          <dt>依据状态</dt>
                          <dd>{step.confidence}</dd>
                        </div>
                      </dl>
                      <p>
                        <Icon name="shield" size={13} />
                        {step.humanConfirmed
                          ? '该步骤由演示人员确认后执行，已写入审计记录。'
                          : step.status === 'blocked'
                            ? '该步骤被授权或规则边界阻止，没有产生对外动作。'
                            : step.status === 'transferred'
                              ? '该场景已转交人工处理，不继续生成营销建议。'
                              : step.status === 'failed'
                                ? '该步骤执行失败，没有生成业务结果；可在 DeepSeek 分析面板重试。'
                                : '该步骤为只读分析或规则测算，没有自动修改居民业务。'}
                      </p>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </div>
      </aside>
    </div>
  )
}

type AiPhase =
  | 'idle'
  | 'uploading'
  | 'parsed'
  | 'analyzing'
  | 'result'
  | 'error'

type AiErrorStage = 'file' | 'upload' | 'analyze'

function formatAiFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatAiDuration(milliseconds: number) {
  return milliseconds < 1000
    ? `${milliseconds} ms`
    : `${(milliseconds / 1000).toFixed(1)} 秒`
}

function normalizeAiError(error: unknown) {
  if (error instanceof AiApiError) return error
  return new AiApiError(
    error instanceof Error ? error.message : 'AI 处理失败，请重试',
    'AI_UNKNOWN_ERROR',
    0,
    true,
  )
}

function AiAnalysisDrawer({
  serviceAllowed,
  marketingAllowed,
  onClose,
  onAnalyzed,
  onFailed,
  onConfirm,
}: {
  serviceAllowed: boolean
  marketingAllowed: boolean
  onClose: () => void
  onAnalyzed: (upload: AiUploadInfo, result: AiAnalyzeResponse) => void
  onFailed: (
    stage: 'upload' | 'analyze',
    error: AiApiError,
    file: File,
    uploadId?: string,
  ) => void
  onConfirm: (upload: AiUploadInfo, result: AiAnalyzeResponse) => boolean
}) {
  const [phase, setPhase] = useState<AiPhase>('idle')
  const [status, setStatus] = useState<AiStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(true)
  const [statusFailure, setStatusFailure] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [upload, setUpload] = useState<AiUploadInfo | null>(null)
  const [result, setResult] = useState<AiAnalyzeResponse | null>(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [error, setError] = useState<AiApiError | null>(null)
  const [errorStage, setErrorStage] = useState<AiErrorStage | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [sampleLoading, setSampleLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const aliveRef = useRef(true)
  const requestRef = useRef(0)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      requestRef.current += 1
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const refreshStatus = async () => {
    setStatusLoading(true)
    setStatusFailure(null)
    try {
      const nextStatus = await fetchAiStatus()
      if (!aliveRef.current) return
      setStatus(nextStatus)
    } catch (statusError) {
      if (!aliveRef.current) return
      const apiError = normalizeAiError(statusError)
      setStatus(null)
      setStatusFailure(apiError.message)
    } finally {
      if (aliveRef.current) setStatusLoading(false)
    }
  }

  useEffect(() => {
    void refreshStatus()
  }, [])

  const openFilePicker = () => {
    if (serviceAllowed) fileInputRef.current?.click()
  }

  const runAnalyze = async (
    targetUpload?: AiUploadInfo,
    sourceFile?: File,
  ) => {
    const selectedUpload = targetUpload ?? upload
    const activeFile = sourceFile ?? file
    if (!selectedUpload || !activeFile) return
    if (!serviceAllowed) {
      setErrorStage('analyze')
      setError(
        new AiApiError(
          '服务记录分析授权已关闭，暂不进行资料分析',
          'SERVICE_CONSENT_REQUIRED',
          0,
          false,
        ),
      )
      setPhase('error')
      return
    }

    if (status && !status.ready) {
      const unavailable = new AiApiError(
        `DeepSeek 接口未就绪：${status.message}`,
        'AI_NOT_CONFIGURED',
        503,
        true,
      )
      requestRef.current += 1
      setError(unavailable)
      setErrorStage('analyze')
      setPhase('error')
      onFailed('analyze', unavailable, activeFile, selectedUpload.id)
      return
    }

    const request = ++requestRef.current
    setError(null)
    setErrorStage(null)
    setPhase('analyzing')
    try {
      const analysis = await analyzeAiUpload(selectedUpload.id)
      if (!aliveRef.current || requestRef.current !== request) return
      setResult(analysis)
      setPhase('result')
      onAnalyzed(selectedUpload, analysis)
    } catch (analysisError) {
      if (!aliveRef.current || requestRef.current !== request) return
      const apiError = normalizeAiError(analysisError)
      setError(apiError)
      setErrorStage(apiError.code === 'UPLOAD_EXPIRED' ? 'upload' : 'analyze')
      setPhase('error')
      if (apiError.code === 'UPLOAD_EXPIRED') setUpload(null)
      onFailed('analyze', apiError, activeFile, selectedUpload.id)
    }
  }

  const startUpload = async (selectedFile: File, autoAnalyze = false) => {
    const request = ++requestRef.current
    setFile(selectedFile)
    setUpload(null)
    setResult(null)
    setError(null)
    setErrorStage(null)
    setUploadProgress(0)
    setPhase('uploading')
    try {
      const uploaded = await uploadAiFile(selectedFile, (ratio) => {
        if (!aliveRef.current || requestRef.current !== request) return
        setUploadProgress(ratio)
      })
      if (!aliveRef.current || requestRef.current !== request) return
      setUpload(uploaded)
      setUploadProgress(1)
      setPhase('parsed')
      if (autoAnalyze) void runAnalyze(uploaded, selectedFile)
    } catch (uploadError) {
      if (!aliveRef.current || requestRef.current !== request) return
      const apiError = normalizeAiError(uploadError)
      setError(apiError)
      setErrorStage('upload')
      setPhase('error')
      onFailed('upload', apiError, selectedFile)
    }
  }

  const validateAndUpload = (selectedFile: File) => {
    if (!serviceAllowed) return
    const extensionIndex = selectedFile.name.lastIndexOf('.')
    const extension =
      extensionIndex >= 0
        ? selectedFile.name.slice(extensionIndex).toLowerCase()
        : ''
    if (
      !(AI_SUPPORTED_EXTENSIONS as readonly string[]).includes(extension)
    ) {
      setFile(selectedFile)
      setUpload(null)
      setResult(null)
      setError(
        new AiApiError(
          '仅支持 TXT、MD、CSV、JSON、LOG、PNG、JPG、JPEG、WEBP 文件',
          'UNSUPPORTED_FILE',
          415,
          false,
        ),
      )
      setErrorStage('file')
      setPhase('error')
      return
    }
    if (selectedFile.size === 0) {
      setFile(selectedFile)
      setUpload(null)
      setResult(null)
      setError(
        new AiApiError(
          '文件内容为空，请重新选择',
          'EMPTY_FILE',
          422,
          false,
        ),
      )
      setErrorStage('file')
      setPhase('error')
      return
    }
    if (selectedFile.size > AI_MAX_FILE_BYTES) {
      setFile(selectedFile)
      setUpload(null)
      setResult(null)
      setError(
        new AiApiError(
          '文件不能超过 5 MB，请压缩后重新选择',
          'FILE_TOO_LARGE',
          413,
          false,
        ),
      )
      setErrorStage('file')
      setPhase('error')
      return
    }
    void startUpload(selectedFile)
  }

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0]
    event.target.value = ''
    if (selectedFile) validateAndUpload(selectedFile)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragActive(false)
    if (!serviceAllowed) return
    const selectedFile = event.dataTransfer.files?.[0]
    if (selectedFile) validateAndUpload(selectedFile)
  }

  const handleSample = async () => {
    if (!serviceAllowed || sampleLoading) return
    setSampleLoading(true)
    setError(null)
    setErrorStage(null)
    try {
      const response = await fetch('/samples/network-health-sample.txt', {
        cache: 'no-store',
      })
      if (!response.ok) {
        throw new Error('示例资料暂时无法读取，请选择本地文件')
      }
      const sampleText = await response.text()
      if (!aliveRef.current) return
      const sampleFile = new File(
        [sampleText],
        'network-health-sample.txt',
        { type: 'text/plain' },
      )
      await startUpload(sampleFile)
    } catch (sampleError) {
      if (!aliveRef.current) return
      setError(normalizeAiError(sampleError))
      setErrorStage('file')
      setPhase('error')
    } finally {
      if (aliveRef.current) setSampleLoading(false)
    }
  }

  const handleConfirm = () => {
    if (!upload || !result || submitting || !serviceAllowed) return
    setSubmitting(true)
    const accepted = onConfirm(upload, result)
    if (accepted) {
      onClose()
      return
    }
    setSubmitting(false)
  }

  const uploadComplete =
    Boolean(upload) || phase === 'analyzing' || phase === 'result'
  const analysisComplete = phase === 'result'
  const uploadFailed =
    phase === 'error' && (errorStage === 'file' || errorStage === 'upload')
  const analysisFailed = phase === 'error' && errorStage === 'analyze'
  const statusTone = statusLoading
    ? 'checking'
    : status?.ready
      ? 'ready'
      : 'down'
  const providerLabel =
    status?.provider === 'local'
      ? '本地模型'
      : status
        ? 'DeepSeek API'
        : 'AI 服务'
  const confirmKind = result
    ? result.analysis.recommendation === '转人工处理'
      ? 'transfer'
      : marketingAllowed
        ? 'lead'
        : 'internal'
    : 'lead'
  const confirmLabel =
    confirmKind === 'transfer'
      ? '生成报告并转人工'
      : confirmKind === 'internal'
        ? '仅生成内部体检报告'
        : '生成体检报告与线索'

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className="compliance-drawer ai-analysis-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-analysis-title"
        aria-busy={phase === 'uploading' || phase === 'analyzing'}
        data-testid="ai-analysis-drawer"
      >
        <div className="drawer-head">
          <div className="drawer-title-row">
            <span className="drawer-mark ai-drawer-mark">
              <Icon name="sparkles" size={18} />
            </span>
            <div>
              <span>资料上传 / AI 体检分析 / 人工确认</span>
              <h2 id="ai-analysis-title">把资料变成可核对的体检结论。</h2>
            </div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭 AI 体检分析"
          >
            <Icon name="close" size={17} />
          </button>
        </div>

        <div className="drawer-body ai-drawer-body">
          <div className="ai-connection-bar">
            <span className={`ai-status-chip ${statusTone}`}>
              <i />
              {statusLoading
                ? '正在检查 AI 服务'
                : status?.ready
                  ? `${providerLabel} 已连接`
                  : 'AI 服务未就绪'}
            </span>
            <div>
              <strong>
                {status ? status.model : statusLoading ? '读取配置中…' : '连接状态未知'}
              </strong>
              <small>
                {status
                  ? `${status.baseHost} · API Key 仅保存在本机服务端`
                  : statusFailure ||
                    '上传文件后由本机服务端调用 DeepSeek'}
              </small>
            </div>
            {!statusLoading && (!status || !status.ready || statusFailure) && (
              <button
                type="button"
                className="ai-text-button"
                onClick={() => void refreshStatus()}
              >
                重新检查
              </button>
            )}
          </div>

          {status && !status.ready && (
            <div className="ai-inline-warning" role="status">
              <Icon name="alert" size={14} />
              <span>
                {status.message}。请检查 `.env.local` 后重启 Web 服务。
              </span>
            </div>
          )}
          {!serviceAllowed && (
            <div className="ai-inline-warning danger" role="status">
              <Icon name="shield" size={14} />
              <span>
                服务记录分析授权已关闭，不能上传资料或生成分析结论。
              </span>
            </div>
          )}

          <ol className="ai-progress-steps" aria-label="AI 分析流程">
            <li
              className={
                uploadFailed
                  ? 'failed'
                  : uploadComplete
                    ? 'done'
                    : phase === 'uploading'
                      ? 'active'
                      : ''
              }
            >
              <span>1</span>
              <div>
                <strong>上传文件</strong>
                <small>
                  {phase === 'uploading'
                    ? `${Math.round(uploadProgress * 100)}%`
                    : uploadComplete
                      ? '上传完成'
                      : '文本或图片'}
                </small>
              </div>
            </li>
            <li
              className={
                uploadFailed
                  ? 'failed'
                  : uploadComplete
                    ? 'done'
                    : phase === 'uploading'
                      ? 'active'
                      : ''
              }
            >
              <span>2</span>
              <div>
                <strong>解析内容</strong>
                <small>
                  {upload
                    ? upload.kind === 'text'
                      ? `${upload.charCount.toLocaleString()} 字`
                      : '图片已校验'
                    : '服务端提取'}
                </small>
              </div>
            </li>
            <li
              className={
                analysisFailed
                  ? 'failed'
                  : analysisComplete
                    ? 'done'
                    : phase === 'analyzing'
                      ? 'active'
                      : ''
              }
            >
              <span>3</span>
              <div>
                <strong>DeepSeek 分析</strong>
                <small>
                  {phase === 'analyzing'
                    ? '模型处理中'
                    : analysisComplete
                      ? '分析完成'
                      : '结构化 JSON'}
                </small>
              </div>
            </li>
            <li className={analysisComplete ? 'active' : ''}>
              <span>4</span>
              <div>
                <strong>人工确认</strong>
                <small>{analysisComplete ? '等待确认' : '不自动办理'}</small>
              </div>
            </li>
          </ol>

          <input
            ref={fileInputRef}
            className="ai-file-input"
            type="file"
            accept={AI_ACCEPT}
            onChange={handleFileInput}
            disabled={!serviceAllowed}
            aria-label="选择需要分析的资料"
            data-testid="ai-file-input"
          />

          {!upload && phase !== 'uploading' && (
            <div
              className={`ai-dropzone ${dragActive ? 'dragging' : ''} ${
                !serviceAllowed ? 'disabled' : ''
              }`}
              onDragEnter={(event) => {
                event.preventDefault()
                if (serviceAllowed) setDragActive(true)
              }}
              onDragOver={(event) => {
                event.preventDefault()
                if (serviceAllowed) setDragActive(true)
              }}
              onDragLeave={(event) => {
                event.preventDefault()
                setDragActive(false)
              }}
              onDrop={handleDrop}
            >
              <span className="ai-dropzone-icon">
                <Icon name="upload" size={21} />
              </span>
              <strong>拖拽居民网络体检资料到这里</strong>
              <p>
                TXT、MD、CSV、JSON、LOG 或 PNG、JPG、WEBP，单个文件不超过 5 MB。
                文本最多读取 20,000 字。
              </p>
              <div className="ai-dropzone-actions">
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={!serviceAllowed}
                  onClick={openFilePicker}
                >
                  <Icon name="upload" size={14} />
                  选择文件
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={!serviceAllowed || sampleLoading}
                  onClick={() => void handleSample()}
                  data-testid="ai-use-sample"
                >
                  {sampleLoading ? '读取示例中…' : '使用示例资料'}
                </button>
              </div>
            </div>
          )}

          {file && (phase === 'uploading' || upload) && (
            <div className="ai-file-card">
              <span className="ai-file-icon">
                <Icon name="clipboard" size={17} />
              </span>
              <div className="ai-file-copy">
                <strong>{file.name}</strong>
                <small>
                  {formatAiFileSize(file.size)} ·{' '}
                  {upload
                    ? upload.kind === 'text'
                      ? `已解析 ${upload.charCount.toLocaleString()} 字${
                          upload.truncated ? '（超出部分已截断）' : ''
                        }`
                      : '图片格式与大小校验通过'
                    : '正在上传并解析…'}
                </small>
                {phase === 'uploading' && (
                  <div
                    className="ai-progress-track"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(uploadProgress * 100)}
                  >
                    <span style={{ width: `${uploadProgress * 100}%` }} />
                  </div>
                )}
              </div>
              {phase !== 'uploading' && phase !== 'analyzing' && (
                <button
                  type="button"
                  className="ai-text-button"
                  onClick={openFilePicker}
                >
                  更换文件
                </button>
              )}
            </div>
          )}

          {upload && phase === 'parsed' && (
            <section className="ai-parsed-card" aria-label="资料解析结果">
              <div className="ai-parsed-head">
                <span>
                  <Icon name="check" size={15} />
                  资料解析完成
                </span>
                {upload.truncated && <em>仅分析前 20,000 字</em>}
              </div>
              <p>{upload.preview}</p>
              <div className="ai-parsed-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={openFilePicker}
                >
                  重新选择
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void runAnalyze()}
                  disabled={statusLoading}
                  data-testid="ai-start-analysis"
                >
                  <Icon name="sparkles" size={15} />
                  开始 AI 分析
                </button>
              </div>
            </section>
          )}

          {phase === 'analyzing' && (
            <section className="ai-analyzing-card" role="status" aria-live="polite">
              <div className="ai-analyzing-head">
                <span className="ai-spinner" />
                <div>
                  <strong>DeepSeek 正在阅读并分析资料</strong>
                  <small>
                    通常需要 10–30 秒。请保持当前页面，分析完成后会展示依据和人工确认按钮。
                  </small>
                </div>
              </div>
              <div className="ai-progress-track indeterminate">
                <span />
              </div>
            </section>
          )}

          {phase === 'error' && error && (
            <section className="ai-error-card" role="alert">
              <span className="ai-error-icon">
                <Icon name="alert" size={17} />
              </span>
              <div>
                <strong>
                  {errorStage === 'file'
                    ? '文件校验失败'
                    : errorStage === 'upload'
                      ? '上传或解析失败'
                      : 'AI 分析失败'}
                </strong>
                <p>{error.message}</p>
                <small>
                  {error.code} ·{' '}
                  {error.retryable
                    ? '可直接重试，不会自动生成报告或线索'
                    : '请更换或修正文件后重试'}
                </small>
              </div>
              <div className="ai-error-actions">
                {errorStage === 'analyze' && upload && error.retryable && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void runAnalyze()}
                    data-testid="ai-retry-analysis"
                  >
                    重试分析
                  </button>
                )}
                {errorStage === 'upload' && file && error.code !== 'UPLOAD_EXPIRED' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void startUpload(file)}
                    data-testid="ai-retry-upload"
                  >
                    重新上传
                  </button>
                )}
                {errorStage === 'upload' && file && error.code === 'UPLOAD_EXPIRED' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void startUpload(file, true)}
                    data-testid="ai-retry-reupload-analyze"
                  >
                    重新上传并分析
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={openFilePicker}
                >
                  {errorStage === 'file' ? '重新选择文件' : '更换文件'}
                </button>
              </div>
            </section>
          )}

          {phase === 'result' && result && upload && (
            <section className="ai-result" aria-label="AI 体检分析结果">
              <div className="ai-result-hero">
                <div
                  className={`ai-score-badge ${
                    result.analysis.healthScore < 65
                      ? 'alert'
                      : result.analysis.healthScore < 78
                        ? 'watch'
                        : 'good'
                  }`}
                >
                  <strong>{result.analysis.healthScore}</strong>
                  <span>健康分</span>
                </div>
                <div className="ai-result-title">
                  <span>AI 体检结论</span>
                  <h3>{result.analysis.residentName}</h3>
                  <p>{result.analysis.healthSummary}</p>
                </div>
              </div>

              <div className="ai-result-meta">
                <span>{providerLabel}</span>
                <span>{result.meta.model}</span>
                <span>耗时 {formatAiDuration(result.meta.durationMs)}</span>
                {result.meta.totalTokens !== null && (
                  <span>{result.meta.totalTokens.toLocaleString()} tokens</span>
                )}
                <span>{upload.filename}</span>
              </div>

              <div
                className={`ai-recommendation-card ${confirmKind}`}
              >
                <small>建议处理方式</small>
                <strong>{result.analysis.recommendation}</strong>
                <p>{result.analysis.recommendationDetail}</p>
              </div>

              <div className="ai-result-grid">
                <div>
                  <h4>
                    <Icon name="alert" size={13} />
                    发现的问题
                  </h4>
                  <ul>
                    {result.analysis.issues.map((issue) => (
                      <li key={issue}>{issue}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4>
                    <Icon name="clipboard" size={13} />
                    资料依据
                  </h4>
                  <ul className="ai-evidence-list">
                    {result.analysis.evidence.map((item) => (
                      <li key={item}>“{item}”</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="ai-result-brief">
                <div>
                  <small>需求判断</small>
                  <strong>{result.analysis.leadNeed}</strong>
                </div>
                <div>
                  <small>意向判断</small>
                  <strong>{result.analysis.intent}意向</strong>
                </div>
                <div>
                  <small>下一步</small>
                  <strong>{result.analysis.nextStep}</strong>
                </div>
              </div>

              <div className="ai-script-card">
                <span>建议话术 / 仅人工参考</span>
                <p>{result.analysis.suggestedScript}</p>
                <small>不会自动发送，也不会自动办理或承诺网速。</small>
              </div>

              <div className="ai-confirm-card">
                <div>
                  <strong>
                    <Icon name="shield" size={14} />
                    最后由人工确认
                  </strong>
                  <p>
                    {confirmKind === 'transfer'
                      ? '资料涉及投诉、费用争议或明确拒绝营销。确认后只归档报告并转交服务主管，不创建营销线索。'
                      : confirmKind === 'internal'
                        ? '营销触达授权已关闭。确认后只归档内部体检报告，不创建营销线索，也不发起对外联系。'
                        : '确认后会把结构化报告写入档案，并生成一条待跟进线索；原始图片和正文不会写入浏览器本地存储。'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirm}
                  disabled={!serviceAllowed || submitting}
                  data-testid="ai-confirm-report"
                >
                  <Icon name="check" size={15} />
                  {confirmLabel}
                </button>
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  )
}

export default function App() {
  const [restored] = useState(loadDemoState)
  const [view, setView] = useState<View>(restored.view)
  const [selectedDemandId, setSelectedDemandId] = useState<DemandId>(
    restored.selectedDemandId,
  )
  const [selectedStrategy, setSelectedStrategy] = useState<StrategyId>(
    restored.selectedStrategy,
  )
  const [scenario, setScenario] = useState<ScenarioId>(restored.scenario)
  const [copyTab, setCopyTab] = useState<CopyKind>(restored.copyTab)
  const [copyDrafts, setCopyDrafts] = useState<CopyDrafts>(restored.copyDrafts)
  const [published, setPublished] = useState(restored.published)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [complianceOpen, setComplianceOpen] = useState(false)
  const [agentOpen, setAgentOpen] = useState(false)
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false)
  const [campaignOpened, setCampaignOpened] = useState(restored.campaignOpened)
  const [sandboxTouched, setSandboxTouched] = useState(restored.sandboxTouched)
  const [leads, setLeads] = useState<Lead[]>(restored.leads)
  const [activeLeadId, setActiveLeadId] = useState(restored.activeLeadId)
  const [logs, setLogs] = useState<AuditEntry[]>(restored.logs)
  const [aiReports, setAiReports] = useState<AiReportRecord[]>(
    restored.aiReports,
  )
  const [consent, setConsent] = useState<ConsentState>(restored.consent)
  const [role, setRole] = useState<RoleView>(restored.role)
  const [residentScenario, setResidentScenario] = useState<ResidentScenario>(
    restored.residentScenario,
  )
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(
    restored.chatMessages,
  )
  const [chatStepIndex, setChatStepIndex] = useState(restored.chatStepIndex)
  const [answers, setAnswers] = useState<
    Array<ChatOption & { stepId: ChatStep['id'] }>
  >(restored.answers)
  const [isTyping, setIsTyping] = useState(false)
  const [showFinal, setShowFinal] = useState(restored.showFinal)
  const [chatDraft, setChatDraft] = useState(restored.chatDraft)
  const [booked, setBooked] = useState(restored.booked)
  const [nextRoundAccepted, setNextRoundAccepted] = useState(
    restored.nextRoundAccepted,
  )
  const [agentSteps, setAgentSteps] = useState<AgentStep[]>(
    restored.agentSteps,
  )
  const [ignoredLeadIds, setIgnoredLeadIds] = useState<string[]>(
    restored.ignoredLeadIds,
  )
  const [demoEvents, setDemoEvents] = useState<DemoEvents>(restored.demoEvents)
  const [currentTime, setCurrentTime] = useState(nowTime)
  const [liveEventIndex, setLiveEventIndex] = useState(0)
  const [toast, setToast] = useState<ToastState | null>(null)
  const timersRef = useRef<number[]>([])
  const toastTimerRef = useRef<number | undefined>(undefined)
  const workspaceRef = useRef<HTMLElement>(null)
  const aiConfirmLocksRef = useRef<Set<string>>(new Set())

  const selectedDemand =
    demands.find((demand) => demand.id === selectedDemandId) ?? demands[0]
  const strategy =
    strategies.find((item) => item.id === selectedStrategy) ?? strategies[0]
  const activeLead = leads.find((lead) => lead.id === activeLeadId) ?? leads[0]
  const newLeadCount = leads.filter((lead) => lead.status === 'new').length
  const projectedMetrics = useMemo(
    () => projectStrategy(strategy, scenario),
    [scenario, strategy],
  )
  const impactMetrics = useMemo<ProjectedMetrics>(() => {
    const consultations = projectedMetrics.consultations + demoEvents.consultations
    const leadsTotal = projectedMetrics.leads + demoEvents.leads
    const bookings = projectedMetrics.bookings + demoEvents.bookings
    const deals = projectedMetrics.deals + demoEvents.deals
    return {
      ...projectedMetrics,
      consultations,
      leads: leadsTotal,
      bookings,
      deals,
      costPerLead:
        leadsTotal > 0 ? projectedMetrics.budget / leadsTotal : 0,
    }
  }, [consent.marketing, demoEvents, projectedMetrics])
  const zhangLeadCreated = leads.some((lead) => lead.id === 'lead-zhang')
  const guideCompletion = [
    campaignOpened,
    campaignOpened && sandboxTouched,
    published,
    published && showFinal && zhangLeadCreated,
    zhangLeadCreated &&
      (leads.some((lead) => lead.status === 'completed') ||
        nextRoundAccepted),
  ]
  const healthScore = useMemo(
    () => 90 - answers.reduce((total, answer) => total + answer.deduction, 0),
    [answers],
  )
  const serviceAvailable = published && consent.marketing

  useEffect(() => {
    workspaceRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [view])

  useEffect(
    () => () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer))
      window.clearTimeout(toastTimerRef.current)
    },
    [],
  )

  useEffect(() => {
    const clockTimer = window.setInterval(() => setCurrentTime(nowTime()), 1000)
    const eventTimer = window.setInterval(() => {
      setLiveEventIndex((previous) => (previous + 1) % liveEvents.length)
    }, 4200)

    return () => {
      window.clearInterval(clockTimer)
      window.clearInterval(eventTimer)
    }
  }, [])

  useEffect(() => {
    const snapshot: PersistedDemoState = {
      version: 2,
      view,
      selectedDemandId,
      selectedStrategy,
      scenario,
      copyTab,
      copyDrafts,
      published,
      campaignOpened,
      sandboxTouched,
      leads,
      activeLeadId,
      logs,
      consent,
      role,
      residentScenario,
      chatMessages,
      chatStepIndex,
      answers,
      showFinal,
      chatDraft,
      booked,
      nextRoundAccepted,
      agentSteps,
      ignoredLeadIds,
      demoEvents,
      aiReports,
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    } catch {}
  }, [
    activeLeadId,
    agentSteps,
    aiReports,
    answers,
    booked,
    campaignOpened,
    chatDraft,
    chatMessages,
    chatStepIndex,
    consent,
    copyDrafts,
    copyTab,
    demoEvents,
    ignoredLeadIds,
    leads,
    logs,
    nextRoundAccepted,
    published,
    residentScenario,
    role,
    sandboxTouched,
    scenario,
    selectedDemandId,
    selectedStrategy,
    showFinal,
    view,
  ])

  const showToast = (text: string) => {
    setToast({ id: Date.now(), text })
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200)
  }

  const addLog = (entry: Omit<AuditEntry, 'id' | 'time'>) => {
    setLogs((previous) => [
      {
        ...entry,
        id: `log-${Date.now()}-${previous.length}`,
        time: nowTime(),
      },
      ...previous,
    ])
  }

  const recordAgentStep = (
    entry: Omit<AgentStep, 'time'> & { time?: string },
  ) => {
    setAgentSteps((previous) => [
      {
        ...entry,
        time: entry.time ?? nowTime(),
      },
      ...previous.filter((step) => step.id !== entry.id),
    ])
  }

  const handleAiAnalyzed = (
    upload: AiUploadInfo,
    result: AiAnalyzeResponse,
  ) => {
    const providerText =
      result.meta.provider === 'local' ? '本机兼容模型' : 'DeepSeek API'
    recordAgentStep({
      id: `agent-ai-analyze-${upload.id}`,
      title: '调用 DeepSeek 分析上传资料',
      trigger: '运营人员上传居民网络体检资料',
      tool: 'DeepSeek / 资料体检分析',
      inputs: `${upload.filename} / ${
        upload.kind === 'text'
          ? `${upload.charCount.toLocaleString()} 字`
          : '图片资料'
      } / ${formatAiFileSize(upload.size)}`,
      rule: '仅依据上传资料分析，不编造身份、测速值或故障原因；投诉、费用争议或拒绝营销必须转人工',
      output: `健康评分 ${result.analysis.healthScore} 分；推荐「${result.analysis.recommendation}」`,
      confidence: `实际模型 ${result.meta.model} / ${providerText} / ${formatAiDuration(result.meta.durationMs)}`,
      status: 'completed',
      actor: 'DeepSeek 分析',
      humanConfirmed: false,
    })
    addLog({
      actor: 'DeepSeek 分析',
      kind: 'auto',
      action: '完成上传资料的 AI 体检分析',
      detail: `${upload.filename}；模型 ${result.meta.model}；健康评分 ${result.analysis.healthScore} 分；推荐「${result.analysis.recommendation}」；仅归档结构化结论，不保存上传原文`,
    })
  }

  const handleAiFailed = (
    stage: 'upload' | 'analyze',
    error: AiApiError,
    file: File,
    uploadId?: string,
  ) => {
    recordAgentStep({
      id:
        stage === 'analyze' && uploadId
          ? `agent-ai-analyze-${uploadId}`
          : `agent-ai-upload-failed-${Date.now()}`,
      title:
        stage === 'upload'
          ? '上传或解析失败，等待重试'
          : 'DeepSeek 分析失败，等待重试',
      trigger: '运营人员处理居民网络体检资料',
      tool: stage === 'upload' ? '资料上传 / 内容解析' : 'DeepSeek / 资料体检分析',
      inputs: `${file.name} / ${formatAiFileSize(file.size)}`,
      rule: '失败时不生成体检报告或线索，保留文件状态供人工重试',
      output: error.message,
      confidence: `${error.code} / ${
        error.retryable ? '可重试' : '需更换文件'
      }`,
      status: 'failed',
      actor: '系统',
      humanConfirmed: false,
    })
    addLog({
      actor: '系统',
      kind: 'auto',
      action:
        stage === 'upload' ? '资料上传或解析失败' : 'AI 体检分析失败',
      detail: `${file.name}；${error.message}；未生成报告或线索`,
    })
  }

  const handleConfirmAiReport = (
    upload: AiUploadInfo,
    result: AiAnalyzeResponse,
  ): boolean => {
    if (!consent.service) {
      showToast('服务记录分析授权已关闭，暂不能生成体检报告')
      return false
    }

    const reportId = `report-ai-${upload.id}`
    const existing = aiReports.find((record) => record.id === reportId)
    if (existing) {
      if (existing.outcome === 'lead' && existing.leadId) {
        setActiveLeadId(existing.leadId)
        setView('leads')
        showToast('该资料已生成过报告与线索，已打开已有记录')
      } else {
        setComplianceOpen(true)
        showToast('该资料已生成过体检报告，未重复创建记录')
      }
      return true
    }
    if (aiConfirmLocksRef.current.has(reportId)) return true
    aiConfirmLocksRef.current.add(reportId)

    const report: AiReport = {
      ...result.analysis,
      fileName: upload.filename,
      model: result.meta.model,
      provider: result.meta.provider,
      durationMs: result.meta.durationMs,
      totalTokens: result.meta.totalTokens,
      analyzedAt: result.meta.analyzedAt,
    }
    const outcome: AiReportRecord['outcome'] =
      result.analysis.recommendation === '转人工处理'
        ? 'transferred'
        : consent.marketing
          ? 'lead'
          : 'internal'
    const leadId = outcome === 'lead' ? `lead-ai-${upload.id}` : undefined

    setAiReports((previous) => [
      {
        id: reportId,
        report,
        outcome,
        leadId,
        createdAt: result.meta.analyzedAt,
      },
      ...previous.filter((record) => record.id !== reportId),
    ])

    if (outcome === 'lead' && leadId) {
      const aiLead: Lead = {
        id: leadId,
        name: result.analysis.residentName,
        initial: Array.from(result.analysis.residentName)[0] ?? '客',
        status: 'new',
        need: result.analysis.leadNeed,
        source: '资料上传 / AI 体检',
        time: nowTime(),
        score: result.analysis.intent === '高' ? '高' : '中',
        assignee: '李珂',
        summary: result.analysis.healthSummary,
        evidence: result.analysis.evidence,
        nextStep: result.analysis.nextStep,
        script: result.analysis.suggestedScript,
        aiReport: report,
      }
      setLeads((previous) => {
        if (previous.some((lead) => lead.id === leadId)) {
          return previous.map((lead) => (lead.id === leadId ? aiLead : lead))
        }
        return [...previous, aiLead]
      })
      setActiveLeadId(leadId)
      setDemoEvents((previous) => ({
        ...previous,
        leads: previous.leads + 1,
      }))
      recordAgentStep({
        id: `agent-ai-confirm-${upload.id}`,
        title: '人工确认 AI 体检报告并生成线索',
        trigger: '运营人员核对 AI 结论与资料依据',
        tool: '人工确认节点 / 报告与线索归档',
        inputs: `${upload.filename} / 健康评分 ${result.analysis.healthScore}`,
        rule: 'AI 结论必须经人工确认后才能生成线索；原始文件不写入浏览器本地存储',
        output: '结构化体检报告已归档，生成 1 条待跟进线索',
        confidence: '人工已确认',
        status: 'completed',
        actor: '林冉 / 区域运营',
        humanConfirmed: true,
      })
      addLog({
        actor: '林冉 / 区域运营',
        kind: 'human',
        action: '人工确认 AI 体检报告并生成线索',
        detail: `${upload.filename}；${result.analysis.residentName}；健康评分 ${result.analysis.healthScore} 分；负责人李珂`,
      })
      setView('leads')
      showToast('体检报告已归档，新线索已生成并打开')
      return true
    }

    if (outcome === 'transferred') {
      recordAgentStep({
        id: `agent-ai-confirm-${upload.id}`,
        title: '人工确认报告并转交服务主管',
        trigger: 'AI 建议转人工处理',
        tool: '人工确认节点 / 报告归档 / 转人工',
        inputs: `${upload.filename} / ${result.analysis.recommendation}`,
        rule: '投诉、费用争议或明确拒绝营销不进入营销线索',
        output: '体检报告已归档并转交服务主管，未创建营销线索',
        confidence: '人工已确认',
        status: 'transferred',
        actor: '林冉 / 区域运营',
        humanConfirmed: true,
      })
      addLog({
        actor: '林冉 / 区域运营',
        kind: 'human',
        action: '人工确认 AI 体检报告并转交服务主管',
        detail: `${upload.filename}；${result.analysis.recommendation}；未创建营销线索、未发起营销触达`,
      })
      setComplianceOpen(true)
      showToast('报告已归档并转人工，未创建营销线索')
      return true
    }

    recordAgentStep({
      id: `agent-ai-confirm-${upload.id}`,
      title: '人工确认 AI 体检报告并内部归档',
      trigger: '运营人员核对 AI 结论与资料依据',
      tool: '人工确认节点 / 报告归档',
      inputs: `${upload.filename} / 营销触达授权已关闭`,
      rule: '无营销授权时仅归档内部报告，不创建营销线索或发起联系',
      output: '结构化体检报告已归档；未创建线索',
      confidence: '人工已确认 / 营销授权关闭',
      status: 'completed',
      actor: '林冉 / 区域运营',
      humanConfirmed: true,
    })
    addLog({
      actor: '林冉 / 区域运营',
      kind: 'human',
      action: '人工确认 AI 体检报告（仅内部归档）',
      detail: `${upload.filename}；营销触达授权已关闭，未创建营销线索、未发起对外联系`,
    })
    setComplianceOpen(true)
    showToast('报告已内部归档，未创建营销线索')
    return true
  }

  const addTimer = (callback: () => void, delay: number) => {
    const timer = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((item) => item !== timer)
      callback()
    }, delay)
    timersRef.current.push(timer)
  }

  const clearChatTimers = () => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer))
    timersRef.current = []
  }

  const openCampaign = () => {
    setView('campaign')
    if (!campaignOpened) {
      setCampaignOpened(true)
      addLog({
        actor: '社区运营',
        kind: 'auto',
        action: '准备 3 套活动内容',
        detail: '按居民反馈、活动规则和服务范围整理，等待确认',
      })
      recordAgentStep({
        id: 'campaign-prepare',
        title: '准备三种社区获客策略',
        trigger: '运营人员从居民反馈进入活动获客',
        tool: '活动方案生成',
        inputs: `${selectedDemand.label} / ${selectedDemand.share}% 反馈占比`,
        rule: '按需求匹配服务入口，仅生成草稿，不直接发布',
        output: '家庭网络体检、晚间提速体验、账单关怀回访',
        confidence: '证据来自当前居民反馈',
        status: 'completed',
        actor: '规则模拟引擎',
        humanConfirmed: false,
      })
    }
  }

  const handleSelectStrategy = (id: StrategyId) => {
    if (published) return
    if (!consent.service) {
      showToast('服务记录分析授权已关闭，暂不生成新的经营判断')
      return
    }
    if (!campaignOpened) openCampaign()
    setSelectedStrategy(id)
    setSandboxTouched(true)
  }

  const handleSelectScenario = (next: ScenarioId) => {
    if (published) return
    if (!consent.service) {
      showToast('服务记录分析授权已关闭，暂不生成新的经营判断')
      return
    }
    if (!campaignOpened) openCampaign()
    setScenario(next)
    setSandboxTouched(true)
  }

  const updateCopy = (value: string) => {
    setCopyDrafts((previous) => ({
      ...previous,
      [selectedStrategy]: {
        ...previous[selectedStrategy],
        [copyTab]: value,
      },
    }))
  }

  const handleCopy = (text: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => showToast('文案已复制到剪贴板'))
      .catch(() => showToast('当前环境无法写入剪贴板'))
  }

  const handleOpenPublish = () => {
    if (!consent.marketing) {
      recordAgentStep({
        id: 'publish-approval',
        title: '检查活动发布授权',
        trigger: '运营人员请求发布活动',
        tool: '授权与人工边界检查',
        inputs: '营销触达授权已关闭',
        rule: '未取得营销触达授权时不得发布或开启居民入口',
        output: '发布动作已阻止，草稿继续保留',
        confidence: '规则明确规定',
        status: 'blocked',
        actor: '规则模拟引擎',
        humanConfirmed: false,
      })
      showToast('营销授权已关闭，请先恢复授权')
      return
    }
    recordAgentStep({
      id: 'publish-approval',
      title: '等待运营人员确认发布',
      trigger: `请求发布《${strategy.activityName}》`,
      tool: '人工确认节点',
      inputs: `${scenarioConfig[scenario].label}情景 / ${projectedMetrics.leads} 条预计线索`,
      rule: '服务范围、资费表述和合作商户必须由人工确认',
      output: '等待确认后才开启居民入口',
      confidence: '人工确认未完成',
      status: 'waiting',
      actor: '规则模拟引擎',
      humanConfirmed: false,
    })
    setConfirmOpen(true)
  }

  const handlePublish = () => {
    if (!consent.marketing) {
      setConfirmOpen(false)
      recordAgentStep({
        id: 'publish-approval',
        title: '活动发布已被授权规则阻止',
        trigger: '尝试确认发布活动',
        tool: '授权与人工边界检查',
        inputs: '营销触达授权已关闭',
        rule: '无营销授权不得开启居民入口',
        output: '活动未发布，未产生任何对外触达',
        confidence: '规则明确规定',
        status: 'blocked',
        actor: '规则模拟引擎',
        humanConfirmed: false,
      })
      showToast('营销授权已关闭，活动暂不可发布')
      return
    }
    if (!published) {
      recordAgentStep({
        id: `forecast-${strategy.id}-${scenario}`,
        title: `测算《${strategy.activityName}》`,
        trigger: '发布前确认经营结果',
        tool: '经营情景测算',
        inputs: `${scenarioConfig[scenario].label}情景 / 触达 ${projectedMetrics.reach}`,
        rule: scenarioConfig[scenario].helper,
        output: `预计 ${projectedMetrics.leads} 条线索、${projectedMetrics.bookings} 次预约，单线索成本 ¥${projectedMetrics.costPerLead.toFixed(1)}`,
        confidence: `${scenarioConfig[scenario].label}情景规则测算`,
        status: 'completed',
        actor: '规则模拟引擎',
        humanConfirmed: false,
      })
      recordAgentStep({
        id: 'publish-approval',
        title: '运营人员确认并发布活动',
        trigger: `人工确认《${strategy.activityName}》`,
        tool: '人工确认节点 / 审计记录',
        inputs: '活动范围 / 资费表述 / 合作商户 / 授权人群',
        rule: '人工确认是活动对外生效的必要条件',
        output: '居民入口已开启，后续居民操作将进入经营数据链',
        confidence: '人工已确认',
        status: 'completed',
        actor: '林冉 / 区域运营',
        humanConfirmed: true,
      })
      setPublished(true)
      addLog({
        actor: '林冉 / 区域运营',
        kind: 'human',
        action: `人工确认并发布《${strategy.activityName}》`,
        detail: `${scenarioConfig[scenario].label}情景测算；已核对服务范围、资费表述与授权人群`,
      })
    }
    setConfirmOpen(false)
    showToast('活动已发布，居民入口已开启')
  }

  const handleAnswer = (answer: ChatOption, step: ChatStep) => {
    if (isTyping || showFinal || residentScenario !== 'health') return
    if (!serviceAvailable) {
      showToast('请先确认发布活动，或恢复营销触达授权')
      return
    }
    const stepIndex = chatSteps.findIndex((item) => item.id === step.id)
    if (stepIndex !== chatStepIndex) return
    const timestamp = Date.now()
    const userMessage: ChatMessage = {
      id: `resident-${timestamp}`,
      sender: 'resident',
      text: answer.label,
    }
    setChatMessages((previous) => [...previous, userMessage])
    setIsTyping(true)
    const nextAnswers = [...answers, { ...answer, stepId: step.id }]

    addTimer(() => {
      setAnswers(nextAnswers)
      setChatStepIndex(stepIndex + 1)
      const nextStep = chatSteps[stepIndex + 1]
      if (nextStep) {
        setChatMessages((previous) => [
          ...previous,
          {
            id: `ai-${Date.now()}`,
            sender: 'service',
            text: nextStep.question,
          },
        ])
      } else {
        const score = 90 - nextAnswers.reduce((total, item) => total + item.deduction, 0)
        const summary = nextAnswers.map((item) => item.finding).join('；')
        setChatMessages((previous) => [
          ...previous,
          {
            id: `ai-${Date.now()}`,
            sender: 'service',
            text: `体检完成了。初步看到：${summary}。健康评分 ${score} 分，${
              score < 78
                ? '可以预约一次上门检测，重点排查路由器和卧室信号覆盖。'
                : '目前没有明显高风险项，可以先按基础建议自查。'
            }`,
          },
        ])
        setShowFinal(true)
        setDemoEvents((previous) =>
          previous.consultations > 0
            ? previous
            : { ...previous, consultations: previous.consultations + 1 },
        )
        recordAgentStep({
          id: 'health-report',
          title: '生成家庭网络健康报告',
          trigger: '居民完成三项体检问答',
          tool: '家庭网络体检',
          inputs: nextAnswers.map((item) => item.finding).join(' / '),
          rule: '健康分从 90 分起，按设备、路由器年限和覆盖位置扣分',
          output: `健康评分 ${score} 分；${score < 78 ? '建议预约上门检测' : '建议先进行基础自查'}`,
          confidence: '依据来自居民本轮回答',
          status: 'completed',
          actor: '规则模拟引擎',
          humanConfirmed: false,
        })
        addLog({
          actor: '社区运营',
          kind: 'auto',
          action: '生成家庭网络健康报告',
          detail: `张女士完成 3 项体检问答，健康评分 ${score}；只生成报告，未自动创建预约`,
        })
      }
      setIsTyping(false)
    }, 760)
  }

  const handleSend = () => {
    const text = chatDraft.trim()
    if (!text || isTyping || showFinal || residentScenario !== 'health') return
    if (!serviceAvailable) {
      showToast('请先确认发布活动，或恢复营销触达授权')
      return
    }
    const step = chatSteps[chatStepIndex]
    if (!step) return
    const matched = step.options.find((option) => text.includes(option.label))
    const answer: ChatOption = matched ?? {
      label: text,
      detail: '自主补充',
      deduction: 4,
      finding: `居民补充：“${text}”`,
    }
    handleAnswer(answer, step)
    setChatDraft('')
  }

  const handleBook = () => {
    if (!showFinal || booked) return
    if (!serviceAvailable) {
      showToast('活动尚未发布或营销触达已暂停，暂不能登记预约')
      return
    }
    const leadExists = leads.some((lead) => lead.id === 'lead-zhang')
    const summaryAnswers = answers.map((answer) => answer.label)
    const newLead: Lead = {
      id: 'lead-zhang',
      name: '张女士',
      initial: '张',
      status: 'scheduled',
      need: healthScore < 78 ? '家庭网络体检 / 上门预约' : '家庭网络体检 / 基础自查',
      source: '活动小程序',
      time: '刚刚',
      score: healthScore < 78 ? '高' : '中',
      assignee: '李珂',
      summary: `晚间视频与网课卡顿。自查补充：${summaryAnswers.join('、')}。健康评分 ${healthScore}，${
        healthScore < 78 ? '可以预约上门检测。' : '可以先按基础方法自查。'
      }`,
      evidence: [
        '晚上八点后刷视频总卡',
        '孩子上网课不稳定',
        ...summaryAnswers.slice(1),
      ],
      nextStep: '装维上门检测',
      appointment: '12月24日 10:00–12:00',
      script:
        '张女士您好，看到您刚完成了家庭网络体检。报告里提示晚间多设备并发和卧室信号覆盖可能影响体验。我们想先和您确认上门检测时间，检测免费，是否需要调整组网或提速，等检测后再向您说明。',
    }
    setLeads((previous) => [newLead, ...previous.filter((lead) => lead.id !== newLead.id)])
    setActiveLeadId(newLead.id)
    if (!leadExists) {
      setDemoEvents((previous) => ({
        ...previous,
        leads: previous.leads + 1,
        bookings: previous.bookings + 1,
      }))
    }
    setBooked(true)
    recordAgentStep({
      id: 'lead-zhang-create',
      title: '创建或更新唯一线索',
      trigger: '张女士确认预约上门检测',
      tool: '线索创建 / 幂等检查',
      inputs: `健康评分 ${healthScore} / ${summaryAnswers.join('、')}`,
      rule: '同一活动与居民只保留一条线索；居民确认后才登记预约',
      output: '线索 L-0417 已分配给营业员李珂，下一步核对装维上门任务',
      confidence: '来自居民明确确认',
      status: 'completed',
      actor: '规则模拟引擎',
      humanConfirmed: true,
    })
    addLog({
      actor: '社区运营',
      kind: 'auto',
      action: '登记体检预约 L-0417 并分配营业员',
      detail: `张女士明确确认预约；健康评分 ${healthScore}，需求摘要与脱敏字段已写入，本次演练新增 1 条线索和 1 次预约`,
    })
    showToast('已登记预约 L-0417，分配给营业员李珂')
  }

  const handleScenarioChange = (next: ResidentScenario) => {
    if (next === residentScenario) return
    if (next === 'complaint') {
      if (!logs.some((log) => log.action === '登记投诉并暂停业务推荐')) {
        addLog({
          actor: '社区运营',
          kind: 'auto',
          action: '登记投诉并暂停业务推荐',
          detail: '已停止营销话术，仅保留必要问题摘要，并转交服务主管王敏优先处理',
        })
      }
      recordAgentStep({
        id: 'complaint-transfer',
        title: '识别投诉与明确拒绝营销',
        trigger: '居民提出费用争议并要求停止推荐',
        tool: '人工接管 / 营销抑制',
        inputs: '费用争议 / 明确拒绝营销 / 负面情绪',
        rule: '投诉、隐私和高风险请求停止营销并优先转人工',
        output: '已转交服务主管王敏；不创建营销线索，不继续推荐业务',
        confidence: '居民明确表达',
        status: 'transferred',
        actor: '规则模拟引擎',
        humanConfirmed: false,
      })
    }
    setResidentScenario(next)
  }

  const handleAdvanceLead = (lead: Lead) => {
    if (
      !consent.marketing &&
      (lead.status === 'new' || lead.status === 'following')
    ) {
      showToast('营销触达授权已暂停，暂不发起新的对外联系')
      return
    }
    if (lead.status === 'completed') return

    if (lead.status === 'new') {
      setLeads((previous) =>
        previous.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                status: 'following' as LeadStatus,
                nextStep: '确认上门检测时间，并说明免费检测范围',
              }
            : item,
        ),
      )
      setIgnoredLeadIds((previous) =>
        previous.filter((leadId) => leadId !== lead.id),
      )
      addLog({
        actor: '李珂 / 社区营业员',
        kind: 'human',
        action: `确认跟进线索 ${lead.name}`,
        detail: '营业员采纳 Agent 建议并人工确认，线索进入待跟进阶段',
      })
      recordAgentStep({
        id: `lead-${lead.id}-following`,
        title: `推进线索 ${lead.name} 到待跟进`,
        trigger: '营业员采纳首次联系建议',
        tool: '下一最佳行动 / 状态更新',
        inputs: `${lead.need} / ${lead.score}意向 / ${lead.source}`,
        rule: '先确认场景和授权范围，再决定是否安排上门',
        output: '已进入待跟进；未自动发送营销消息',
        confidence: '营业员人工确认',
        status: 'completed',
        actor: '李珂 / 社区营业员',
        humanConfirmed: true,
      })
      showToast(`${lead.name}的线索已进入待跟进`)
      return
    }
    if (lead.status === 'following') {
      setLeads((previous) =>
        previous.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                status: 'scheduled' as LeadStatus,
                appointment: item.appointment ?? '12月24日 10:00–12:00',
                nextStep: '装维上门检测',
              }
            : item,
        ),
      )
      setDemoEvents((previous) => ({
        ...previous,
        bookings: previous.bookings + 1,
      }))
      setIgnoredLeadIds((previous) =>
        previous.filter((leadId) => leadId !== lead.id),
      )
      addLog({
        actor: '李珂 / 社区营业员',
        kind: 'human',
        action: `确认预约线索 ${lead.name}`,
        detail: `工作人员已人工确认预约；本次演示新增 1 次预约，装维周航收到任务`,
      })
      recordAgentStep({
        id: `lead-${lead.id}-scheduled`,
        title: `确认 ${lead.name} 的预约`,
        trigger: '营业员确认上门检测时间',
        tool: '预约创建 / 装维协同',
        inputs: `${lead.need} / 已确认居民意愿`,
        rule: '只有居民确认且营业员人工确认后才增加预约数',
        output: `${lead.appointment ?? '12月24日 10:00–12:00'} / 装维任务已建立`,
        confidence: '人工确认完成',
        status: 'completed',
        actor: '李珂 / 社区营业员',
        humanConfirmed: true,
      })
      showToast('预约已确认，装维周航已收到任务')
      return
    }

    if (lead.status === 'scheduled') {
      setLeads((previous) =>
        previous.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                status: 'completed' as LeadStatus,
                nextStep: '服务已完成，结果进入下一轮经营复盘',
              }
            : item,
        ),
      )
      setDemoEvents((previous) => ({
        ...previous,
        deals: previous.deals + 1,
      }))
      addLog({
        actor: '李珂 / 社区营业员',
        kind: 'human',
        action: `确认 ${lead.name} 已完成办理`,
        detail: '营业员人工确认服务结果；本次演示新增 1 次办理，效果复盘将重新计算',
      })
      recordAgentStep({
        id: `lead-${lead.id}-completed`,
        title: `记录 ${lead.name} 的办理结果`,
        trigger: '营业员确认装维服务已完成',
        tool: '结果回收 / 漏斗更新',
        inputs: `${lead.appointment ?? '已预约'} / 人工确认完成`,
        rule: '只有进入已办理状态才增加办理数，避免重复计数',
        output: '办理数 +1，漏斗、成本和瓶颈判断同步更新',
        confidence: '人工确认完成',
        status: 'completed',
        actor: '李珂 / 社区营业员',
        humanConfirmed: true,
      })
      showToast(`${lead.name}已标记办理，复盘指标已更新`)
    }
  }

  const handleDismissSuggestion = (lead: Lead) => {
    if (ignoredLeadIds.includes(lead.id)) return
    setIgnoredLeadIds((previous) => [...previous, lead.id])
    addLog({
      actor: '李珂 / 社区营业员',
      kind: 'human',
      action: `暂不采纳 ${lead.name} 的 Agent 建议`,
      detail: '营业员保留自主判断，线索状态未改变，后续可手动推进',
    })
    recordAgentStep({
      id: `lead-${lead.id}-ignored`,
      title: `营业员暂不采纳 ${lead.name} 的下一步建议`,
      trigger: '营业员点击暂不采纳',
      tool: '人工决策记录',
      inputs: `${lead.need} / 当前阶段 ${statusMeta[lead.status].label}`,
      rule: 'Agent 只提供建议，营业员可以拒绝且不改变业务状态',
      output: '建议已忽略，线索状态和居民数据未改变',
      confidence: '人工决策',
      status: 'completed',
      actor: '李珂 / 社区营业员',
      humanConfirmed: true,
    })
    showToast('已记录暂不采纳，线索状态未改变')
  }

  const handleReviewLead = (lead: Lead) => {
    addLog({
      actor: '李珂 / 社区营业员',
      kind: 'human',
      action: `转人工复核线索 ${lead.name}`,
      detail: '营业员请求服务主管复核需求摘要与推荐依据',
    })
    recordAgentStep({
      id: `lead-${lead.id}-review`,
      title: `转服务主管复核 ${lead.name}`,
      trigger: '营业员请求人工复核',
      tool: '人工接管',
      inputs: `${lead.need} / ${lead.evidence.length} 条需求证据`,
      rule: '对依据不足、复杂业务或敏感诉求优先转人工',
      output: '已创建人工复核任务，不自动改变居民业务',
      confidence: '人工发起',
      status: 'transferred',
      actor: '李珂 / 社区营业员',
      humanConfirmed: true,
    })
    showToast('已转交服务主管复核，操作已记录')
  }

  const handleAcceptNext = (insight: BottleneckInsight) => {
    if (nextRoundAccepted) return
    setNextRoundAccepted(true)
    addLog({
      actor: '林冉 / 区域运营',
      kind: 'human',
      action: '确定下一轮活动安排',
      detail: `瓶颈：${insight.label}；采纳动作：${insight.nextRound}；依据：${insight.metric}`,
    })
    recordAgentStep({
      id: 'next-round-plan',
      title: '将动态复盘建议加入下一轮计划',
      trigger: '运营人员采纳下一轮经营建议',
      tool: '结果学习 / 下一轮计划',
      inputs: `${insight.metric} / 本次演示新增事件`,
      rule: '下一轮动作必须引用当前最大流失环节，并由运营人员确认',
      output: `${insight.nextRound}；由区域运营在下一轮草稿中继续确认`,
      confidence: '人工采纳',
      status: 'completed',
      actor: '林冉 / 区域运营',
      humanConfirmed: true,
    })
    showToast('已加入下一轮活动安排，负责人和时间已记录')
  }

  const handleToggleConsent = (key: keyof ConsentState) => {
    const nextValue = !consent[key]
    setConsent((previous) => ({ ...previous, [key]: nextValue }))
    addLog({
      actor: '林冉 / 区域运营',
      kind: 'human',
      action: key === 'service' ? '调整服务记录分析授权' : '调整营销触达授权',
      detail: `${key === 'service' ? '服务记录分析' : '营销触达'}授权已${nextValue ? '开启' : '关闭'}${
        published && key === 'marketing' && !nextValue
          ? '；活动与历史结果保留，后续对外触达暂停'
          : ''
      }`,
    })
    recordAgentStep({
      id: `consent-${key}`,
      title:
        key === 'service' ? '检查服务记录分析授权' : '检查营销触达授权',
      trigger: `人工${nextValue ? '开启' : '关闭'}${key === 'service' ? '服务分析' : '营销触达'}授权`,
      tool: '授权与人工边界检查',
      inputs: `${
        key === 'service' ? '服务记录分析授权' : '营销触达授权'
      }：${nextValue ? '开启' : '关闭'}`,
      rule:
        key === 'marketing'
          ? '营销授权关闭后阻止发布和新的对外触达，历史数据不清除'
          : '未授权时不使用服务记录生成新的经营判断',
      output: nextValue
        ? '该授权已恢复，后续动作仍需人工确认'
        : key === 'marketing'
          ? '居民入口和后续营销动作已暂停，历史记录保留'
          : '不再基于服务记录生成新的分析结果',
      confidence: '人工调整',
      status: nextValue ? 'completed' : 'blocked',
      actor: '林冉 / 区域运营',
      humanConfirmed: true,
    })
    showToast(
      key === 'marketing' && !nextValue
        ? '营销授权已关闭，后续触达已暂停；历史结果保留'
        : key === 'service' && !nextValue
          ? '已关闭服务记录分析授权'
          : '授权设置已更新',
    )
  }

  const handleRoleChange = (nextRole: RoleView) => {
    setRole(nextRole)
    addLog({
      actor: '林冉 / 区域运营',
      kind: 'human',
      action: `切换演示角色视角：${nextRole}`,
      detail: '仅展示角色可见范围，不改变实际账号权限',
    })
    showToast(`已切换到「${nextRole}」视角说明`)
  }

  const handleReset = () => {
    const initial = createInitialDemoState()
    clearChatTimers()
    window.clearTimeout(toastTimerRef.current)
    setView(initial.view)
    setSelectedDemandId(initial.selectedDemandId)
    setSelectedStrategy(initial.selectedStrategy)
    setScenario(initial.scenario)
    setCopyTab(initial.copyTab)
    setCopyDrafts(initial.copyDrafts)
    setPublished(initial.published)
    setConfirmOpen(false)
    setComplianceOpen(false)
    setAgentOpen(false)
    setAiDrawerOpen(false)
    setCampaignOpened(initial.campaignOpened)
    setSandboxTouched(initial.sandboxTouched)
    setLeads(initial.leads)
    setActiveLeadId(initial.activeLeadId)
    setLogs(initial.logs)
    setAiReports(initial.aiReports)
    aiConfirmLocksRef.current.clear()
    setConsent(initial.consent)
    setRole(initial.role)
    setResidentScenario(initial.residentScenario)
    setChatMessages(initial.chatMessages)
    setChatStepIndex(initial.chatStepIndex)
    setAnswers(initial.answers)
    setIsTyping(false)
    setShowFinal(initial.showFinal)
    setChatDraft(initial.chatDraft)
    setBooked(initial.booked)
    setNextRoundAccepted(initial.nextRoundAccepted)
    setAgentSteps(initial.agentSteps)
    setIgnoredLeadIds(initial.ignoredLeadIds)
    setDemoEvents(initial.demoEvents)
    setLiveEventIndex(0)
    showToast('演示数据已重置')
  }

  const navigateTo = (nextView: View) => {
    if (nextView === 'campaign') {
      openCampaign()
      return
    }
    setView(nextView)
  }

  return (
    <div className="app-shell">
      <Sidebar
        view={view}
        onNavigate={navigateTo}
        onOpenCompliance={() => setComplianceOpen(true)}
        newLeadCount={newLeadCount}
      />
      <div className="app-main">
        <Topbar
          view={view}
          onReset={handleReset}
          onOpenCompliance={() => setComplianceOpen(true)}
          onOpenAgent={() => setAgentOpen(true)}
          agentStepCount={agentSteps.length}
          currentTime={currentTime}
        />
        <DemoGuide completion={guideCompletion} onNavigate={navigateTo} />
        <main className="workspace" ref={workspaceRef}>
          <div className="workspace-frame" key={view}>
            {view === 'overview' && (
              <OverviewPage
                selectedDemand={selectedDemand}
                onSelectDemand={setSelectedDemandId}
                onOpenCampaign={openCampaign}
                liveEvent={liveEvents[liveEventIndex]}
                strategy={strategy}
                metrics={impactMetrics}
                published={published}
                guideCompletion={guideCompletion}
              />
            )}
            {view === 'campaign' && (
              <CampaignPage
                strategy={strategy}
                selectedId={selectedStrategy}
                drafts={copyDrafts}
                copyTab={copyTab}
                published={published}
                canPublish={consent.marketing}
                scenario={scenario}
                onSelectScenario={handleSelectScenario}
                onSelectStrategy={handleSelectStrategy}
                onSelectCopyTab={setCopyTab}
                onUpdateCopy={updateCopy}
                onCopy={handleCopy}
                onOpenPublish={handleOpenPublish}
                onGoResident={() => setView('resident')}
              />
            )}
            {view === 'resident' && (
              <ResidentPage
                scenario={residentScenario}
                published={published}
                serviceAvailable={serviceAvailable}
                messages={chatMessages}
                isTyping={isTyping}
                stepIndex={chatStepIndex}
                answers={answers}
                showFinal={showFinal}
                healthScore={healthScore}
                draft={chatDraft}
                booked={booked}
                onScenarioChange={handleScenarioChange}
                onAnswer={handleAnswer}
                onDraftChange={setChatDraft}
                onSend={handleSend}
                onBook={handleBook}
                onGoLeads={() => setView('leads')}
                onOpenCompliance={() => setComplianceOpen(true)}
                onOpenAiAnalysis={() => {
                  if (!consent.service) {
                    showToast('服务记录分析授权已关闭，暂不进行资料分析')
                    return
                  }
                  setAiDrawerOpen(true)
                }}
              />
            )}
            {view === 'leads' && (
              <LeadsPage
                leads={leads}
                activeLead={activeLead}
                marketingAllowed={consent.marketing}
                ignoredLeadIds={ignoredLeadIds}
                onSelectLead={setActiveLeadId}
                onAdvanceLead={handleAdvanceLead}
                onDismissSuggestion={handleDismissSuggestion}
                onCopyScript={handleCopy}
                onReviewLead={handleReviewLead}
              />
            )}
            {view === 'impact' && (
              <ImpactPage
                published={published}
                nextRoundAccepted={nextRoundAccepted}
                metrics={impactMetrics}
                deltas={demoEvents}
                strategy={strategy}
                onAcceptNext={handleAcceptNext}
              />
            )}
          </div>
        </main>
      </div>

      <PublishModal
        open={confirmOpen}
        strategy={strategy}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handlePublish}
      />
      <ComplianceDrawer
        open={complianceOpen}
        logs={logs}
        aiReports={aiReports}
        consent={consent}
        role={role}
        onClose={() => setComplianceOpen(false)}
        onToggleConsent={handleToggleConsent}
        onRoleChange={handleRoleChange}
      />
      <AgentDrawer
        open={agentOpen}
        steps={agentSteps}
        onClose={() => setAgentOpen(false)}
      />
      {aiDrawerOpen && (
        <AiAnalysisDrawer
          serviceAllowed={consent.service}
          marketingAllowed={consent.marketing}
          onClose={() => setAiDrawerOpen(false)}
          onAnalyzed={handleAiAnalyzed}
          onFailed={handleAiFailed}
          onConfirm={handleConfirmAiReport}
        />
      )}
      <div className="toast-layer" aria-live="polite" aria-atomic="true">
        {toast && (
          <div className="toast" key={toast.id}>
            <span className="toast-icon">
              <Icon name="check" size={13} />
            </span>
            {toast.text}
          </div>
        )}
      </div>
    </div>
  )
}
