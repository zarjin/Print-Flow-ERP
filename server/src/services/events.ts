import { EventEmitter } from "events";

export interface RealtimeEvent {
  type:
    | "order.created"
    | "order.updated"
    | "workflow.updated"
    | "comment.added"
    | "attachment.uploaded"
    | "attachment.deleted"
    | "payment.recorded"
    | "inventory.updated"
    | "notification.created";
  payload: Record<string, unknown>;
  customerId?: string | null;
  targetUserIds?: string[];
  timestamp: string;
}

class RealtimeEventHub extends EventEmitter {
  broadcast(event: Omit<RealtimeEvent, "timestamp">) {
    const full: RealtimeEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };
    this.emit("event", full);
  }
}

export const eventHub = new RealtimeEventHub();
eventHub.setMaxListeners(200);
