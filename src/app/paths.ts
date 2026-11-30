/** App URLs, so screens never hard-code paths. */
export const paths = {
  landing: '/',
  signIn: '/signin',
  signUp: '/signup',
  /** After sign-up: connect the counter box and scale. */
  setup: '/app/setup',
  home: '/app',
  orders: '/app/orders',
  karigars: '/app/karigars',
  addKarigar: '/app/karigars/new',
  settle: '/app/settle',
  issueWho: '/app/issue',
  issueTerms: '/app/issue/terms',
  issueWeigh: '/app/issue/weigh',
  issueDone: '/app/issue/done',
  receive: '/app/receive',
  receivePiece: '/app/receive/piece',
  receiveScrap: '/app/receive/scrap',
  receiveResult: '/app/receive/result',
  settings: '/app/settings',
  handover: '/app/handover',
  handoverGive: '/app/handover/give',
  handoverReceive: '/app/handover/receive',
  people: '/app/people',
  deadlines: '/app/deadlines',
  accounts: '/app/accounts',
} as const

export const karigarPaths = {
  account: (id: string) => `/app/karigars/${encodeURIComponent(id)}`,
  record: (id: string) => `/app/karigars/${encodeURIComponent(id)}/record`,
  /** Flow 6: what the karigar sees on his own channel. */
  view: (id: string) => `/app/karigars/${encodeURIComponent(id)}/view`,
}

export const settlePaths = {
  statement: (karigarId: string) => `/app/settle/${encodeURIComponent(karigarId)}`,
}

/** "#A-118" ↔ URL segment "A-118". */
const seg = (orderNo: string) => encodeURIComponent(orderNo.replace(/^#/, ''))
export const orderNoFromParam = (param: string | undefined) => (param ? `#${param}` : '')

export const orderPaths = {
  detail: (orderNo: string) => `/app/orders/${seg(orderNo)}`,
  risk: (orderNo: string) => `/app/orders/${seg(orderNo)}/risk`,
  customer: (orderNo: string) => `/app/orders/${seg(orderNo)}/customer`,
  /** Receive flow with the job preselected. */
  receive: (orderNo: string) => `/app/receive?order=${seg(orderNo)}`,
}
