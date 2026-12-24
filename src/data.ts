import type { AiReport } from './ai'

export type View = 'overview' | 'campaign' | 'resident' | 'leads' | 'impact'

export type DemandId = 'latency' | 'upgrade' | 'router' | 'billing' | 'installation'

export interface Demand {
  id: DemandId
  label: string
  share: number
  delta: number
  color: string
  x: number
  y: number
  size: number
  summary: string
  evidence: Array<{ text: string; meta: string }>
  action: string
}

export const demands: Demand[] = [
  {
    id: 'latency',
    label: '晚间网络卡顿',
    share: 34,
    delta: 12.4,
    color: 'var(--tomato-9)',
    x: 68,
    y: 23,
    size: 30,
    summary: '晚间高流量时段的网络体验问题最集中，适合用免费网络体检作为服务入口。',
    evidence: [
      { text: '晚上八点以后刷视频一直转圈。', meta: '金色港湾 / 3 号楼 / 企微咨询' },
      { text: '孩子上网课，另外两台手机连着就卡。', meta: '金色港湾 / 8 号楼 / 服务回访' },
      { text: '卧室离路由器远一点就掉线。', meta: '金色港湾 / 6 号楼 / 活动留言' },
    ],
    action: '安排「家庭网络健康检测周」',
  },
  {
    id: 'upgrade',
    label: '套餐升级咨询',
    share: 22,
    delta: 4.8,
    color: 'var(--teal-9)',
    x: 80,
    y: 58,
    size: 22,
    summary: '多设备家庭开始主动询问提速与续约，应先用知识库核验资格，再给出可选方案。',
    evidence: [
      { text: '现在的宽带够不够三个人同时用？', meta: '金色港湾 / 2 号楼 / 企微咨询' },
      { text: '有没有适合老用户的提速包？', meta: '金色港湾 / 12 号楼 / 服务回访' },
      { text: '套餐年底到期，想看看升级。', meta: '金色港湾 / 8 号楼 / 活动留言' },
    ],
    action: '检测完成后核对资格，再提供方案对比',
  },
  {
    id: 'router',
    label: '路由器老旧',
    share: 18,
    delta: 7.1,
    color: 'var(--amber-9)',
    x: 26,
    y: 72,
    size: 21,
    summary: '居民主动提到设备使用多年，适合引导自查设备年限、制式与全屋覆盖情况。',
    evidence: [
      { text: '路由器用了五六年了，需要换吗？', meta: '金色港湾 / 6 号楼 / 企微咨询' },
      { text: '家里的旧路由器还能带得动吗？', meta: '金色港湾 / 1 号楼 / 服务回访' },
      { text: '换了新手机，卧室信号还是弱。', meta: '金色港湾 / 8 号楼 / 活动留言' },
    ],
    action: '加入路由器年限自查与组网咨询',
  },
  {
    id: 'billing',
    label: '账单费用疑问',
    share: 14,
    delta: -2.3,
    color: 'var(--indigo-9)',
    x: 20,
    y: 31,
    size: 16,
    summary: '费用问题正在回落，但仍是建立服务信任的入口，适合安排人工客服解释。',
    evidence: [
      { text: '这个月话费怎么比上个月多？', meta: '金色港湾 / 5 号楼 / 账单咨询' },
      { text: '套餐外流量是怎么算的？', meta: '金色港湾 / 2 号楼 / 企微咨询' },
      { text: '能不能帮我看看这个增值包？', meta: '金色港湾 / 12 号楼 / 服务回访' },
    ],
    action: '先解释账单，再决定是否需要业务服务',
  },
  {
    id: 'installation',
    label: '上门检测需求',
    share: 12,
    delta: 3.6,
    color: 'var(--blue-9)',
    x: 51,
    y: 82,
    size: 16,
    summary: '部分居民希望装维上门确认问题，适合提供可选时段并明确检测后再决定业务方案。',
    evidence: [
      { text: '能不能上门帮我看一下网络？', meta: '金色港湾 / 1 号楼 / 服务咨询' },
      { text: '周末可以约师傅测测网速吗？', meta: '金色港湾 / 3 号楼 / 活动留言' },
      { text: '想看看是不是线路的问题。', meta: '金色港湾 / 6 号楼 / 企微咨询' },
    ],
    action: '开放上门检测预约',
  },
]

