/**
 * Mock ops data for screens not covered by inventory/investors mocks:
 * users, enquiries, payments, assumptions, content, settings, audit, rules, folders, dashboard.
 */
import { createClientId } from "@/lib/ids";
import type {
  Assumption,
  AssumptionVersion,
  AuditRecord,
  ContentBlock,
  DashboardStats,
  Enquiry,
  Folder,
  InternalUser,
  PaymentSchedule,
  PlatformSettings,
  Role,
  SignalRule,
} from "@/models";
import type { ContentWriteInput } from "@/services/contentApi";
import type { EnquiryPatchInput } from "@/services/enquiriesApi";
import { mockListActivity, mockListDocuments, mockListInvitations, mockListInvestors, mockListSignals } from "@/services/mockInvestors";
import { mockListDevelopments, mockListProperties } from "@/services/mockInventory";

const STORAGE_KEY = "jm-admin-mock-ops-v1";

type OpsDb = {
  users: InternalUser[];
  enquiries: Enquiry[];
  payments: PaymentSchedule[];
  assumptions: Assumption[];
  assumptionVersions: AssumptionVersion[];
  content: ContentBlock[];
  settings: PlatformSettings;
  audit: AuditRecord[];
  rules: SignalRule[];
  folders: Folder[];
};

function nowIso() {
  return new Date().toISOString();
}

function delay<T>(value: T, ms = 120): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(value), ms);
  });
}

function seedUsers(): InternalUser[] {
  return [
    {
      id: "user-mock-admin",
      name: "Ops Admin",
      email: "admin@josephmews.com",
      role: "super_admin",
      status: "active",
      assignedInvestorIds: [],
      lastLoginAt: nowIso(),
      invitationStatus: null,
      createdAt: nowIso(),
    },
    {
      id: "user-mock-agent",
      name: "Alex Agent",
      email: "agent@josephmews.com",
      role: "agent",
      status: "active",
      assignedInvestorIds: ["inv-mock-raheel8"],
      lastLoginAt: nowIso(),
      invitationStatus: "accepted",
      createdAt: nowIso(),
    },
    {
      id: "user-mock-viewer",
      name: "Vera Viewer",
      email: "viewer@josephmews.com",
      role: "viewer",
      status: "active",
      assignedInvestorIds: [],
      lastLoginAt: null,
      invitationStatus: "accepted",
      createdAt: nowIso(),
    },
  ];
}

