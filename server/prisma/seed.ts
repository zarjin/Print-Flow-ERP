import "dotenv/config";
import { prisma } from "../src/config/db";
import type {
  InventoryCategory,
  OrderPriority,
  PaymentMethod,
  PrintType,
  UserRole,
  WorkflowStage,
} from "../src/generated/prisma/enums";
import { hashingPassword } from "../src/utils/argon";
import { roundMoney } from "../src/utils/decimal";
import {
  DEFAULT_ROLE_FOR_STAGE,
  STAGE_LABELS,
  WORKFLOW_STAGES,
  calculateProgressPercent,
  getInitialNextStageStatus,
  getStageIndex,
} from "../src/utils/workflow";

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "PrintFlow@2026";

async function ensureUser(data: {
  name: string;
  email: string;
  role: UserRole;
  department: string;
  phone: string;
  passwordHash: string;
}) {
  return prisma.user.upsert({
    where: { email: data.email },
    update: {
      name: data.name,
      role: data.role,
      department: data.department,
      phone: data.phone,
      isActive: true,
      isEmailVerified: true,
      password: data.passwordHash,
    },
    create: {
      name: data.name,
      email: data.email,
      role: data.role,
      department: data.department,
      phone: data.phone,
      password: data.passwordHash,
      isActive: true,
      isEmailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });
}

async function main() {
  console.log("Seeding Print Flow ERP database...");
  const passwordHash = await hashingPassword(DEMO_PASSWORD);

  const users = {
    admin: await ensureUser({
      name: "Zarjin Rahman",
      email: "admin@printflow.erp",
      role: "ADMIN",
      department: "Executive Operations",
      phone: "+880 1711-000101",
      passwordHash,
    }),
    manager: await ensureUser({
      name: "Nadia Karim",
      email: "manager@printflow.erp",
      role: "MANAGER",
      department: "Production Management",
      phone: "+880 1711-000102",
      passwordHash,
    }),
    sales: await ensureUser({
      name: "Tariq Mahmud",
      email: "sales@printflow.erp",
      role: "SALES",
      department: "Client Relations",
      phone: "+880 1711-000103",
      passwordHash,
    }),
    designer: await ensureUser({
      name: "Farhana Akter",
      email: "designer@printflow.erp",
      role: "DESIGNER",
      department: "Creative Studio",
      phone: "+880 1711-000104",
      passwordHash,
    }),
    prepress: await ensureUser({
      name: "Rashedul Islam",
      email: "prepress@printflow.erp",
      role: "PREPRESS",
      department: "Pre-Press Lab",
      phone: "+880 1711-000105",
      passwordHash,
    }),
    printer: await ensureUser({
      name: "Kamrul Hasan",
      email: "printer@printflow.erp",
      role: "PRINTER",
      department: "Press Floor",
      phone: "+880 1711-000106",
      passwordHash,
    }),
    finisher: await ensureUser({
      name: "Sadia Noor",
      email: "finisher@printflow.erp",
      role: "FINISHER",
      department: "Post-Press Finishing",
      phone: "+880 1711-000107",
      passwordHash,
    }),
    qc: await ensureUser({
      name: "Imran Hossain",
      email: "qc@printflow.erp",
      role: "QC",
      department: "Quality Assurance",
      phone: "+880 1711-000108",
      passwordHash,
    }),
    dispatch: await ensureUser({
      name: "Mahfuz Alam",
      email: "dispatch@printflow.erp",
      role: "DISPATCH",
      department: "Packaging & Dispatch",
      phone: "+880 1711-000109",
      passwordHash,
    }),
    customerUser: await ensureUser({
      name: "Anika Chowdhury",
      email: "client@apexretail.example",
      role: "CUSTOMER",
      department: "Client Portal",
      phone: "+880 1811-220011",
      passwordHash,
    }),
  };

  const roleToUserId: Record<UserRole, string> = {
    ADMIN: users.admin.id,
    MANAGER: users.manager.id,
    SALES: users.sales.id,
    DESIGNER: users.designer.id,
    PREPRESS: users.prepress.id,
    PRINTER: users.printer.id,
    FINISHER: users.finisher.id,
    QC: users.qc.id,
    DISPATCH: users.dispatch.id,
    CUSTOMER: users.customerUser.id,
  };

  // Customers
  const customerSeeds = [
    {
      code: "CUST-0001",
      name: "Anika Chowdhury",
      companyName: "Apex Retail Group",
      email: "client@apexretail.example",
      phone: "+880 1811-220011",
      address: "Plot 14, Gulshan Avenue",
      city: "Dhaka",
      userId: users.customerUser.id,
    },
    {
      code: "CUST-0002",
      name: "Rafiqul Islam",
      companyName: "Northstar Apparel Ltd.",
      email: "procurement@northstar.example",
      phone: "+880 1712-334455",
      address: "House 8, Sector 7, Uttara",
      city: "Dhaka",
    },
    {
      code: "CUST-0003",
      name: "Sujana Ahmed",
      companyName: "Greenleaf Organics",
      email: "brand@greenleaf.example",
      phone: "+880 1911-665544",
      address: "22 Agrabad Commercial Area",
      city: "Chattogram",
    },
    {
      code: "CUST-0004",
      name: "Tanvir Kabir",
      companyName: "MetroTech Summit",
      email: "events@metrotech.example",
      phone: "+880 1611-889900",
      address: "Level 5, Banani Road 11",
      city: "Dhaka",
    },
    {
      code: "CUST-0005",
      name: "Mehnaz Sultana",
      companyName: "Crescent Bakery & Cafe",
      email: "orders@crescentbakery.example",
      phone: "+880 1511-443322",
      address: "45 Dhanmondi 27",
      city: "Dhaka",
    },
  ];

  const customers: Record<string, string> = {};
  for (const seed of customerSeeds) {
    const c = await prisma.customer.upsert({
      where: { code: seed.code },
      update: { name: seed.name, companyName: seed.companyName, userId: seed.userId ?? null },
      create: seed,
    });
    customers[seed.code] = c.id;
  }

  // Inventory items (2 intentionally low-stock to showcase alerts)
  const inventorySeeds: Array<{
    sku: string;
    name: string;
    category: InventoryCategory;
    unit: string;
    quantityOnHand: number;
    reorderLevel: number;
    unitCost: number;
    supplier: string;
    location: string;
  }> = [
    {
      sku: "PAP-300-GLS",
      name: "300gsm Gloss Art Card (SRA3)",
      category: "PAPER",
      unit: "sheets",
      quantityOnHand: 4200,
      reorderLevel: 1000,
      unitCost: 0.14,
      supplier: "Karnaphuli Paper Mills",
      location: "Rack A-01",
    },
    {
      sku: "PAP-120-MAT",
      name: "120gsm Matte Coated Stock",
      category: "PAPER",
      unit: "sheets",
      quantityOnHand: 380,
      reorderLevel: 600,
      unitCost: 0.08,
      supplier: "Karnaphuli Paper Mills",
      location: "Rack A-03",
    },
    {
      sku: "BNR-PVC-440",
      name: "440gsm Frontlit Flex Banner Roll (3.2m)",
      category: "BANNER",
      unit: "meters",
      quantityOnHand: 280,
      reorderLevel: 80,
      unitCost: 2.35,
      supplier: "Delta Sign Media",
      location: "Bay B-02",
    },
    {
      sku: "VNL-SAV-137",
      name: "Self-Adhesive Matte Vinyl Roll",
      category: "VINYL",
      unit: "meters",
      quantityOnHand: 42,
      reorderLevel: 60,
      unitCost: 3.1,
      supplier: "Delta Sign Media",
      location: "Bay B-05",
    },
    {
      sku: "INK-CMYK-1L",
      name: "Eco-Solvent CMYK Ink Set (1L)",
      category: "INK",
      unit: "liters",
      quantityOnHand: 32,
      reorderLevel: 10,
      unitCost: 24.5,
      supplier: "Spectrum Graphics",
      location: "Cabinet C-01",
    },
    {
      sku: "FIN-LAM-MAT",
      name: "Thermal Matte Lamination Film (320mm)",
      category: "FINISHING_SUPPLY",
      unit: "rolls",
      quantityOnHand: 18,
      reorderLevel: 6,
      unitCost: 19.0,
      supplier: "Prime Bindery Co.",
      location: "Rack D-02",
    },
    {
      sku: "PKG-BOX-STD",
      name: "Corrugated Shipping Cartons (A3)",
      category: "PACKAGING",
      unit: "boxes",
      quantityOnHand: 340,
      reorderLevel: 100,
      unitCost: 0.95,
      supplier: "Eastern Boxworks",
      location: "Zone E-01",
    },
  ];

  const inventoryBySku: Record<string, string> = {};
  for (const item of inventorySeeds) {
    const rec = await prisma.inventoryItem.upsert({
      where: { sku: item.sku },
      update: {},
      create: item,
    });
    inventoryBySku[item.sku] = rec.id;
  }

  // Orders across all 11 workflow stages (including delayed & awaiting approval)
  const now = Date.now();
  const daysFromNow = (d: number) => new Date(now + d * 24 * 60 * 60 * 1000);
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000);

  const orderSeeds: Array<{
    trackingId: string;
    customerCode: string;
    title: string;
    description: string;
    printType: PrintType;
    quantity: number;
    substrate: string;
    colorMode: string;
    finishingSpec: string;
    priority: OrderPriority;
    stage: WorkflowStage;
    dueDays: number;
    createdDaysAgo: number;
    total: number;
    paid: number;
    paymentMethod?: PaymentMethod;
    sku: string;
    materialQty: number;
    comment?: string;
    isInternalComment?: boolean;
  }> = [
    {
      trackingId: "PFE-2026-00001",
      customerCode: "CUST-0001",
      title: "Winter Campaign Roll-Up Banners",
      description: "Double-sided retractable exhibition stands for flagship Dhaka & Sylhet outlets.",
      printType: "LARGE_FORMAT",
      quantity: 25,
      substrate: "440gsm PVC Banner",
      colorMode: "CMYK",
      finishingSpec: "Aluminum roll-up cassette + carry bag",
      priority: "HIGH",
      stage: "DELIVERED",
      dueDays: -8,
      createdDaysAgo: 15,
      total: 1250,
      paid: 1250,
      paymentMethod: "BANK_TRANSFER",
      sku: "BNR-PVC-440",
      materialQty: 45,
      comment: "Signed delivery challan received by store operations.",
      isInternalComment: false,
    },
    {
      trackingId: "PFE-2026-00002",
      customerCode: "CUST-0002",
      title: "Spring Lookbook Catalog (48pp)",
      description: "Perfect-bound garment buyer catalog with soft-touch matte cover.",
      printType: "OFFSET",
      quantity: 1000,
      substrate: "300gsm cover / 120gsm inner",
      colorMode: "CMYK + Pantone 286C",
      finishingSpec: "Matte lamination, spot UV title, perfect binding",
      priority: "NORMAL",
      stage: "DELIVERED",
      dueDays: -4,
      createdDaysAgo: 12,
      total: 3400,
      paid: 3400,
      paymentMethod: "BANK_TRANSFER",
      sku: "PAP-300-GLS",
      materialQty: 600,
    },
    {
      trackingId: "PFE-2026-00003",
      customerCode: "CUST-0005",
      title: "Artisan Pastry Gift Boxes",
      description: "Die-cut folding cartons with grease-resistant interior coating.",
      printType: "PACKAGING",
      quantity: 2500,
      substrate: "300gsm Art Card",
      colorMode: "CMYK",
      finishingSpec: "Die-cut + crease + gold foil stamp",
      priority: "HIGH",
      stage: "READY_FOR_DELIVERY",
      dueDays: 1,
      createdDaysAgo: 9,
      total: 2150,
      paid: 1200,
      paymentMethod: "MOBILE_BANKING",
      sku: "PKG-BOX-STD",
      materialQty: 25,
      comment: "Palletized in 12 labeled cartons at Bay 2 awaiting courier pickup.",
    },
    {
      trackingId: "PFE-2026-00004",
      customerCode: "CUST-0004",
      title: "MetroTech Keynote Stage Backdrop",
      description: "Seamless 6m x 3m matte anti-glare backdrop for conference auditorium.",
      printType: "FLEX",
      quantity: 2,
      substrate: "440gsm Matte Flex",
      colorMode: "CMYK",
      finishingSpec: "Hemmed edges with brass eyelets every 50cm",
      priority: "URGENT",
      stage: "PACKAGING",
      dueDays: -1, // Delayed!
      createdDaysAgo: 7,
      total: 880,
      paid: 440,
      paymentMethod: "CARD",
      sku: "BNR-PVC-440",
      materialQty: 14,
      comment: "Delayed 1 day waiting for extra grommet reinforcement batch.",
    },
    {
      trackingId: "PFE-2026-00005",
      customerCode: "CUST-0003",
      title: "Organic Tea Jar Vinyl Labels",
      description: "Waterproof die-cut product labels across 4 seasonal flavors.",
      printType: "DIGITAL",
      quantity: 5000,
      substrate: "Self-Adhesive Matte Vinyl",
      colorMode: "CMYK + White",
      finishingSpec: "Kiss-cut rolls for automatic applicator",
      priority: "HIGH",
      stage: "QUALITY_CONTROL",
      dueDays: 2,
      createdDaysAgo: 6,
      total: 920,
      paid: 500,
      paymentMethod: "BANK_TRANSFER",
      sku: "VNL-SAV-137",
      materialQty: 18,
      comment: "Checking Pantone green delta-E across roll #2 and #3.",
    },
    {
      trackingId: "PFE-2026-00006",
      customerCode: "CUST-0001",
      title: "VIP Membership Welcome Folders",
      description: "Twin-pocket presentation folders with business card slit.",
      printType: "OFFSET",
      quantity: 1500,
      substrate: "300gsm Gloss Art Card",
      colorMode: "CMYK",
      finishingSpec: "Matte lamination + pocket gluing",
      priority: "NORMAL",
      stage: "FINISHING",
      dueDays: 3,
      createdDaysAgo: 5,
      total: 1480,
      paid: 740,
      paymentMethod: "BANK_TRANSFER",
      sku: "FIN-LAM-MAT",
      materialQty: 2,
    },
    {
      trackingId: "PFE-2026-00007",
      customerCode: "CUST-0002",
      title: "Storefront Window Cling Decals",
      description: "Promotional end-of-season sale vinyl graphics for 14 stores.",
      printType: "LARGE_FORMAT",
      quantity: 28,
      substrate: "Matte Adhesive Vinyl",
      colorMode: "CMYK",
      finishingSpec: "Contour cut + transfer tape",
      priority: "URGENT",
      stage: "PRINTING",
      dueDays: -2, // Delayed!
      createdDaysAgo: 6,
      total: 1120,
      paid: 0,
      sku: "VNL-SAV-137",
      materialQty: 22,
      comment: "Running on Roland Eco-Solvent Press #2; pass 14/28 complete.",
    },
    {
      trackingId: "PFE-2026-00008",
      customerCode: "CUST-0004",
      title: "Attendee Lanyards & Badge Cards",
      description: "Double-sided variable QR conference badges on thick cardstock.",
      printType: "DIGITAL",
      quantity: 1200,
      substrate: "300gsm Art Card",
      colorMode: "CMYK",
      finishingSpec: "Round corners + slot punch",
      priority: "HIGH",
      stage: "PRINTING_QUEUE",
      dueDays: 2,
      createdDaysAgo: 4,
      total: 640,
      paid: 640,
      paymentMethod: "CARD",
      sku: "PAP-300-GLS",
      materialQty: 150,
    },
    {
      trackingId: "PFE-2026-00009",
      customerCode: "CUST-0003",
      title: "Farmers Market A-Frame Inserts",
      description: "Weather-resistant foamboard signage for weekend booths.",
      printType: "SCREEN",
      quantity: 16,
      substrate: "5mm PVC Foamboard",
      colorMode: "CMYK",
      finishingSpec: "Direct UV print + protective coat",
      priority: "NORMAL",
      stage: "PRE_PRESS",
      dueDays: 4,
      createdDaysAgo: 3,
      total: 520,
      paid: 200,
      paymentMethod: "CASH",
      sku: "INK-CMYK-1L",
      materialQty: 1,
    },
    {
      trackingId: "PFE-2026-00010",
      customerCode: "CUST-0001",
      title: "Annual Shareholder Report Summary",
      description: "Executive bi-fold brochure awaiting client proof sign-off.",
      printType: "OFFSET",
      quantity: 600,
      substrate: "120gsm Matte Coated",
      colorMode: "CMYK",
      finishingSpec: "Score & bi-fold",
      priority: "HIGH",
      stage: "DESIGN_APPROVAL",
      dueDays: 3,
      createdDaysAgo: 3,
      total: 790,
      paid: 0,
      sku: "PAP-120-MAT",
      materialQty: 300,
      comment: "Proof v2 uploaded — please confirm financial chart colors.",
      isInternalComment: false,
    },
    {
      trackingId: "PFE-2026-00011",
      customerCode: "CUST-0005",
      title: "Seasonal Menu Flyers (A5)",
      description: "Double-sided cafe menu insert with coffee pairing guide.",
      printType: "DIGITAL",
      quantity: 2000,
      substrate: "120gsm Matte Coated",
      colorMode: "CMYK",
      finishingSpec: "Trim to A5",
      priority: "NORMAL",
      stage: "DESIGN_APPROVAL",
      dueDays: 5,
      createdDaysAgo: 2,
      total: 360,
      paid: 180,
      paymentMethod: "MOBILE_BANKING",
      sku: "PAP-120-MAT",
      materialQty: 250,
    },
    {
      trackingId: "PFE-2026-00012",
      customerCode: "CUST-0002",
      title: "Garment Swing Hang Tags",
      description: "Custom die-cut brand tags with cotton twine hole.",
      printType: "OFFSET",
      quantity: 10000,
      substrate: "300gsm Art Card",
      colorMode: "CMYK + Black Foil",
      finishingSpec: "Eyelet punch + foil",
      priority: "LOW",
      stage: "DESIGN_REVIEW",
      dueDays: 8,
      createdDaysAgo: 1,
      total: 1050,
      paid: 0,
      sku: "PAP-300-GLS",
      materialQty: 400,
      comment: "Checking 3mm bleed margin around barcode zone.",
    },
    {
      trackingId: "PFE-2026-00013",
      customerCode: "CUST-0001",
      title: "Flagship Store Hanging Ceiling Banners",
      description: "Double-sided suspended directional signage for Q1 store refresh.",
      printType: "FLEX",
      quantity: 12,
      substrate: "440gsm Frontlit Banner",
      colorMode: "CMYK",
      finishingSpec: "Top/bottom pole pockets",
      priority: "NORMAL",
      stage: "ORDER_CREATED",
      dueDays: 9,
      createdDaysAgo: 0,
      total: 720,
      paid: 0,
      sku: "BNR-PVC-440",
      materialQty: 20,
    },
  ];

  // Ensure tracking counter stays strictly ahead of seeded IDs
  await prisma.trackingCounter.upsert({
    where: { year: 2026 },
    update: { lastNumber: 13 },
    create: { year: 2026, lastNumber: 13 },
  });

  for (const seed of orderSeeds) {
    const existing = await prisma.order.findUnique({ where: { trackingId: seed.trackingId } });
    if (existing) continue;

    const currentIdx = getStageIndex(seed.stage);
    const isDelivered = seed.stage === "DELIVERED";
    const createdAt = hoursAgo(seed.createdDaysAgo * 24 + 4);
    const dueDate = daysFromNow(seed.dueDays);
    const inventoryItemId = inventoryBySku[seed.sku];
    const unitPrice = roundMoney(seed.total / seed.quantity);
    const stagesData = WORKFLOW_STAGES.map((st, idx) => {
      const assignedToId = roleToUserId[DEFAULT_ROLE_FOR_STAGE[st]];
      const stStartedAt = new Date(createdAt.getTime() + idx * 6 * 60 * 60 * 1000);
      const stCompletedAt = new Date(stStartedAt.getTime() + (2.5 + (idx % 4) * 1.5) * 60 * 60 * 1000);

      if (isDelivered || idx < currentIdx) {
        return {
          stage: st,
          sequence: idx + 1,
          status: "COMPLETED" as const,
          assignedToId,
          completedById: assignedToId,
          startedAt: stStartedAt,
          completedAt: stCompletedAt,
        };
      }
      if (idx === currentIdx) {
        return {
          stage: st,
          sequence: idx + 1,
          status: getInitialNextStageStatus(st),
          assignedToId,
          startedAt: stStartedAt,
        };
      }
      return {
        stage: st,
        sequence: idx + 1,
        status: "PENDING" as const,
        assignedToId,
      };
    });

    const progressPercent = calculateProgressPercent(stagesData);
    const paymentStatus =
      seed.paid <= 0 ? "UNPAID" : seed.paid >= seed.total ? "PAID" : "PARTIAL";

    const deliveredAt = isDelivered ? daysFromNow(seed.dueDays - 1) : null;

    const order = await prisma.order.create({
      data: {
        trackingId: seed.trackingId,
        customerId: customers[seed.customerCode],
        title: seed.title,
        description: seed.description,
        printType: seed.printType,
        quantity: seed.quantity,
        substrate: seed.substrate,
        colorMode: seed.colorMode,
        finishingSpec: seed.finishingSpec,
        priority: seed.priority,
        currentStage: seed.stage,
        progressPercent,
        status: isDelivered ? "COMPLETED" : "ACTIVE",
        dueDate,
        startedAt: createdAt,
        completedAt: deliveredAt,
        deliveredAt,
        subtotal: seed.total,
        discount: 0,
        tax: 0,
        totalAmount: seed.total,
        amountPaid: seed.paid,
        paymentStatus,
        inventoryConsumed: currentIdx >= getStageIndex("PRINTING"),
        assignedToId: roleToUserId[DEFAULT_ROLE_FOR_STAGE[seed.stage]],
        createdById: users.sales.id,
        createdAt,
        items: {
          create: [
            {
              inventoryItemId,
              name: seed.title,
              description: seed.substrate,
              quantity: seed.quantity,
              unitPrice,
              materialQty: seed.materialQty,
              lineTotal: seed.total,
            },
          ],
        },
        stages: { create: stagesData },
      },
    });

    // Seed history entries for completed/active steps
    const historyEntries = stagesData
      .filter((s) => s.status !== "PENDING")
      .map((s) => ({
        orderId: order.id,
        stage: s.stage,
        fromStage: s.sequence > 1 ? WORKFLOW_STAGES[s.sequence - 2] : null,
        toStage: s.stage,
        fromStatus: null,
        toStatus: s.status,
        action:
          s.sequence === 1
            ? "ORDER_CREATED"
            : s.status === "COMPLETED"
              ? "STAGE_COMPLETED"
              : "STAGE_UPDATED",
        note: `${STAGE_LABELS[s.stage]} marked ${s.status.toLowerCase().replace("_", " ")}.`,
        performedById: s.assignedToId ?? users.sales.id,
        createdAt: s.completedAt ?? s.startedAt ?? createdAt,
      }));
    await prisma.workflowHistory.createMany({ data: historyEntries });

    if (seed.comment) {
      await prisma.orderComment.create({
        data: {
          orderId: order.id,
          stage: seed.stage,
          authorId: roleToUserId[DEFAULT_ROLE_FOR_STAGE[seed.stage]],
          body: seed.comment,
          isInternal: seed.isInternalComment ?? true,
        },
      });
    }

    if (seed.paid > 0) {
      await prisma.payment.create({
        data: {
          orderId: order.id,
          customerId: customers[seed.customerCode],
          amount: seed.paid,
          method: seed.paymentMethod ?? "BANK_TRANSFER",
          status: "COMPLETED",
          reference: `REF-${seed.trackingId.slice(-5)}`,
          note: seed.paid >= seed.total ? "Full invoice settlement" : "Advance deposit",
          recordedById: users.sales.id,
          paidAt: hoursAgo(Math.max(1, seed.createdDaysAgo * 12)),
        },
      });
    }
  }

  // Seed initial notifications for admin & manager
  const existingNotifs = await prisma.notification.count();
  if (existingNotifs === 0) {
    const delayedOrder = await prisma.order.findUnique({ where: { trackingId: "PFE-2026-00007" } });
    const approvalOrder = await prisma.order.findUnique({ where: { trackingId: "PFE-2026-00010" } });
    await prisma.notification.createMany({
      data: [
        {
          userId: users.admin.id,
          orderId: delayedOrder?.id ?? null,
          type: "ORDER_DELAYED",
          title: "Order delayed: PFE-2026-00007",
          message: '"Storefront Window Cling Decals" is past due in Printing.',
        },
        {
          userId: users.admin.id,
          orderId: approvalOrder?.id ?? null,
          type: "APPROVAL_REQUIRED",
          title: "Approval required: PFE-2026-00010",
          message: '"Annual Shareholder Report Summary" proof is awaiting sign-off.',
        },
        {
          userId: users.admin.id,
          type: "LOW_STOCK",
          title: "Low stock alert: Self-Adhesive Matte Vinyl Roll",
          message: "VNL-SAV-137 is down to 42 meters (reorder level: 60 meters).",
        },
      ],
    });
  }

  console.log("Seed complete! Demo password:", DEMO_PASSWORD);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