export type StrategyId = 'health-check' | 'speed-experience' | 'bill-care'

export interface Strategy {
  id: StrategyId
  name: string
  kicker: string
  tagline: string
  activityName: string
  title: string
  description: string
  audience: string
  period: string
  channels: string[]
  partner: string
  risk: string
  metrics: {
    reach: number
    leads: number
    cost: number
    booking: number
    conversion: number
  }
  copies: {
    community: string
    moments: string
    sales: string
  }
  rules: string[]
}

export const strategies: Strategy[] = [
  {
    id: 'health-check',
    name: '家庭网络体检',
    kicker: '服务先行',
    tagline: '先给服务，再谈升级',
    activityName: '家庭网络健康检测周',
    title: '晚上八点，把家里的网理顺。',
    description:
      '以免费网络体检为入口，先帮居民判断设备数量、路由器年限与覆盖问题，再根据检测结果推荐装维预约、全屋 Wi-Fi 或提速服务。',
    audience: '近 30 天提及晚间卡顿、多设备联网的家庭',
    period: '12.24 — 12.30 / 7 天',
    channels: ['企微社群', '活动小程序', '营业员朋友圈'],
    partner: '恒安家电维修、智家体验店',
    risk: '中',
    metrics: { reach: 1680, leads: 86, cost: 27.7, booking: 39, conversion: 45.3 },
    copies: {
      community:
        '【金色港湾｜邻里服务】\n晚上八点后，家里刷视频总卡？\n本周我们为社区家庭开放「网络健康体检」，约 2 分钟在线自查，帮你看看是设备太多、路由器老旧，还是卧室信号穿墙衰减。\n\n体检免费，是否需要提速或组网，检测后再聊。\n点击下方入口，先给家里的网络把把脉。',
      moments:
        '不摆摊，服务照样到家门口。最近不少邻居反馈晚高峰网络卡顿，我们把「家庭网络体检」搬到了线上。2 分钟自查，报告看得懂，需要上门检测再预约。',
      sales:
        '张女士您好，看到您在社区活动里完成了网络体检。报告里提示晚间多设备并发和路由器老旧可能影响体验。想先跟您确认一下：平时卡顿主要在卧室还是客厅？我们可为您预约一次上门检测。',
    },
    rules: [
      '服务入口放在免费体检，资费在检测后再说明',
      '仅触达已授权服务信息的社区居民',
      '不承诺固定网速或一定解决故障',
    ],
  },
  {
    id: 'speed-experience',
    name: '晚间提速体验',
    kicker: '场景转化',
    tagline: '把升级价值讲得更具体',
    activityName: '晚间流畅上网体验周',
    title: '晚高峰，把等待留给晚餐。',
    description:
      '面向晚间视频卡顿、网课不稳定的家庭，以提速体验和套餐对比为入口，先核验线路与套餐资格，再给出可选方案。',
    audience: '近 60 天套餐到期或有提速咨询记录的家庭',
    period: '12.24 — 12.30 / 7 天',
    channels: ['企微一对一', '朋友圈广告', '社群海报'],
    partner: '金色港湾便民服务站',
    risk: '中高',
    metrics: { reach: 1260, leads: 61, cost: 33.4, booking: 24, conversion: 39.3 },
    copies: {
      community:
        '【金色港湾｜畅快上网】\n晚上刷剧总缓冲，网课也断断续续？\n「晚间流畅上网体验周」开放预约。先查线路和套餐资格，再看是否需要提速，不让您为用不上的套餐买单。\n\n名额按楼栋分批开放，点击查看适用条件。',
      moments:
        '晚高峰的卡顿，有办法先查清楚。参加晚间流畅上网体验周，先核验线路条件，再选择适合自己的宽带方案。',
      sales:
        '张先生您好，看到您咨询过晚间视频卡顿。想先确认一下您现在的宽带速率和主要上网时段，我们核对线路条件后，再给您看是否适合提速。',
    },
    rules: [
      '先核验宽带资源与套餐资格，再展示可选方案',
      '体验期与资费表述必须来自产品知识库',
      '不向明确拒绝营销的用户推送',
    ],
  },
  {
    id: 'bill-care',
    name: '账单关怀回访',
    kicker: '信任经营',
    tagline: '先把账单说清楚',
    activityName: '邻里账单关怀周',
    title: '把每一笔话费，讲得明明白白。',
    description:
      '面向近期查看账单、咨询扣费的家庭，用账单解释与费用体检建立信任，再看是否需要其他服务；费用争议直接转人工。',
    audience: '近 30 天有账单查询或费用咨询记录的家庭',
    period: '12.24 — 12.30 / 7 天',
    channels: ['企微服务消息', '短信服务通知', '社群答疑'],
    partner: '社区便民服务商户',
    risk: '低',
    metrics: { reach: 840, leads: 34, cost: 41.2, booking: 11, conversion: 32.4 },
    copies: {
      community:
        '【金色港湾｜明白消费】\n这个月话费有疑问？我们整理了社区里最常问的 6 个账单问题：套餐外流量、增值包、优惠到期。\n\n本周开放「账单关怀」在线答疑，先帮您把每一笔费用看明白。',
      moments:
        '账单不该是一道阅读理解题。邻里账单关怀周，把套餐、优惠期和增值包逐项讲清楚。',
      sales:
        '刘女士您好，看到您对本月账单有疑问。我先帮您核对套餐内流量、增值包和优惠期，如果有争议我们会直接转人工处理。',
    },
    rules: [
      '费用争议、投诉和隐私问题直接转人工',
      '不把账单解释作为营销推荐的前置条件',
      '所有费用说明引用账单与知识库原文',
    ],
  },
]

