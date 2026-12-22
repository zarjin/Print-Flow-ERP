export type UserRole =
  | "ADMIN"
  | "MANAGER"
  | "SALES"
  | "DESIGNER"
  | "PREPRESS"
  | "PRINTER"
  | "FINISHER"
  | "QC"
  | "DISPATCH"
  | "CUSTOMER";

export type WorkflowStage =
  | "ORDER_CREATED"
  | "DESIGN_REVIEW"
  | "DESIGN_APPROVAL"
  | "PRE_PRESS"
  | "PRINTING_QUEUE"
  | "PRINTING"
  | "FINISHING"
  | "QUALITY_CONTROL"
  | "PACKAGING"
  | "READY_FOR_DELIVERY"
  | "DELIVERED";

export type StageStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "AWAITING_APPROVAL"
  | "COMPLETED"
  | "BLOCKED"
  | "SKIPPED";

export type OrderStatus = "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
export type OrderPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type PrintType =
  | "OFFSET"
  | "DIGITAL"
  | "LARGE_FORMAT"
  | "SCREEN"
  | "FLEX"
  | "PACKAGING"
  | "OTHER";
export type PaymentStatus = "UNPAID" | "PARTIAL" | "PAID" | "REFUNDED";
export type PaymentMethod =
  | "CASH"
  | "BANK_TRANSFER"
  | "CARD"
  | "MOBILE_BANKING"
  | "CHECK"
  | "OTHER";
export type InventoryCategory =
  | "PAPER"
  | "INK"
  | "VINYL"
  | "BANNER"
  | "FINISHING_SUPPLY"
  | "PACKAGING"
  | "OTHER";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  department?: string | null;
  isActive?: boolean;
  isEmailVerified: boolean;
  customerId?: string | null;
  createdAt?: string;
  _count?: { assignedOrders: number; assignedStages: number };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: PaginationMeta;
  code?: string;
  errors?: Array<{ field: string; message: string }>;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  companyName?: string | null;
  email?: string | null;
  phone: string;
  address?: string | null;
  city?: string | null;
  taxId?: string | null;
  notes?: string | null;
  isActive: boolean;
  totalBilled?: number;
  totalPaid?: number;
  balanceDue?: number;
  _count?: { orders: number; payments: number };
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  quantityOnHand: number;
  reorderLevel: number;
  unitCost: number;
  stockValue: number;
  isLowStock: boolean;
  supplier?: string | null;
  location?: string | null;
  isActive: boolean;
  movements?: Array<{
    id: string;
    type: string;
    quantity: number;
    note?: string | null;
    createdAt: string;
    performedBy?: { name: string };
  }>;
}

export interface OrderSummary {
  id: string;
  trackingId: string;
  title: string;
  description?: string | null;
  printType: PrintType;
  quantity: number;
  priority: OrderPriority;
  currentStage: WorkflowStage;
  currentStageLabel: string;
  currentStageStatus?: StageStatus | null;
  progressPercent: number;
  status: OrderStatus;
  isDelayed: boolean;
  dueDate?: string | null;
  deliveredAt?: string | null;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PaymentStatus;
  inventoryConsumed: boolean;
  createdAt: string;
  updatedAt: string;
  customer: {
    id: string;
    code?: string;
    name: string;
    companyName?: string | null;
    phone?: string;
    email?: string | null;
  };
  assignedTo?: { id: string; name: string; role: UserRole } | null;
}

export interface OrderStageItem {
  id: string;
  stage: WorkflowStage;
  sequence: number;
  label: string;
  shortLabel: string;
  description: string;
  status: StageStatus;
  assignedTo?: { id: string; name: string; email?: string; role: UserRole } | null;
  completedBy?: { id: string; name: string; role: UserRole } | null;
  startedAt?: string | null;
  completedAt?: string | null;
  dueAt?: string | null;
  notes?: string | null;
}

