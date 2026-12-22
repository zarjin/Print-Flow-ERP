# Print Flow ERP

Full-stack commercial printing workflow management system built directly inside the existing `server/` architecture (Express 5, TypeScript, Prisma 7, PostgreSQL) with a responsive React + Vite + TypeScript frontend (`client/`).

## Printing Workflow (11 Stages)

```
Order Created → Design Review → Design Approval → Pre-Press → Printing Queue →
Printing → Finishing → Quality Control → Packaging → Ready for Delivery → Delivered
```

- Unique atomic tracking IDs per order (`PFE-YYYY-NNNNN`).
- Independent stage status (`PENDING`, `IN_PROGRESS`, `AWAITING_APPROVAL`, `COMPLETED`, `BLOCKED`, `SKIPPED`), responsible employee, timestamps, and notes.
- Strict transition state machine preventing skipped stages, self-approval by designers, unauthorized role transitions, or mutations after delivery.
- Validated rework edges (mandatory reason) that safely reset intermediate stages without double-consuming inventory.
- Immutable `WorkflowHistory` audit log, internal vs. customer-visible comments, and Cloudinary/local-disk file attachments.
- Real-time workflow progress via Server-Sent Events (`/api/v1/events`) and automated notifications (assignments, approvals, rework, overdue scans, low stock).
- Inventory auto-consumption when an order enters **Printing** and atomic payment balance recomputation.

## Structure

- `server/` — Express 5 API, Prisma 7 schema & additive migration, workflow state machine, SSE hub, notifications, seed script, and integration tests.
- `client/` — React 19 + Vite + TypeScript UI using Vanilla CSS, native `<dialog>` modals, semantic `<progress>` bars, responsive sidebar drawer, SVG analytics charts, and live SSE syncing.

## Local Setup

1. **Server**:
   ```bash
   cd server
   cp .env.example .env   # Configure DATABASE_URL, DATABASE_URL_UNPOOLED, JWT secrets (and optional SMTP / Cloudinary)
   npm install
   npm run prisma:deploy
   npm run prisma:generate
   npm run prisma:seed
   npm run dev            # Runs on http://localhost:4000
   ```
   Run integration tests:
   ```bash
   npm test
   ```

2. **Client**:
   ```bash
   cd client
   npm install
   npm run dev            # Runs on http://localhost:5173 (proxies /api -> localhost:4000)
   ```

## Seeded Demo Accounts

All seeded accounts share the password `PrintFlow@2026` (override with `SEED_DEMO_PASSWORD`):

| Role | Email |
| :--- | :--- |
| Admin | `admin@printflow.erp` |
| Manager | `manager@printflow.erp` |
| Sales | `sales@printflow.erp` |
| Designer | `designer@printflow.erp` |
| Pre-Press | `prepress@printflow.erp` |
| Printer | `printer@printflow.erp` |
| Finisher | `finisher@printflow.erp` |
| QC | `qc@printflow.erp` |
| Dispatch | `dispatch@printflow.erp` |
| Customer | `client@apexretail.example` |