function seedDb(): OpsDb {
  const assumptionId = "asm-mock-yield";
  return {
    users: seedUsers(),
    enquiries: [
      {
        id: "enq-mock-1",
        investorId: "inv-mock-raheel8",
        investorName: "Raheel8",
        propertyId: "prop-mock-hbr-1b",
        developmentId: "dev-mock-harbour",
        type: "property_interest",
        message: "Interested in Harbour Residences 1-bed — please share payment options.",
        submittedAt: nowIso(),
        assignedAgentId: "user-mock-agent",
        status: "new",
        priority: "high",
        latestAction: "Awaiting first response",
        followUpDate: null,
        linkedSignalId: "sig-mock-1",
        outcome: null,
      },
    ],
    payments: [
      {
        id: "pay-mock-1",
        investorId: "inv-mock-raheel8",
        propertyId: "prop-mock-hbr-1b",
        totalPurchaseAmount: 425000,
        milestones: [
          {
            id: "ms-mock-1",
            label: "Deposit",
            percentOrAmount: "amount",
            value: 85000,
            dueDate: new Date().toISOString().slice(0, 10),
            status: "upcoming",
            paidDate: null,
            reference: null,
            notes: "On reservation",
          },
          {
            id: "ms-mock-2",
            label: "Balance",
            percentOrAmount: "amount",
            value: 340000,
            dueDate: "2027-06-30",
            status: "upcoming",
            paidDate: null,
            reference: null,
            notes: "On completion",
          },
        ],
        notes: "Standard staged plan",
        updatedAt: nowIso(),
      },
    ],
    assumptions: [
      {
        id: assumptionId,
        key: "gross_yield",
        label: "Gross rental yield",
        value: 5.2,
        unit: "%",
        description: "Default gross yield used in investor calculator projections.",
        scope: "global",
        scopeRefId: null,
        effectiveDate: nowIso().slice(0, 10),
        updatedAt: nowIso(),
        updatedBy: "Ops Admin",
        sourceNote: "Seeded mock assumption",
      },
      {
        id: "asm-mock-growth",
        key: "capital_growth",
        label: "Expected capital growth",
        value: 3.8,
        unit: "%",
        description: "Annual capital growth assumption.",
        scope: "global",
        scopeRefId: null,
        effectiveDate: nowIso().slice(0, 10),
        updatedAt: nowIso(),
        updatedBy: "Ops Admin",
        sourceNote: "Seeded mock assumption",
      },
    ],
    assumptionVersions: [
      {
        id: "asv-mock-1",
        assumptionId,
        previousValue: 5.0,
        newValue: 5.2,
        changedAt: nowIso(),
        changedBy: "Ops Admin",
        note: "Updated for Harbour Residences comps",
      },
    ],
    content: [
      {
        id: "cnt-mock-explore-hero",
        key: "explore.hero",
        title: "Explore hero",
        area: "explore",
        body: "Discover off-plan opportunities with Joseph Mews.",
        status: "published",
        updatedAt: nowIso(),
        updatedBy: "Ops Admin",
      },
    ],
    settings: {
      maintenanceBanner: false,
      inviteOnly: false,
    },
    audit: [
      {
        id: "aud-mock-1",
        userId: "user-mock-admin",
        userName: "Ops Admin",
        action: "create",
        entityType: "development",
        entityId: "dev-mock-harbour",
        previousValue: null,
        newValue: "Harbour Residences",
        timestamp: nowIso(),
        ip: "127.0.0.1",
      },
    ],
    rules: [
      {
        id: "rule-mock-1",
        name: "Repeat property views",
        description: "Flag investors who view the same property 3+ times in 7 days.",
        eventType: "property_view",
        threshold: 3,
        windowDays: 7,
        intentLevel: "medium",
        enabled: true,
        suggestedAction: "Share brochure and book a discovery call.",
      },
    ],
    folders: [
      {
        id: "fld-mock-contracts",
        name: "Contracts",
        parentId: null,
        category: "legal",
        investorId: null,
        isTemplate: true,
      },
      {
        id: "fld-mock-kyc",
        name: "KYC",
        parentId: null,
        category: "compliance",
        investorId: "inv-mock-raheel8",
        isTemplate: false,
      },
    ],
  };
}

function readDb(): OpsDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = seedDb();
      writeDb(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as OpsDb;
    if (!Array.isArray(parsed.users)) {
      const seeded = seedDb();
      writeDb(seeded);
      return seeded;
    }
    return {
      ...seedDb(),
      ...parsed,
      users: parsed.users ?? [],
      enquiries: parsed.enquiries ?? [],
      payments: parsed.payments ?? [],
      assumptions: parsed.assumptions ?? [],
      assumptionVersions: parsed.assumptionVersions ?? [],
      content: parsed.content ?? [],
      settings: parsed.settings ?? seedDb().settings,
      audit: parsed.audit ?? [],
      rules: parsed.rules ?? [],
      folders: parsed.folders ?? [],
    };
  } catch {
    const seeded = seedDb();
    writeDb(seeded);
    return seeded;
  }
}

function writeDb(db: OpsDb) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function pushAudit(
  db: OpsDb,
  partial: Omit<AuditRecord, "id" | "timestamp" | "ip"> & { ip?: string | null },
) {
  db.audit.unshift({
    id: createClientId(),
    timestamp: nowIso(),
    ip: partial.ip ?? "127.0.0.1",
    ...partial,
  });
}

export async function mockListUsers(): Promise<InternalUser[]> {
  return delay([...readDb().users]);
}

export async function mockListAgents(): Promise<InternalUser[]> {
  const agents = readDb().users.filter((u) => u.role === "agent" || u.role === "super_admin");
  return delay(agents);
}

export async function mockUpdateUser(
  userId: string,
  patch: Partial<InternalUser>,
): Promise<InternalUser> {
  const db = readDb();
  const idx = db.users.findIndex((u) => String(u.id) === String(userId));
  if (idx < 0) throw new Error(`User ${userId} not found.`);
  db.users[idx] = { ...db.users[idx], ...patch, id: db.users[idx].id };
  pushAudit(db, {
    userId: "user-mock-admin",
    userName: "Ops Admin",
    action: "update",
    entityType: "user",
    entityId: userId,
    previousValue: null,
    newValue: JSON.stringify(patch),
  });
  writeDb(db);
  return delay(db.users[idx]);
}

