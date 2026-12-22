export type MobileUser = {
  id: string | number;
  email: string;
};

export type MobileSession = {
  token: string;
  expiresAt: number;
  user: MobileUser;
  timezone: string;
  serverUrl: string;
};

export type LedgerRecord = {
  id: string;
  kind: "expense" | "income";
  amountCents: number;
  category: string;
  note: string;
  occurredAt: number;
};

export type TodoItem = {
  id: string;
  title: string;
  completed: boolean;
  date?: string;
  source?: string;
  remindAt?: number;
  createdAt: number;
};

export type ScheduledTodo = {
  id: string;
  title: string;
  date: string;
  remindAt?: number;
  createdAt: number;
};

export type ProjectStatus = "todo" | "inProgress" | "verify" | "done";

export type ProjectSummary = {
  id: string;
  name: string;
  description?: string;
  doneCount: number;
  totalCount: number;
};

export type ProjectItem = {
  id: string;
  projectId: string;
  title: string;
  note?: string;
  status: ProjectStatus;
};

export type HomeProjectSummary = {
  projectCount: number;
  inProgressCount: number;
  doneCount: number;
};

export type HomeOverview = {
  today: string;
  timezone: string;
  ledger: {
    month: string;
    monthExpenseCents: number;
    monthIncomeCents: number;
    todayExpenseCents: number;
    last7Days: Array<{ date: string; expenseCents: number }>;
  };
  todos: {
    completedCount: number;
    totalCount: number;
    openItems: TodoItem[];
  };
  projects: ProjectSummary[];
  projectSummary?: HomeProjectSummary;
};

export type LedgerResponse = {
  mode: "month" | "year";
  month?: string;
  year?: number;
  expenseCents: number;
  incomeCents: number;
  balanceCents: number;
  totalCount?: number;
  categories?: {
    expense: string[];
    income: string[];
  };
  daily?: Record<string, { expenseCents: number; incomeCents: number }>;
  records?: LedgerRecord[];
  months?: Array<{
    month: number;
    expenseCents: number;
    incomeCents: number;
    expenseCount: number;
    incomeCount: number;
  }>;
  nextCursor?: number | null;
};

export type TodosResponse = {
  view: "today" | "scheduled" | "yesterday-open" | "history";
  date?: string;
  today?: string;
  readOnly?: boolean;
  items?: Array<TodoItem | ScheduledTodo>;
  days?: Array<{ date: string; todos: TodoItem[] }>;
  totalDays?: number;
  nextCursor?: number | null;
};

export type ProjectsResponse = {
  projects: ProjectSummary[];
  totalCount: number;
  nextCursor?: number | null;
};

export type ProjectDetailResponse = {
  project: ProjectSummary;
  items: ProjectItem[];
  nextCursor?: number | null;
};

export type OperationEntity =
  | "ledgerRecord"
  | "todo"
  | "scheduledTodo"
  | "project"
  | "projectItem";

export type OperationAction = "create" | "update" | "delete";

export type MobileOperation = {
  operationId: string;
  entity: OperationEntity;
  action: OperationAction;
  id: string;
  date?: string;
  projectId?: string;
  base?: Record<string, unknown>;
  changes?: Record<string, unknown>;
  createdAt: number;
  label?: string;
};

export type FieldConflictDetail = {
  field: string;
  client: unknown;
  server: unknown;
};

export type ConflictItem = {
  operation: MobileOperation;
  reason: "field_conflict" | "deleted";
  revision: number;
  conflicts: FieldConflictDetail[];
};

export type SyncBadgeState = "synced" | "syncing" | "offline" | "pending" | "conflict";
