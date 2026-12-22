import { Check, Clock, AlertTriangle } from "lucide-react";
import type { OrderStageItem, WorkflowStage } from "../types";
import { formatDateTime } from "../utils/format";

export function ProgressBar({
  value,
  label,
  delayed,
}: {
  value: number;
  label: string;
  delayed?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const variant = clamped >= 100 ? "complete" : delayed ? "delayed" : "";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 100 }}>
      <progress
        className={`pf-progress ${variant}`.trim()}
        value={clamped}
        max={100}
        aria-label={label}
      />
      <span
        className="mono"
        style={{ fontSize: "0.75rem", fontWeight: 600, minWidth: 34, textAlign: "right" }}
      >
        {clamped}%
      </span>
    </div>
  );
}

export function WorkflowStepper({
  stages,
  currentStage,
  selectedStage,
  onSelectStage,
}: {
  stages: OrderStageItem[];
  currentStage: WorkflowStage;
  selectedStage?: WorkflowStage;
  onSelectStage?: (stage: WorkflowStage) => void;
}) {
  return (
    <div className="stepper-scroll">
      <ol className="workflow-stepper" aria-label="Printing workflow stages">
        {stages.map((stage) => {
          const isCurrent = stage.stage === currentStage;
          let stateClass = "";
          if (stage.status === "COMPLETED" || stage.status === "SKIPPED") {
            stateClass = "completed";
          } else if (stage.status === "BLOCKED") {
            stateClass = "blocked";
          } else if (stage.status === "AWAITING_APPROVAL") {
            stateClass = "awaiting";
          } else if (isCurrent || stage.status === "IN_PROGRESS") {
            stateClass = "active";
          }

          const content = (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="step-num">
                  {stage.status === "COMPLETED" ? (
                    <Check size={12} strokeWidth={3} />
                  ) : stage.status === "BLOCKED" ? (
                    <AlertTriangle size={11} />
                  ) : stage.status === "AWAITING_APPROVAL" ? (
                    <Clock size={11} />
                  ) : (
                    stage.sequence
                  )}
                </span>
                {isCurrent ? (
                  <span
                    style={{
                      fontSize: "0.62rem",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      color:
                        stage.status === "AWAITING_APPROVAL"
                          ? "var(--amber)"
                          : stage.status === "BLOCKED"
                            ? "var(--danger)"
                            : "var(--brand)",
                    }}
                  >
                    Now
                  </span>
                ) : null}
              </div>
              <span className="step-label">{stage.label}</span>
              <span className="step-meta">
                {stage.assignedTo?.name?.split(" ")[0] || "Unassigned"}
              </span>
              {stage.completedAt ? (
                <span className="step-meta" style={{ fontSize: "0.63rem" }}>
                  {formatDateTime(stage.completedAt)}
                </span>
              ) : null}
            </>
          );

          return (
            <li key={stage.stage} aria-current={isCurrent ? "step" : undefined}>
              {onSelectStage ? (
                <button
                  type="button"
                  onClick={() => onSelectStage(stage.stage)}
                  className={`step-node ${stateClass}`}
                  style={{
                    width: "100%",
                    height: "100%",
                    textAlign: "left",
                    cursor: "pointer",
                    outline:
                      selectedStage === stage.stage ? "2px solid var(--ink-primary)" : undefined,
                  }}
                >
                  {content}
                </button>
              ) : (
                <div className={`step-node ${stateClass}`} style={{ height: "100%" }}>
                  {content}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