export async function mockInviteUser(input: {
  name: string;
  email: string;
  role: Role;
}): Promise<InternalUser> {
  const db = readDb();
  const user: InternalUser = {
    id: createClientId(),
    name: input.name,
    email: input.email,
    role: input.role,
    status: "invited",
    assignedInvestorIds: [],
    lastLoginAt: null,
    invitationStatus: "sent",
    createdAt: nowIso(),
  };
  db.users.unshift(user);
  pushAudit(db, {
    userId: "user-mock-admin",
    userName: "Ops Admin",
    action: "invite",
    entityType: "user",
    entityId: user.id,
    previousValue: null,
    newValue: user.email,
  });
  writeDb(db);
  return delay(user);
}

export async function mockListEnquiries(): Promise<Enquiry[]> {
  return delay([...readDb().enquiries]);
}

export async function mockUpdateEnquiry(
  enquiryId: string,
  patch: EnquiryPatchInput,
): Promise<Enquiry> {
  const db = readDb();
  const idx = db.enquiries.findIndex((e) => String(e.id) === String(enquiryId));
  if (idx < 0) throw new Error(`Enquiry ${enquiryId} not found.`);
  db.enquiries[idx] = { ...db.enquiries[idx], ...patch, id: db.enquiries[idx].id };
  writeDb(db);
  return delay(db.enquiries[idx]);
}

export async function mockListPayments(): Promise<PaymentSchedule[]> {
  return delay([...readDb().payments]);
}

export async function mockSavePayment(input: PaymentSchedule): Promise<PaymentSchedule> {
  const db = readDb();
  const next: PaymentSchedule = {
    ...input,
    id: input.id || createClientId(),
    updatedAt: nowIso(),
  };
  const idx = db.payments.findIndex((p) => String(p.id) === String(next.id));
  if (idx >= 0) db.payments[idx] = next;
  else db.payments.unshift(next);
  writeDb(db);
  return delay(next);
}

export async function mockListAssumptions(): Promise<Assumption[]> {
  return delay([...readDb().assumptions]);
}

export async function mockListAssumptionVersions(
  assumptionId?: string,
): Promise<AssumptionVersion[]> {
  const rows = readDb().assumptionVersions.filter(
    (v) => !assumptionId || String(v.assumptionId) === String(assumptionId),
  );
  return delay(rows);
}

export async function mockUpdateAssumption(
  assumptionId: string,
  value: number,
  note: string,
  extras?: { sourceNote?: string; effectiveDate?: string },
): Promise<Assumption> {
  const db = readDb();
  const idx = db.assumptions.findIndex((a) => String(a.id) === String(assumptionId));
  if (idx < 0) throw new Error(`Assumption ${assumptionId} not found.`);
  const prev = db.assumptions[idx];
  const next: Assumption = {
    ...prev,
    value,
    sourceNote: extras?.sourceNote ?? note,
    effectiveDate: extras?.effectiveDate ?? prev.effectiveDate,
    updatedAt: nowIso(),
    updatedBy: "Ops Admin",
  };
  db.assumptions[idx] = next;
  db.assumptionVersions.unshift({
    id: createClientId(),
    assumptionId,
    previousValue: prev.value,
    newValue: value,
    changedAt: nowIso(),
    changedBy: "Ops Admin",
    note,
  });
  writeDb(db);
  return delay(next);
}

export async function mockListContent(): Promise<ContentBlock[]> {
  return delay([...readDb().content]);
}

export async function mockSaveContent(input: ContentWriteInput): Promise<ContentBlock> {
  const db = readDb();
  if (input.id) {
    const idx = db.content.findIndex((c) => String(c.id) === String(input.id));
    if (idx < 0) throw new Error(`Content ${input.id} not found.`);
    db.content[idx] = {
      ...db.content[idx],
      key: input.key,
      title: input.title,
      area: input.area ?? db.content[idx].area,
      body: input.body ?? db.content[idx].body,
      status: input.status ?? db.content[idx].status,
      updatedAt: nowIso(),
      updatedBy: "Ops Admin",
    };
    writeDb(db);
    return delay(db.content[idx]);
  }
  const created: ContentBlock = {
    id: createClientId(),
    key: input.key,
    title: input.title,
    area: input.area ?? "general",
    body: input.body ?? "",
    status: input.status ?? "draft",
    updatedAt: nowIso(),
    updatedBy: "Ops Admin",
  };
  db.content.unshift(created);
  writeDb(db);
  return delay(created);
}

export async function mockGetSettings(): Promise<PlatformSettings> {
  return delay({ ...readDb().settings });
}