export type LeadStatus = 'new' | 'following' | 'scheduled' | 'completed'

export interface Lead {
  id: string
  name: string
  initial: string
  status: LeadStatus
  need: string
  source: string
  time: string
  score: '高' | '中'
  assignee: string
  summary: string
  evidence: string[]
  nextStep: string
  script: string
  appointment?: string
  aiReport?: AiReport
}

export const statusMeta: Record<LeadStatus, { label: string; color: string }> = {
  new: { label: '新线索', color: 'var(--tomato-9)' },
  following: { label: '待跟进', color: 'var(--amber-9)' },
  scheduled: { label: '已预约', color: 'var(--teal-9)' },
  completed: { label: '已办理', color: 'var(--indigo-9)' },
}

export const initialLeads: Lead[] = [
  {
    id: 'lead-zhao',
    name: '赵女士',
    initial: '赵',
    status: 'new',
    need: '宽带提速 / 续约',
    source: '企微服务群',
    time: '今天 10:24',
    score: '高',
    assignee: '李珂',
    summary: '现有宽带晚间看视频卡顿，套餐本月到期，想了解老用户的续约与提速方案。',
    evidence: ['晚上看视频总卡', '套餐这个月底到期', '想了解有没有适合的提速包'],
    nextStep: '今天 16:00 前完成首次联系',
    script:
      '赵女士您好，看到您咨询宽带续约和晚间卡顿。我先帮您核对当前套餐和线路条件，再看是否需要提速，不急的话也可以先做一次网络体检。',
  },
  {
    id: 'lead-chen',
    name: '陈先生',
    initial: '陈',
    status: 'following',
    need: '卧室信号弱',
    source: '历史服务工单',
    time: '昨天 19:40',
    score: '中',
    assignee: '李珂',
    summary: '客厅网络正常，卧室夜间视频卡顿，路由器已使用 4 年。',
    evidence: ['卧室刷视频卡', '路由器用了四年', '客厅信号正常'],
    nextStep: '等待确认上门检测时间',
    script:
      '陈先生您好，您之前提到卧室夜间刷视频会卡。我们建议先做一次上门检测，看看是穿墙覆盖问题还是路由器年限较长，检测后再决定是否需要调整组网。',
  },
  {
    id: 'lead-liu',
    name: '刘女士',
    initial: '刘',
    status: 'scheduled',
    need: '全屋 Wi-Fi 组网',
    source: '社区活动',
    time: '12月22日',
    score: '高',
    assignee: '周航',
    summary: '复式户型，卧室和书房覆盖较弱，已完成授权并预约上门检测。',
    evidence: ['楼上书房经常掉线', '希望全屋覆盖', '已同意上门检测'],
    nextStep: '装维上门检测',
    appointment: '12月24日 14:00–16:00',
    script:
      '刘女士您好，和您确认一下 12 月 24 日下午的上门检测。师傅会先测各房间信号，再给您说明适合的组网方式。',
  },
]

