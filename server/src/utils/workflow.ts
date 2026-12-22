import type { StageStatus, UserRole, WorkflowStage } from "../generated/prisma/enums";
import { AppError } from "./apiResponse";

export const WORKFLOW_STAGES: readonly WorkflowStage[] = [
  "ORDER_CREATED",
  "DESIGN_REVIEW",
  "DESIGN_APPROVAL",
  "PRE_PRESS",
  "PRINTING_QUEUE",
  "PRINTING",
  "FINISHING",
  "QUALITY_CONTROL",
  "PACKAGING",
  "READY_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const STAGE_LABELS: Record<WorkflowStage, string> = {
  ORDER_CREATED: "Order Created",
  DESIGN_REVIEW: "Design Review",
  DESIGN_APPROVAL: "Design Approval",
  PRE_PRESS: "Pre-Press",
  PRINTING_QUEUE: "Printing Queue",
  PRINTING: "Printing",
  FINISHING: "Finishing",
  QUALITY_CONTROL: "Quality Control",
  PACKAGING: "Packaging",
  READY_FOR_DELIVERY: "Ready for Delivery",
  DELIVERED: "Delivered",
};

export const STAGE_SHORT_LABELS: Record<WorkflowStage, string> = {
  ORDER_CREATED: "Created",
  DESIGN_REVIEW: "Review",
  DESIGN_APPROVAL: "Approval",
  PRE_PRESS: "Pre-Press",
  PRINTING_QUEUE: "Queue",
  PRINTING: "Printing",
  FINISHING: "Finishing",
  QUALITY_CONTROL: "QC",
  PACKAGING: "Packaging",
  READY_FOR_DELIVERY: "Ready",
  DELIVERED: "Delivered",
};

export const STAGE_DESCRIPTIONS: Record<WorkflowStage, string> = {
  ORDER_CREATED: "Order logged with print specifications and tracking ID.",
  DESIGN_REVIEW: "Artwork checked for resolution, bleed, color profile, and layout.",
  DESIGN_APPROVAL: "Proof awaiting formal sign-off before prepress production.",
  PRE_PRESS: "Imposition, color separation, plate/RIP preparation, and ink checks.",
  PRINTING_QUEUE: "Approved job scheduled and queued for press assignment.",
  PRINTING: "Active press run; allocated inventory stock is automatically consumed.",
  FINISHING: "Cutting, lamination, binding, folding, mounting, or grommeting.",
  QUALITY_CONTROL: "Final inspection for color accuracy, trim, defects, and quantity.",
  PACKAGING: "Protective wrapping, batch labeling, and packing slip verification.",
  READY_FOR_DELIVERY: "Packed and staged at dispatch awaiting pickup or courier.",
  DELIVERED: "Handed over to customer with delivery confirmed.",
};

export const PENDING_STAGES: readonly WorkflowStage[] = [
  "ORDER_CREATED",
  "DESIGN_REVIEW",
  "PRINTING_QUEUE",
];

export const IN_PRODUCTION_STAGES: readonly WorkflowStage[] = [
  "PRE_PRESS",
  "PRINTING",
  "FINISHING",
  "QUALITY_CONTROL",
  "PACKAGING",
];

export const DEFAULT_ROLE_FOR_STAGE: Record<WorkflowStage, UserRole> = {
  ORDER_CREATED: "SALES",
  DESIGN_REVIEW: "DESIGNER",
  DESIGN_APPROVAL: "SALES",
  PRE_PRESS: "PREPRESS",
  PRINTING_QUEUE: "PRINTER",
  PRINTING: "PRINTER",
  FINISHING: "FINISHER",
  QUALITY_CONTROL: "QC",
  PACKAGING: "DISPATCH",
  READY_FOR_DELIVERY: "DISPATCH",
  DELIVERED: "DISPATCH",
};

export const STAGE_ALLOWED_ROLES: Record<WorkflowStage, readonly UserRole[]> = {
  ORDER_CREATED: ["ADMIN", "MANAGER", "SALES"],
  DESIGN_REVIEW: ["ADMIN", "MANAGER", "DESIGNER"],
  DESIGN_APPROVAL: ["ADMIN", "MANAGER", "SALES", "CUSTOMER"],
  PRE_PRESS: ["ADMIN", "MANAGER", "PREPRESS", "DESIGNER"],
  PRINTING_QUEUE: ["ADMIN", "MANAGER", "PREPRESS", "PRINTER"],
  PRINTING: ["ADMIN", "MANAGER", "PRINTER"],
  FINISHING: ["ADMIN", "MANAGER", "FINISHER", "PRINTER"],
  QUALITY_CONTROL: ["ADMIN", "MANAGER", "QC"],
  PACKAGING: ["ADMIN", "MANAGER", "DISPATCH", "QC"],
  READY_FOR_DELIVERY: ["ADMIN", "MANAGER", "DISPATCH", "SALES"],
  DELIVERED: ["ADMIN", "MANAGER", "DISPATCH", "SALES"],
};