export async function mockUpdateSettings(
  patch: Partial<PlatformSettings>,
): Promise<PlatformSettings> {
  const db = readDb();
  db.settings = { ...db.settings, ...patch };
  writeDb(db);
  return delay({ ...db.settings });
}

export async function mockListAudit(): Promise<AuditRecord[]> {
  return delay([...readDb().audit]);
}

export async function mockListRules(): Promise<SignalRule[]> {
  return delay([...readDb().rules]);
}

export async function mockUpdateRule(
  ruleId: string,
  patch: Partial<SignalRule>,
): Promise<SignalRule> {
  const db = readDb();
  const idx = db.rules.findIndex((r) => String(r.id) === String(ruleId));
  if (idx < 0) throw new Error(`Rule ${ruleId} not found.`);
  db.rules[idx] = { ...db.rules[idx], ...patch, id: db.rules[idx].id };
  writeDb(db);
  return delay(db.rules[idx]);
}

export async function mockListFolders(investorId?: string | null): Promise<Folder[]> {
  const rows = readDb().folders.filter((f) => {
    if (investorId == null || investorId === "") return true;
    return f.investorId == null || String(f.investorId) === String(investorId);
  });
  return delay(rows);
}

export async function mockSaveDocument(input: {
  name: string;
} & Partial<import("@/models").DocumentAsset>): Promise<import("@/models").DocumentAsset> {
  const { mockUploadInvestorDocument } = await import("@/services/mockInvestors");
  const investorId = input.investorId || "inv-mock-raheel8";
  const blob = new Blob([`Mock document: ${input.name}`], { type: "text/plain" });
  const file = new File([blob], input.name.endsWith(".txt") ? input.name : `${input.name}.txt`, {
    type: "text/plain",
  });
  const { document } = await mockUploadInvestorDocument(investorId, {
    file,
    name: input.name,
    visibility: input.visibility,
    category: input.category,
    folderId: input.folderId,
    propertyId: input.propertyId,
  });
  return document;
}

export async function mockGetDashboardStats(): Promise<DashboardStats> {
  const [investors, properties, developments, enquiries, signals, activity, docs, invites, payments] =
    await Promise.all([
      mockListInvestors(),
      mockListProperties(),
      mockListDevelopments(),
      mockListEnquiries(),
      mockListSignals(),
      mockListActivity(),
      mockListDocuments(),
      mockListInvitations(),
      mockListPayments(),
    ]);

  const openEnquiries = enquiries.filter(
    (e) =>
      e.status === "new" ||
      e.status === "assigned" ||
      e.status === "contacted" ||
      e.status === "in_progress",
  );

  const stats: DashboardStats = {
    totalInvestors: investors.length,
    invitedUsers: investors.filter(
      (i) => i.signUpStatus === "invited" || i.invitationStatus === "sent",
    ).length,
    signedUpUsers: investors.filter((i) => i.signUpStatus === "signed_up").length,
    pendingInvitations: invites.filter(
      (i) => i.status === "created" || i.status === "sent" || i.status === "delivered",
    ).length,
    activeProperties: properties.filter((p) => p.status !== "archived").length,
    activeDevelopments: developments.filter((d) => d.status !== "archived").length,
    openEnquiries: openEnquiries.length,
    highIntentInvestors: investors.filter(
      (i) => i.intentLevel === "high" || i.intentLevel === "urgent",
    ).length,
    upcomingPayments: payments.reduce(
      (n, p) => n + p.milestones.filter((m) => m.status === "upcoming" || m.status === "due").length,
      0,
    ),
    recentDocuments: docs.slice(0, 5),
    highPrioritySignals: signals
      .filter((s) => s.intentLevel === "high" || s.intentLevel === "urgent" || s.status === "new")
      .slice(0, 5),
    recentActivity: activity.slice(0, 8),
    newEnquiries: openEnquiries.slice(0, 5),
    recentInvites: invites.slice(0, 5),
    upcomingMilestones: payments.flatMap((p) =>
      p.milestones
        .filter((m) => m.status === "upcoming" || m.status === "due")
        .map((m) => ({
          id: m.id,
          label: m.label,
          dueDate: m.dueDate,
          status: m.status,
          scheduleId: p.id,
        })),
    ).slice(0, 8),
    attentionProperties: properties.filter((p) => p.status === "draft").slice(0, 5),
  };

  return delay(stats);
}

export function resetMockOps() {
  localStorage.removeItem(STORAGE_KEY);
}