export interface AuditEntry {
  id: string
  time: string
  actor: string
  kind: 'auto' | 'human'
  action: string
  detail: string
}

export const initialLogs: AuditEntry[] = [
  {
    id: 'log-1',
    time: '09:12',
    actor: '社区运营',
    kind: 'auto',
    action: '读取 1,284 条授权服务记录',
    detail: '仅使用已授权的脱敏服务主题与主动咨询内容',
  },
  {
    id: 'log-2',
    time: '09:13',
    actor: '社区运营',
    kind: 'auto',
    action: '整理 5 类居民反馈',
    detail: '晚间网络卡顿反馈占 34%，已归入居民服务记录',
  },
  {
    id: 'log-3',
    time: '09:14',
    actor: '林冉 / 区域运营',
    kind: 'human',
    action: '查看金色港湾居民反馈',
    detail: '只读操作，未触发对外触达',
  },
]

export interface ChatOption {
  label: string
  detail: string
  deduction: number
  finding: string
}

export interface ChatStep {
  id: 'devices' | 'router' | 'coverage'
  question: string
  options: ChatOption[]
}

export const chatSteps: ChatStep[] = [
  {
    id: 'devices',
    question: '我先帮您做一次家庭网络体检，大约 2 分钟。晚上家里大概有几台设备同时联网？',
    options: [
      { label: '1–2 台', detail: '设备较少', deduction: 0, finding: '联网设备较少，带宽压力不明显' },
      { label: '3–4 台', detail: '中等负载', deduction: 4, finding: '晚间多设备并发时会带来一定压力' },
      {
        label: '5 台以上',
        detail: '高并发',
        deduction: 12,
        finding: '晚间多设备并发，带宽与无线承载压力较大',
      },
    ],
  },
  {
    id: 'router',
    question: '家里的路由器大概用了多久？',
    options: [
      { label: '不到 1 年', detail: '较新', deduction: 0, finding: '路由器较新，设备老化风险不高' },
      { label: '1–3 年', detail: '正常年限', deduction: 5, finding: '路由器使用 1–3 年，建议检查 Wi-Fi 制式' },
      {
        label: '3 年以上',
        detail: '建议检查',
        deduction: 12,
        finding: '路由器使用超过 3 年，建议检查制式与老化情况',
      },
    ],
  },
  {
    id: 'coverage',
    question: '主要在哪个位置觉得网络卡？',
    options: [
      { label: '客厅', detail: '近路由器', deduction: 2, finding: '客厅也有卡顿，建议排查线路与设备状态' },
      {
        label: '卧室',
        detail: '穿墙场景',
        deduction: 8,
        finding: '卧室穿墙衰减可能影响信号，重点检查卧室覆盖',
      },
      {
        label: '全屋',
        detail: '多区域',
        deduction: 12,
        finding: '全屋多区域卡顿，建议优先上门检测线路与组网',
      },
    ],
  },
]

export const impactData = {
  baseline: {
    label: '线下摆摊',
    reach: 120,
    consultations: 42,
    leads: 24,
    bookings: 11,
    deals: 7,
    cost: 880,
    hours: 16,
    costPerLead: 36.7,
  },
  online: {
    label: '线上经营',
    reach: 1680,
    consultations: 236,
    leads: 86,
    bookings: 39,
    deals: 22,
    cost: 2380,
    hours: 9,
    costPerLead: 27.7,
  },
}

export const auditInitial = {
  serviceConsent: true,
  marketingConsent: true,
}
