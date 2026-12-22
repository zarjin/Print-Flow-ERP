import type {
  OrderPriority,
  PaymentStatus,
  StageStatus,
  UserRole,
  WorkflowStage,
} from "../types";

export const WORKFLOW_STAGES: Array<{
  stage: WorkflowStage;
  label: string;
  shortLabel: string;
}> = [
  { stage: "ORDER_CREATED", label: "Order Created", shortLabel: "Created" },
  { stage: "DESIGN_REVIEW", label: "Design Review", shortLabel: "Review" },
  { stage: "DESIGN_APPROVAL", label: "Design Approval", shortLabel: "Approval" },
  { stage: "PRE_PRESS", label: "Pre-Press", shortLabel: "Pre-Press" },
  { stage: "PRINTING_QUEUE", label: "Printing Queue", shortLabel: "Queue" },
  { stage: "PRINTING", label: "Printing", shortLabel: "Printing" },
  { stage: "FINISHING", label: "Finishing", shortLabel: "Finishing" },
  { stage: "QUALITY_CONTROL", label: "Quality Control", shortLabel: "QC" },
  { stage: "PACKAGING", label: "Packaging", shortLabel: "Packaging" },
  { stage: "READY_FOR_DELIVERY", label: "Ready for Delivery", shortLabel: "Ready" },
  { stage: "DELIVERED", label: "Delivered", shortLabel: "Delivered" },
];

export const STAFF_ROLES: UserRole[] = [
  "ADMIN",
  "MANAGER",
  "SALES",
  "DESIGNER",
  "PREPRESS",
  "PRINTER",
  "FINISHER",
  "QC",
  "DISPATCH",
];

export function isStaff(role?: UserRole | null): boolean {
  return Boolean(role && STAFF_ROLES.includes(role));
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export function formatDate(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function humanizeEnum(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function priorityBadgeClass(priority: OrderPriority): string {
  switch (priority) {
    case "URGENT":
      return "badge badge-magenta";
    case "HIGH":
      return "badge badge-amber";
    case "NORMAL":
      return "badge badge-brand";
    default:
      return "badge badge-neutral";
  }
}

export function stageStatusBadgeClass(status: StageStatus | null | undefined): string {
  switch (status) {
    case "COMPLETED":
    case "SKIPPED":
      return "badge badge-teal";
    case "IN_PROGRESS":
      return "badge badge-brand";
    case "AWAITING_APPROVAL":
      return "badge badge-amber";
    case "BLOCKED":
      return "badge badge-danger";
    default:
      return "badge badge-neutral";
  }
}

export function paymentBadgeClass(status: PaymentStatus): string {
  switch (status) {
    case "PAID":
      return "badge badge-teal";
    case "PARTIAL":
      return "badge badge-amber";
    case "REFUNDED":
      return "badge badge-magenta";
    default:
      return "badge badge-neutral";
  }
}
