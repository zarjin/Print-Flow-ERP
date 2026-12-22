import { emailLayout } from "./layout";
import { escapeHtml } from "../../utils/decimal";

interface WorkflowEmailData {
  recipientName: string;
  trackingId: string;
  orderTitle: string;
  stageLabel: string;
  statusLabel: string;
  note?: string;
}

export function workflowUpdateEmail(data: WorkflowEmailData) {
  const safeName = escapeHtml(data.recipientName);
  const safeTracking = escapeHtml(data.trackingId);
  const safeTitle = escapeHtml(data.orderTitle);
  const safeStage = escapeHtml(data.stageLabel);
  const safeStatus = escapeHtml(data.statusLabel);
  const safeNote = data.note ? escapeHtml(data.note) : "";

  return {
    subject: `Order ${data.trackingId}: ${data.stageLabel} (${data.statusLabel}) | Print Flow ERP`,
    html: emailLayout({
      preheader: `Tracking ${safeTracking} updated to ${safeStage}.`,
      title: "Printing Workflow Update",
      greeting: safeName,
      message: `Order <strong>${safeTitle}</strong> (${safeTracking}) has been updated.`,
      content: `
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:18px 20px;margin:20px 0;">
          <p style="margin:0 0 8px;font-size:13px;color:#475569;"><strong>Tracking ID:</strong> ${safeTracking}</p>
          <p style="margin:0 0 8px;font-size:13px;color:#475569;"><strong>Stage:</strong> ${safeStage}</p>
          <p style="margin:0;font-size:13px;color:#475569;"><strong>Status:</strong> ${safeStatus}</p>
          ${safeNote ? `<p style="margin:12px 0 0;font-size:13px;color:#334155;"><strong>Note:</strong> ${safeNote}</p>` : ""}
        </div>
      `,
      footerNote: "Automated notification from Print Flow ERP.",
    }),
    text: `Hello ${data.recipientName},\n\nOrder ${data.orderTitle} (${data.trackingId}) moved to ${data.stageLabel} (${data.statusLabel}).${data.note ? `\nNote: ${data.note}` : ""}\n\nPrint Flow ERP`,
  };
}