/**
 * Valid backward rework targets from a given stage.
 * A mandatory reason is required whenever sending an order back for rework.
 */
export const VALID_REWORK_TARGETS: Partial<Record<WorkflowStage, readonly WorkflowStage[]>> = {
  DESIGN_APPROVAL: ["DESIGN_REVIEW"],
  PRE_PRESS: ["DESIGN_REVIEW"],
  PRINTING_QUEUE: ["PRE_PRESS"],
  PRINTING: ["PRE_PRESS"],
  FINISHING: ["PRINTING"],
  QUALITY_CONTROL: ["PRINTING", "FINISHING"],
  PACKAGING: ["QUALITY_CONTROL"],
};

export const STAFF_ROLES: readonly UserRole[] = [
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

export function isStaffRole(role: UserRole): boolean {
  return STAFF_ROLES.includes(role);
}

export function getStageIndex(stage: WorkflowStage): number {
  return WORKFLOW_STAGES.indexOf(stage);
}

export function getNextStage(stage: WorkflowStage): WorkflowStage | null {
  const index = getStageIndex(stage);
  if (index === -1 || index >= WORKFLOW_STAGES.length - 1) return null;
  return WORKFLOW_STAGES[index + 1];
}

export function canRoleUpdateStage(role: UserRole, stage: WorkflowStage): boolean {
  return STAGE_ALLOWED_ROLES[stage].includes(role);
}

export function getInitialNextStageStatus(stage: WorkflowStage): StageStatus {
  if (stage === "DESIGN_APPROVAL") return "AWAITING_APPROVAL";
  return "IN_PROGRESS";
}

export function calculateProgressPercent(
  stages: Array<{ status: StageStatus }>,
): number {
  if (!stages.length) return 0;
  const completedCount = stages.filter(
    (s) => s.status === "COMPLETED" || s.status === "SKIPPED",
  ).length;
  return Math.round((completedCount / WORKFLOW_STAGES.length) * 100);
}

export function getValidReworkTargets(stage: WorkflowStage): readonly WorkflowStage[] {
  return VALID_REWORK_TARGETS[stage] ?? [];
}

export interface TransitionCheckInput {
  currentStage: WorkflowStage;
  targetStage: WorkflowStage;
  currentStageStatus: StageStatus;
  newStatus: StageStatus;
  userRole: UserRole;
  orderStatus: "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
  note?: string;
}

export interface AllowedTransitionDescriptor {
  stage: WorkflowStage;
  label: string;
  action: "UPDATE_STATUS" | "ADVANCE" | "REWORK";
  allowedStatuses: StageStatus[];
  requiresNote: boolean;
  authorized: boolean;
}

/**
 * Computes valid transitions from the current state for API responses & UI rendering.
 */
export function describeAllowedActions(
  currentStage: WorkflowStage,
  orderStatus: "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED",
  userRole: UserRole,
): AllowedTransitionDescriptor[] {
  if (orderStatus === "CANCELLED" || orderStatus === "COMPLETED") {
    return [];
  }

  const actions: AllowedTransitionDescriptor[] = [];
  const authorizedForCurrent = canRoleUpdateStage(userRole, currentStage);
  const nextStage = getNextStage(currentStage);

  const statusChoices: StageStatus[] =
    currentStage === "DESIGN_APPROVAL"
      ? ["AWAITING_APPROVAL", "IN_PROGRESS", "BLOCKED", "COMPLETED"]
      : ["IN_PROGRESS", "BLOCKED", "COMPLETED"];

  actions.push({
    stage: currentStage,
    label: nextStage
      ? `Update / Complete ${STAGE_LABELS[currentStage]}`
      : `Confirm ${STAGE_LABELS[currentStage]}`,
    action: nextStage ? "ADVANCE" : "UPDATE_STATUS",
    allowedStatuses: statusChoices,
    requiresNote: false,
    authorized: authorizedForCurrent,
  });

  for (const reworkTarget of getValidReworkTargets(currentStage)) {
    actions.push({
      stage: reworkTarget,
      label: `Send back to ${STAGE_LABELS[reworkTarget]}`,
      action: "REWORK",
      allowedStatuses: ["IN_PROGRESS"],
      requiresNote: true,
      authorized: authorizedForCurrent,
    });
  }

  return actions;
}

/**
 * Strictly validates stage transitions, preventing skipped stages,
 * unauthorized role mutations, or invalid status changes.
 */
export function validateStageTransition(input: TransitionCheckInput): {
  mode: "UPDATE_CURRENT" | "COMPLETE_AND_ADVANCE" | "REWORK";
  nextStage: WorkflowStage | null;
} {
  const { currentStage, targetStage, currentStageStatus, newStatus, userRole, orderStatus, note } =
    input;

  if (orderStatus === "CANCELLED") {
    throw new AppError(409, "Cannot update workflow on a cancelled order.", "ORDER_CANCELLED");
  }
  if (orderStatus === "COMPLETED" || (currentStage === "DELIVERED" && currentStageStatus === "COMPLETED")) {
    throw new AppError(
      409,
      "Delivered orders are finalized and cannot transition further.",
      "ORDER_ALREADY_DELIVERED",
    );
  }
  if (orderStatus === "ON_HOLD" && newStatus === "COMPLETED") {
    throw new AppError(
      409,
      "Cannot complete a stage while the order is on hold. Resume the order first.",
      "ORDER_ON_HOLD",
    );
  }

  if (!canRoleUpdateStage(userRole, currentStage)) {
    throw new AppError(
      403,
      `Your role (${userRole}) is not authorized to update the ${STAGE_LABELS[currentStage]} stage.`,
      "FORBIDDEN_STAGE_ROLE",
    );
  }

  // Case 1: Updating the current active stage
  if (targetStage === currentStage) {
    if (newStatus === "SKIPPED" && !["ADMIN", "MANAGER"].includes(userRole)) {
      throw new AppError(
        403,
        "Only ADMIN or MANAGER can skip a workflow stage.",
        "FORBIDDEN_SKIP",
      );
    }
    if (newStatus === "PENDING") {
      throw new AppError(
        409,
        "Cannot revert the active stage back to PENDING. Use rework or mark as BLOCKED instead.",
        "INVALID_TRANSITION",
      );
    }
    if (currentStage === "DESIGN_APPROVAL" && newStatus === "COMPLETED" && userRole === "DESIGNER") {
      throw new AppError(
        403,
        "Designers cannot self-approve designs. Approval requires Sales, Manager, Admin, or Customer.",
        "FORBIDDEN_APPROVAL",
      );
    }
    if (newStatus === "BLOCKED" && (!note || note.trim().length < 3)) {
      throw new AppError(
        400,
        "Please provide a brief reason when marking a stage as BLOCKED.",
        "REASON_REQUIRED",
      );
    }
    if (newStatus === "COMPLETED" || newStatus === "SKIPPED") {
      return {
        mode: "COMPLETE_AND_ADVANCE",
        nextStage: getNextStage(currentStage),
      };
    }
    return {
      mode: "UPDATE_CURRENT",
      nextStage: null,
    };
  }

  const currentIndex = getStageIndex(currentStage);
  const targetIndex = getStageIndex(targetStage);

  // Case 2: Rework backward along an explicitly allowed rework edge
  const allowedRework = getValidReworkTargets(currentStage);
  if (targetIndex < currentIndex) {
    if (!allowedRework.includes(targetStage)) {
      throw new AppError(
        409,
        `Invalid workflow transition: cannot move back from ${STAGE_LABELS[currentStage]} to ${STAGE_LABELS[targetStage]}. Allowed rework targets: ${
          allowedRework.length
            ? allowedRework.map((s) => STAGE_LABELS[s]).join(", ")
            : "none"
        }.`,
        "INVALID_TRANSITION",
      );
    }
    if (!note || note.trim().length < 3) {
      throw new AppError(
        400,
        `A reason (minimum 3 characters) is required when sending an order back to ${STAGE_LABELS[targetStage]}.`,
        "REWORK_REASON_REQUIRED",
      );
    }
    return {
      mode: "REWORK",
      nextStage: targetStage,
    };
  }

  // Case 3: Trying to jump ahead without completing the current stage
  throw new AppError(
    409,
    `Invalid workflow transition: cannot jump from ${STAGE_LABELS[currentStage]} to ${STAGE_LABELS[targetStage]}. Complete ${STAGE_LABELS[currentStage]} first.`,
    "INVALID_TRANSITION",
  );
}

export function isOrderDelayed(order: {
  dueDate: Date | null;
  status: "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED";
  currentStage: WorkflowStage;
}): boolean {
  if (!order.dueDate) return false;
  if (order.status === "COMPLETED" || order.status === "CANCELLED") return false;
  if (order.currentStage === "DELIVERED") return false;
  return order.dueDate.getTime() < Date.now();
}
