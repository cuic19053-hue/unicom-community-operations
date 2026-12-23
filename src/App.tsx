import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, ReactNode } from 'react'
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

type CopyKind = keyof Strategy['copies']
type CopyDrafts = Record<StrategyId, Record<CopyKind, string>>
type ResidentScenario = 'health' | 'complaint'
type RoleView = '区域运营' | '营业员' | '服务主管'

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
  currentTime,
}: {
  view: View
  onReset: () => void
  onOpenCompliance: () => void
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

const traceSteps = [
  '查看居民反馈',
  '发布线上获客活动',
  '跟进有效咨询',
  '记录预约和办理结果',
]

const liveEvents: LiveEvent[] = [
  { text: '张女士完成家庭网络体检', meta: '3 号楼 / 待跟进', time: '刚刚' },
  { text: '恒安家电维修确认加入体检周', meta: '合作商户 / 联营活动', time: '1 分钟前' },
  { text: '晚间卡顿反馈新增 6 条', meta: '居民反馈 / 近 14 天', time: '3 分钟前' },
]

function OverviewPage({
  selectedDemand,
  onSelectDemand,
  onOpenCampaign,
  activeTraceStep,
  liveEvent,
}: {
  selectedDemand: Demand
  onSelectDemand: (id: DemandId) => void
  onOpenCampaign: () => void
  activeTraceStep: number
  liveEvent: LiveEvent
}) {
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
            <strong>家庭网络体检周</strong>
            <em>进行中</em>
          </div>
          <p>
            通过线上体检，获取提速、组网和上门服务咨询
          </p>
        </div>
        <div className="brief-stat">
          <span className="brief-label">触达居民</span>
          <strong>1,680</strong>
          <small>户</small>
        </div>
        <div className="brief-stat">
          <span className="brief-label">有效咨询</span>
          <strong className="red-number">236</strong>
          <small>次</small>
        </div>
        <div className="brief-stat brief-state">
          <span className="brief-label">待跟进</span>
          <strong>86</strong>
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
              <span>联动活动：家庭网络体检周</span>
            </div>
          </section>

          <section className="panel trace-panel" aria-labelledby="trace-title">
            <div className="panel-head compact">
              <div>
                <h2 id="trace-title">获客进度</h2>
              </div>
              <span className="trace-live">
                {activeTraceStep < traceSteps.length
                  ? `进行中 ${activeTraceStep + 1} / ${traceSteps.length}`
                  : '等待发布'}
              </span>
            </div>
            <ol className="trace-list">
              {traceSteps.map((step, index) => (
                <li
                  key={step}
                  className={index < activeTraceStep ? 'done' : index === activeTraceStep ? 'active' : 'queued'}
                >
                  <span className="trace-node">
                    {index < activeTraceStep && <Icon name="check" size={11} />}
                    {index === activeTraceStep && <Icon name="clock" size={11} />}
                  </span>
                  <span>{step}</span>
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
          <h2>家庭网络体检周</h2>
          <p>
            让居民先完成自查，再把提速、组网和上门检测需求带回客户跟进。
          </p>
        </div>
        <div className="ribbon-facts">
          <div>
            <span>居民入口</span>
            <strong>企微服务群</strong>
          </div>
          <div>
            <span>合作商户</span>
            <strong>3 家</strong>
          </div>
          <div>
            <span>目标咨询</span>
            <strong>236 次</strong>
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
  onSelectStrategy: (id: StrategyId) => void
  onSelectCopyTab: (tab: CopyKind) => void
  onUpdateCopy: (value: string) => void
  onCopy: (value: string) => void
  onOpenPublish: () => void
  onGoResident: () => void
}) {
  const strategyIndex = strategies.findIndex((item) => item.id === selectedId) + 1
  const currentCopy = drafts[selectedId][copyTab]
  const publishBlocked = !published && !canPublish

  return (
    <section className="page campaign-page" aria-labelledby="campaign-title">
      <PageIntro
        context="活动获客"
        title="把居民需求变成获客入口。"
        titleId="campaign-title"
        description="确认活动内容、合作商户和居民入口后发布。"
        aside={
          <div className={`state-banner ${published ? 'success' : 'pending'}`}>
            <span className="state-dot" />
            <div>
              <small>当前状态</small>
            <strong>{published ? '已发布 / 居民入口已开' : '未发布 / 等待确认'}</strong>
            </div>
          </div>
        }
      />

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
                <h2 id="strategy-title">选择获客活动</h2>
                <p>7 天模拟测算</p>
              </div>
              <span className="sim-chip">模拟</span>
            </div>
            <div className="strategy-list">
              {strategies.map((item) => {
                const active = item.id === selectedId
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`strategy-option ${active ? 'active' : ''}`}
                    onClick={() => onSelectStrategy(item.id)}
                    aria-pressed={active}
                  >
                    <span className="strategy-radio" aria-hidden="true" />
                    <div className="strategy-body">
                      <div className="strategy-title-row">
                        <strong>{item.name}</strong>
                        <span>{item.kicker}</span>
                      </div>
                      <p>{item.tagline}</p>
                      <div className="strategy-metrics">
                        <span>
                          <b>{formatNumber(item.metrics.reach)}</b>触达
                        </span>
                        <span>
                          <b>{item.metrics.leads}</b>有效线索
                        </span>
                        <span>
                          <b>¥{item.metrics.cost}</b>单线索成本
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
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
            className={`publish-panel ${published ? 'published' : ''} ${
              publishBlocked ? 'blocked' : ''
            }`}
          >
            <div>
              <span className="publish-kicker">
                {published ? '活动已上线' : publishBlocked ? '授权边界' : '最后一步'}
              </span>
              <h3>
                {published
                  ? '居民入口已经开启。'
                  : publishBlocked
                    ? '营销授权已暂停。'
                    : '确认内容后再发布。'}
              </h3>
              <p>
                {published
                  ? '下一步查看居民会话，跟进张女士的体检结果。'
                  : publishBlocked
                    ? '草稿已保留。请先在「权限与记录」中恢复营销触达授权，再由人工确认发布。'
                    : '发布后，居民可以从活动入口完成体检并预约上门。操作人和时间会写入记录。'}
              </p>
            </div>
            {published ? (
              <button type="button" className="btn btn-light" onClick={onGoResident}>
                查看居民会话
                <Icon name="arrow" size={17} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={publishBlocked}
                onClick={onOpenPublish}
              >
                {publishBlocked ? '等待恢复营销授权' : '确认并发布'}
                {!publishBlocked && <Icon name="arrow" size={17} />}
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
}: {
  scenario: ResidentScenario
  published: boolean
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
              <span className={`service-state ${published ? 'live' : 'draft'}`}>
                <i />
                {published ? '活动服务中' : '草稿预览'}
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
                      disabled={isTyping}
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
                      disabled={isTyping}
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
                  disabled={isTyping || showFinal}
                  placeholder={
                    showFinal
                      ? '体检已完成，可在右侧预约上门检测'
                      : currentStep
                        ? '也可以直接说说家里的情况…'
                        : '请稍候…'
                  }
                  aria-label="输入居民消息"
                />
                <button
                  type="submit"
                  className="send-button"
                  disabled={isTyping || showFinal || !draft.trim()}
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
                disabled={!showFinal}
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
]

function LeadsPage({
  leads,
  activeLead,
  onSelectLead,
  onAdvanceLead,
  onCopyScript,
  onReviewLead,
}: {
  leads: Lead[]
  activeLead: Lead
  onSelectLead: (id: string) => void
  onAdvanceLead: (lead: Lead) => void
  onCopyScript: (script: string) => void
  onReviewLead: (lead: Lead) => void
}) {
  const newCount = leads.filter((lead) => lead.status === 'new').length
  const primaryLabel =
    activeLead.status === 'new'
      ? '确认跟进'
      : activeLead.status === 'following'
        ? '标记已预约'
        : '预约已确认'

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
                      {lead.status === 'new' && <span className="ai-new-tag">新咨询</span>}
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

          <div className="detail-section">
            <span className="detail-label">客户需求</span>
            <p className="detail-summary">{activeLead.summary}</p>
            <div className="evidence-tags">
              {activeLead.evidence.map((item) => (
                <span key={item}>“{item}”</span>
              ))}
            </div>
          </div>

          <div className="next-action-box">
            <span className="next-action-icon">
              <Icon name="clock" size={17} />
            </span>
            <div>
              <small>下一步</small>
              <strong>{activeLead.nextStep}</strong>
              {activeLead.appointment && (
                <span className="appointment-time">{activeLead.appointment}</span>
              )}
            </div>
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
              disabled={activeLead.status === 'scheduled'}
              onClick={() => onAdvanceLead(activeLead)}
            >
              {primaryLabel}
              {activeLead.status !== 'scheduled' && <Icon name="arrow" size={16} />}
              {activeLead.status === 'scheduled' && <Icon name="check" size={16} />}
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
  onAcceptNext,
}: {
  published: boolean
  nextRoundAccepted: boolean
  onAcceptNext: () => void
}) {
  const { baseline, online } = impactData
  const funnel = [
    { label: '活动触达', value: online.reach, width: 100, next: '—', color: 'var(--slate-12)' },
    {
      label: '发起咨询',
      value: online.consultations,
      width: 74,
      next: '14.0%',
      color: 'var(--slate-10)',
    },
    {
      label: '有效线索',
      value: online.leads,
      width: 58,
      next: '36.4%',
      color: 'var(--teal-9)',
    },
    {
      label: '预约检测',
      value: online.bookings,
      width: 42,
      next: '45.3%',
      color: 'var(--amber-9)',
    },
    {
      label: '完成办理',
      value: online.deals,
      width: 30,
      next: '56.4%',
      color: 'var(--tomato-9)',
    },
  ]
  const leadRate = ((online.leads / online.reach) * 100).toFixed(1)
  const bookingRate = ((online.bookings / online.leads) * 100).toFixed(1)
  const dealRate = ((online.deals / online.bookings) * 100).toFixed(1)
  const savedHours = ((baseline.hours - online.hours) / baseline.hours) * 100
  const savedCost = ((baseline.costPerLead - online.costPerLead) / baseline.costPerLead) * 100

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
            <span>{published ? '7 日模拟回收数据' : '活动前经营沙盘'}</span>
          </div>
        }
      />

      <section className="kpi-ledger" aria-label="核心经营指标">
        <div className="ledger-cell main">
          <span className="ledger-label">活动触达</span>
          <div className="ledger-number-row">
            <strong>{formatNumber(online.reach)}</strong>
            <small>户</small>
          </div>
          <p>
            摆摊基线 {baseline.reach} 户
            <span className="positive">+{formatNumber(online.reach - baseline.reach)}</span>
          </p>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">有效线索</span>
          <div className="ledger-number-row">
            <strong>{online.leads}</strong>
            <small>条</small>
          </div>
          <p>
            摆摊基线 {baseline.leads} 条<span className="positive">+{online.leads - baseline.leads}</span>
          </p>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">单有效线索成本</span>
          <div className="ledger-number-row">
            <strong>¥{online.costPerLead}</strong>
          </div>
          <p>
            摆摊基线 ¥{baseline.costPerLead}
            <span className="positive">↓{savedCost.toFixed(1)}%</span>
          </p>
        </div>
        <div className="ledger-cell">
          <span className="ledger-label">人员投入工时</span>
          <div className="ledger-number-row">
            <strong>{online.hours}</strong>
            <small>小时</small>
          </div>
          <p>
            摆摊基线 {baseline.hours} 小时
            <span className="positive">↓{savedHours.toFixed(1)}%</span>
          </p>
        </div>
      </section>

      <div className="impact-grid">
        <section className="panel funnel-panel" aria-labelledby="funnel-title">
          <div className="panel-head compact">
            <div>
              <h2 id="funnel-title">线上经营漏斗</h2>
              <p>7 天活动模拟数据</p>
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
              有效线索成本 <strong>¥{online.costPerLead}</strong>
            </span>
          </div>
        </section>

        <section className="panel review-panel" aria-labelledby="review-title">
          <div className="review-head">
            <span className="review-mark">
              <Icon name="clipboard" size={16} />
            </span>
            <div>
              <span>结果回看</span>
              <h2 id="review-title">预约环节，是下一轮要补的地方。</h2>
            </div>
          </div>
          <p className="review-lede">
            31.8% 的居民看完健康报告后没有预约。追问反馈里，顾虑主要来自“要不要花钱”和“上门后会不会被推销”。
          </p>
          <div className="review-findings">
            <div className="review-finding">
              <span className="finding-tag red">话术</span>
              <div>
                <strong>把“免费检测，检测后再谈方案”放在报告首屏</strong>
                <p>资费解释后移，先让居民明确上门检测不会直接产生费用。</p>
              </div>
            </div>
            <div className="review-finding">
              <span className="finding-tag amber">时机</span>
              <div>
                <strong>把晚间内容触达集中在 19:30 前后</strong>
                <p>19:00–21:00 的咨询占 63%，此时发社群提醒比白天更自然。</p>
              </div>
            </div>
            <div className="review-finding">
              <span className="finding-tag teal">人群</span>
              <div>
                <strong>优先回访提到卧室弱覆盖的授权用户</strong>
                <p>这一组的预约率达到 58.9%，是全社区最容易理解服务的家庭。</p>
              </div>
            </div>
          </div>
          <div className={`next-round-box ${nextRoundAccepted ? 'accepted' : ''}`}>
            <div>
            <small>下一轮安排</small>
              <strong>{nextRoundAccepted ? '已加入下一轮活动计划' : '先检测，后方案'}</strong>
              <p>
                {nextRoundAccepted
                  ? '已加入活动安排，并记录负责人和时间。'
                  : '保留免费检测作为入口，淡化套餐名称，把上门后的办理选择讲清楚。'}
              </p>
            </div>
            <button
              type="button"
              className={nextRoundAccepted ? 'btn btn-success' : 'btn btn-dark'}
              disabled={nextRoundAccepted}
              onClick={onAcceptNext}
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
  consent,
  role,
  onClose,
  onToggleConsent,
  onRoleChange,
}: {
  open: boolean
  logs: AuditEntry[]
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

export default function App() {
  const [view, setView] = useState<View>('overview')
  const [selectedDemandId, setSelectedDemandId] = useState<DemandId>('latency')
  const [selectedStrategy, setSelectedStrategy] = useState<StrategyId>('health-check')
  const [copyTab, setCopyTab] = useState<CopyKind>('community')
  const [copyDrafts, setCopyDrafts] = useState<CopyDrafts>(createCopyDrafts)
  const [published, setPublished] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [complianceOpen, setComplianceOpen] = useState(false)
  const [campaignOpened, setCampaignOpened] = useState(false)
  const [leads, setLeads] = useState<Lead[]>(initialLeads)
  const [activeLeadId, setActiveLeadId] = useState('lead-zhao')
  const [logs, setLogs] = useState<AuditEntry[]>(initialLogs)
  const [consent, setConsent] = useState<ConsentState>({
    service: true,
    marketing: true,
  })
  const [role, setRole] = useState<RoleView>('区域运营')
  const [residentScenario, setResidentScenario] = useState<ResidentScenario>('health')
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(initialChatMessages)
  const [chatStepIndex, setChatStepIndex] = useState(0)
  const [answers, setAnswers] = useState<Array<ChatOption & { stepId: ChatStep['id'] }>>([])
  const [isTyping, setIsTyping] = useState(false)
  const [showFinal, setShowFinal] = useState(false)
  const [chatDraft, setChatDraft] = useState('')
  const [booked, setBooked] = useState(false)
  const [nextRoundAccepted, setNextRoundAccepted] = useState(false)
  const [currentTime, setCurrentTime] = useState(nowTime)
  const [activeTraceStep, setActiveTraceStep] = useState(traceSteps.length - 1)
  const [liveEventIndex, setLiveEventIndex] = useState(0)
  const [toast, setToast] = useState<ToastState | null>(null)
  const timersRef = useRef<number[]>([])
  const toastTimerRef = useRef<number | undefined>(undefined)
  const workspaceRef = useRef<HTMLElement>(null)

  const selectedDemand =
    demands.find((demand) => demand.id === selectedDemandId) ?? demands[0]
  const strategy =
    strategies.find((item) => item.id === selectedStrategy) ?? strategies[0]
  const activeLead = leads.find((lead) => lead.id === activeLeadId) ?? leads[0]
  const newLeadCount = leads.filter((lead) => lead.status === 'new').length
  const healthScore = useMemo(
    () => 90 - answers.reduce((total, answer) => total + answer.deduction, 0),
    [answers],
  )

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
    const traceTimer = window.setInterval(() => {
      setActiveTraceStep((previous) =>
        previous >= traceSteps.length ? 0 : previous + 1,
      )
    }, 2600)
    const eventTimer = window.setInterval(() => {
      setLiveEventIndex((previous) => (previous + 1) % liveEvents.length)
    }, 4200)

    return () => {
      window.clearInterval(clockTimer)
      window.clearInterval(traceTimer)
      window.clearInterval(eventTimer)
    }
  }, [])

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
    if (!consent.marketing) {
      showToast('营销授权已关闭，请先恢复授权再安排活动')
      return
    }
    setView('campaign')
    if (!campaignOpened) {
      setCampaignOpened(true)
      addLog({
        actor: '社区运营',
        kind: 'auto',
        action: '准备 3 套活动内容',
        detail: '按居民反馈、活动规则和服务范围整理，等待确认',
      })
    }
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

  const handlePublish = () => {
    if (!consent.marketing) {
      setConfirmOpen(false)
      showToast('营销授权已关闭，活动暂不可发布')
      return
    }
    if (!published) {
      setPublished(true)
      addLog({
        actor: '林冉 / 区域运营',
        kind: 'human',
        action: `人工确认并发布《${strategy.activityName}》`,
        detail: `活动周期 ${strategy.period}；已核对服务范围、资费表述与授权人群`,
      })
    }
    setConfirmOpen(false)
    showToast('活动已发布，居民入口已开启')
  }

  const handleAnswer = (answer: ChatOption, step: ChatStep) => {
    if (isTyping || showFinal || residentScenario !== 'health') return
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
      }
      setIsTyping(false)
    }, 760)
  }

  const handleSend = () => {
    const text = chatDraft.trim()
    if (!text || isTyping || showFinal || residentScenario !== 'health') return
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
    const summaryAnswers = answers.map((answer) => answer.label)
    const newLead: Lead = {
      id: 'lead-zhang',
      name: '张女士',
      initial: '张',
      status: 'new',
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
      nextStep: '今天 17:30 前确认上门时间',
      script:
        '张女士您好，看到您刚完成了家庭网络体检。报告里提示晚间多设备并发和卧室信号覆盖可能影响体验。我们想先和您确认上门检测时间，检测免费，是否需要调整组网或提速，等检测后再向您说明。',
    }
    setLeads((previous) => [newLead, ...previous.filter((lead) => lead.id !== newLead.id)])
    setActiveLeadId(newLead.id)
    setBooked(true)
    addLog({
      actor: '社区运营',
      kind: 'auto',
      action: '登记体检预约 L-0417 并分配营业员',
      detail: `张女士已完成授权，健康评分 ${healthScore}，需求摘要与脱敏字段已写入`,
    })
    showToast('已登记预约 L-0417，分配给营业员李珂')
  }

  const handleScenarioChange = (next: ResidentScenario) => {
    if (next === residentScenario) return
    if (next === 'complaint') {
      addLog({
        actor: '社区运营',
        kind: 'auto',
        action: '登记投诉并暂停业务推荐',
        detail: '已停止营销话术，仅保留必要问题摘要，并转交服务主管王敏优先处理',
      })
    }
    setResidentScenario(next)
  }

  const handleAdvanceLead = (lead: Lead) => {
    if (lead.status === 'new') {
      setLeads((previous) =>
        previous.map((item) =>
          item.id === lead.id ? { ...item, status: 'following' as LeadStatus } : item,
        ),
      )
      addLog({
        actor: '李珂 / 社区营业员',
        kind: 'human',
        action: `确认跟进线索 ${lead.name}`,
        detail: `已人工确认居民情况，记录进入待跟进阶段；下一步：${lead.nextStep}`,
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
                appointment: '12月24日 10:00–12:00',
                nextStep: '装维上门检测',
              }
            : item,
        ),
      )
      addLog({
        actor: '李珂 / 社区营业员',
        kind: 'human',
        action: `确认预约线索 ${lead.name}`,
        detail: '预约时间 12月24日 10:00–12:00；装维周航已收到任务',
      })
      showToast('预约已确认，装维周航已收到任务')
    }
  }

  const handleReviewLead = (lead: Lead) => {
    addLog({
      actor: '李珂 / 社区营业员',
      kind: 'human',
      action: `转人工复核线索 ${lead.name}`,
      detail: '营业员请求服务主管复核需求摘要与推荐依据',
    })
    showToast('已转交服务主管复核，操作已记录')
  }

  const handleAcceptNext = () => {
    if (nextRoundAccepted) return
    setNextRoundAccepted(true)
    addLog({
      actor: '林冉 / 区域运营',
      kind: 'human',
      action: '确定下一轮活动安排',
      detail: '安排：先检测，后方案；报告首屏突出免费检测与检测后再说明资费',
    })
    showToast('已加入下一轮活动安排，负责人和时间已记录')
  }

  const handleToggleConsent = (key: keyof ConsentState) => {
    const nextValue = !consent[key]
    setConsent((previous) => ({ ...previous, [key]: nextValue }))
    if (key === 'marketing' && !nextValue && published) {
      setPublished(false)
    }
    addLog({
      actor: '林冉 / 区域运营',
      kind: 'human',
      action: key === 'service' ? '调整服务记录分析授权' : '调整营销触达授权',
      detail: `${key === 'service' ? '服务记录分析' : '营销触达'}授权已${nextValue ? '开启' : '关闭'}`,
    })
    showToast(
      key === 'marketing' && !nextValue
        ? '营销授权已关闭，后续业务推荐会暂停'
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
    clearChatTimers()
    window.clearTimeout(toastTimerRef.current)
    setView('overview')
    setSelectedDemandId('latency')
    setSelectedStrategy('health-check')
    setCopyTab('community')
    setCopyDrafts(createCopyDrafts())
    setPublished(false)
    setConfirmOpen(false)
    setComplianceOpen(false)
    setCampaignOpened(false)
    setLeads(initialLeads)
    setActiveLeadId('lead-zhao')
    setLogs(initialLogs)
    setConsent({ service: true, marketing: true })
    setRole('区域运营')
    setResidentScenario('health')
    setChatMessages(initialChatMessages)
    setChatStepIndex(0)
    setAnswers([])
    setIsTyping(false)
    setShowFinal(false)
    setChatDraft('')
    setBooked(false)
    setNextRoundAccepted(false)
    setActiveTraceStep(traceSteps.length - 1)
    setLiveEventIndex(0)
    showToast('演示数据已重置')
  }

  return (
    <div className="app-shell">
      <Sidebar
        view={view}
        onNavigate={setView}
        onOpenCompliance={() => setComplianceOpen(true)}
        newLeadCount={newLeadCount}
      />
      <div className="app-main">
        <Topbar
          view={view}
          onReset={handleReset}
          onOpenCompliance={() => setComplianceOpen(true)}
          currentTime={currentTime}
        />
        <main className="workspace" ref={workspaceRef}>
          <div className="workspace-frame" key={view}>
            {view === 'overview' && (
              <OverviewPage
                selectedDemand={selectedDemand}
                onSelectDemand={setSelectedDemandId}
                onOpenCampaign={openCampaign}
                activeTraceStep={activeTraceStep}
                liveEvent={liveEvents[liveEventIndex]}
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
                onSelectStrategy={setSelectedStrategy}
                onSelectCopyTab={setCopyTab}
                onUpdateCopy={updateCopy}
                onCopy={handleCopy}
                onOpenPublish={() => setConfirmOpen(true)}
                onGoResident={() => setView('resident')}
              />
            )}
            {view === 'resident' && (
              <ResidentPage
                scenario={residentScenario}
                published={published}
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
              />
            )}
            {view === 'leads' && (
              <LeadsPage
                leads={leads}
                activeLead={activeLead}
                onSelectLead={setActiveLeadId}
                onAdvanceLead={handleAdvanceLead}
                onCopyScript={handleCopy}
                onReviewLead={handleReviewLead}
              />
            )}
            {view === 'impact' && (
              <ImpactPage
                published={published}
                nextRoundAccepted={nextRoundAccepted}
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
        consent={consent}
        role={role}
        onClose={() => setComplianceOpen(false)}
        onToggleConsent={handleToggleConsent}
        onRoleChange={handleRoleChange}
      />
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