export interface AllowedAction {
  stage: WorkflowStage;
  label: string;
  action: "UPDATE_STATUS" | "ADVANCE" | "REWORK";
  allowedStatuses: StageStatus[];
  requiresNote: boolean;
  authorized: boolean;
}

export interface OrderDetail extends OrderSummary {
  widthMm?: number | null;
  heightMm?: number | null;
  substrate?: string | null;
  colorMode?: string | null;
  finishingSpec?: string | null;
  subtotal: number;
  discount: number;
  tax: number;
  items: Array<{
    id: string;
    inventoryItemId?: string | null;
    name: string;
    description?: string | null;
    quantity: number;
    unitPrice: number;
    materialQty: number;
    lineTotal: number;
    inventoryItem?: { id: string; sku: string; name: string; unit: string; quantityOnHand: number } | null;
  }>;
  stages: OrderStageItem[];
  workflowHistory: Array<{
    id: string;
    stage: WorkflowStage;
    stageLabel: string;
    fromStage?: WorkflowStage | null;
    fromStageLabel?: string | null;
    toStage?: WorkflowStage | null;
    toStageLabel?: string | null;
    fromStatus?: StageStatus | null;
    toStatus?: StageStatus | null;
    action: string;
    note?: string | null;
    createdAt: string;
    performedBy: { id: string; name: string; role: UserRole };
  }>;
  comments: Array<{
    id: string;
    stage?: WorkflowStage | null;
    stageLabel?: string | null;
    body: string;
    isInternal: boolean;
    createdAt: string;
    author: { id: string; name: string; role: UserRole };
  }>;
  attachments: Array<{
    id: string;
    stage?: WorkflowStage | null;
    stageLabel?: string | null;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    storageProvider: string;
    category: string;
    downloadUrl: string;
    createdAt: string;
    uploadedBy: { id: string; name: string; role: UserRole };
  }>;
  payments: Array<{
    id: string;
    amount: number;
    method: PaymentMethod;
    status: string;
    reference?: string | null;
    paidAt: string;
    note?: string | null;
    recordedBy: { id: string; name: string; role: UserRole };
  }>;
  allowedActions: AllowedAction[];
}

export interface DashboardData {
  kpis: {
    totalPrintingOrders: number;
    pendingOrders: number;
    inProductionOrders: number;
    completedOrders: number;
    delayedOrders: number;
    awaitingApproval: number;
    readyForDelivery: number;
  };
  performance: {
    onTimeRate: number;
    avgProgressPercent: number;
    totalRevenueBilled: number;
    totalCollected: number;
    outstandingBalance: number;
    stageTurnaround: Array<{
      stage: WorkflowStage;
      label: string;
      shortLabel: string;
      avgHours: number;
      completedCount: number;
    }>;
    dailyThroughput: Array<{
      date: string;
      label: string;
      created: number;
      completed: number;
    }>;
  };
  stageBreakdown: Array<{
    stage: WorkflowStage;
    label: string;
    shortLabel: string;
    count: number;
  }>;
  delayedOrders: OrderSummary[];
  awaitingApprovalOrders: OrderSummary[];
  lowStockAlerts: Array<{
    id: string;
    sku: string;
    name: string;
    unit: string;
    quantityOnHand: number;
    reorderLevel: number;
  }>;
  workload: Array<{
    id: string;
    name: string;
    role: UserRole;
    activeStages: number;
    completedStages: number;
  }>;
  recentOrders: OrderSummary[];
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  order?: { id: string; trackingId: string; title: string } | null;
}

export interface PaymentRecord {
  id: string;
  amount: number;
  method: PaymentMethod;
  status: "PENDING" | "COMPLETED" | "REFUNDED";
  reference?: string | null;
  paidAt: string;
  note?: string | null;
  order: {
    id: string;
    trackingId: string;
    title: string;
    totalAmount: number;
    paymentStatus: PaymentStatus;
  };
  customer: { id: string; code: string; name: string; companyName?: string | null };
  recordedBy: { id: string; name: string; role: UserRole };
}
