export function StagePipelineChart({
  data,
  onSelectStage,
}: {
  data: Array<{ stage: string; label: string; shortLabel: string; count: number }>;
  onSelectStage?: (stage: string) => void;
}) {
  const max = Math.max(1, ...data.map((d) => d.count));

  return (
    <figure style={{ margin: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {data.map((item) => {
          const pct = Math.round((item.count / max) * 100);
          const color =
            item.stage === "DELIVERED"
              ? "#0f766e"
              : item.stage === "DESIGN_APPROVAL"
                ? "#b45309"
                : item.stage === "PRINTING"
                  ? "#0c59cf"
                  : "#3b82f6";
          return (
            <button
              key={item.stage}
              type="button"
              onClick={() => onSelectStage?.(item.stage)}
              style={{
                display: "grid",
                gridTemplateColumns: "132px minmax(0, 1fr) 32px",
                alignItems: "center",
                gap: 10,
                background: "transparent",
                border: 0,
                padding: "2px 0",
                cursor: onSelectStage ? "pointer" : "default",
                textAlign: "left",
              }}
            >
              <span style={{ fontSize: "0.78rem", color: "var(--ink-secondary)", fontWeight: 500 }}>
                {item.label}
              </span>
              <span
                style={{
                  height: 11,
                  borderRadius: 999,
                  background: "#edf1f6",
                  overflow: "hidden",
                  display: "block",
                }}
              >
                <span
                  style={{
                    display: "block",
                    height: "100%",
                    width: `${item.count > 0 ? Math.max(6, pct) : 0}%`,
                    background: color,
                    borderRadius: 999,
                    transition: "width 0.3s ease",
                  }}
                />
              </span>
              <span
                className="mono"
                style={{ fontSize: "0.78rem", fontWeight: 700, textAlign: "right" }}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>
      <figcaption className="visually-hidden">
        Active printing orders distributed across the 11 workflow stages.
      </figcaption>
    </figure>
  );
}

export function ThroughputChart({
  data,
}: {
  data: Array<{ date: string; label: string; created: number; completed: number }>;
}) {
  const max = Math.max(2, ...data.flatMap((d) => [d.created, d.completed]));
  const chartW = 560;
  const chartH = 190;
  const padL = 28;
  const padB = 28;
  const padT = 12;
  const plotW = chartW - padL - 10;
  const plotH = chartH - padB - padT;
  const groupW = plotW / Math.max(1, data.length);
  const barW = Math.max(5, Math.min(13, groupW * 0.34));

  return (
    <figure style={{ margin: 0 }}>
      <div style={{ display: "flex", gap: 14, marginBottom: 10, fontSize: "0.75rem", color: "var(--ink-muted)" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: "#0c59cf" }} />
          Created
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: "#0f766e" }} />
          Delivered
        </span>
      </div>
      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        role="img"
        aria-label="14-day orders created vs delivered bar chart"
        style={{ width: "100%", height: "auto", display: "block" }}
      >
        {[0, 0.5, 1].map((tick) => {
          const y = padT + plotH * (1 - tick);
          const val = Math.round(max * tick);
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={chartW - 10} y2={y} stroke="#e3e8ef" strokeDasharray={tick === 0 ? undefined : "3 3"} />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748b">
                {val}
              </text>
            </g>
          );
        })}
        {data.map((d, idx) => {
          const cx = padL + idx * groupW + groupW / 2;
          const h1 = (d.created / max) * plotH;
          const h2 = (d.completed / max) * plotH;
          return (
            <g key={d.date}>
              <rect
                x={cx - barW - 1}
                y={padT + plotH - h1}
                width={barW}
                height={Math.max(0, h1)}
                rx={2}
                fill="#0c59cf"
              >
                <title>{`${d.label}: ${d.created} created`}</title>
              </rect>
              <rect
                x={cx + 1}
                y={padT + plotH - h2}
                width={barW}
                height={Math.max(0, h2)}
                rx={2}
                fill="#0f766e"
              >
                <title>{`${d.label}: ${d.completed} delivered`}</title>
              </rect>
              {idx % 2 === 0 || idx === data.length - 1 ? (
                <text x={cx} y={chartH - 8} textAnchor="middle" fontSize="9.5" fill="#64748b">
                  {d.label.split(" ")[1]}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function TurnaroundChart({
  data,
}: {
  data: Array<{ stage: string; shortLabel: string; label: string; avgHours: number; completedCount: number }>;
}) {
  const max = Math.max(1, ...data.map((d) => d.avgHours));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {data.map((item) => (
        <div
          key={item.stage}
          style={{
            display: "grid",
            gridTemplateColumns: "92px minmax(0, 1fr) 54px",
            gap: 8,
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: "0.75rem", color: "var(--ink-secondary)" }}>
            {item.shortLabel}
          </span>
          <span style={{ height: 8, borderRadius: 999, background: "#edf1f6", overflow: "hidden" }}>
            <span
              style={{
                display: "block",
                height: "100%",
                width: `${item.avgHours > 0 ? Math.max(5, Math.round((item.avgHours / max) * 100)) : 0}%`,
                background: "#0369a1",
                borderRadius: 999,
              }}
            />
          </span>
          <span className="mono" style={{ fontSize: "0.73rem", color: "var(--ink-muted)", textAlign: "right" }}>
            {item.avgHours > 0 ? `${item.avgHours.toFixed(1)}h` : "—"}
          </span>
        </div>
      ))}
    </div>
  );
}
