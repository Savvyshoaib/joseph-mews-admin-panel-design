/**
 * Local mock Investors (+ ownership, notes, activity, invitations, docs, signals).
 * Persists to localStorage (`jm-admin-mock-investors-v1`) for FE testing across reloads.
 */
import { createClientId } from "@/lib/ids";
import type {
  ActivityEvent,
  DocumentAsset,
  IntentSignal,
  Invitation,
  Investor,
  Note,
  PortfolioAssignPlanType,
  PortfolioOwnership,
} from "@/models";
import { ownershipFromProperty } from "@/services/mappers";
import {
  mockGetProperty,
  mockSetPropertyInvestor,
} from "@/services/mockInventory";

const STORAGE_KEY = "jm-admin-mock-investors-v1";

type InvestorsDb = {
  investors: Investor[];
  ownership: PortfolioOwnership[];
  notes: Note[];
  activity: ActivityEvent[];
  invitations: Invitation[];
  documents: DocumentAsset[];
  signals: IntentSignal[];
};

function nowIso() {
  return new Date().toISOString();
}

function delay<T>(value: T, ms = 160): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(value), ms);
  });
}

function seedInvestor(): Investor {
  return {
    id: "inv-mock-raheel8",
    name: "Raheel8",
    firstName: "Raheel",
    lastName: "8",
    email: "raheel8@yopmail.com",
    phone: "+44 7700 900123",
    country: "United Kingdom",
    nationality: "British",
    residencyStatus: "uk_resident",
    assignedAgentId: null,
    accountStatus: "active",
    invitationStatus: "accepted",
    signUpStatus: "signed_up",
    intentLevel: "medium",
    ownedPropertyCount: 0,
    lastActiveAt: nowIso(),
    createdAt: nowIso(),
    investmentPreferences: "London · off-plan · BTL",
    buyingPower: 500000,
    investmentHorizon: "5–7 years",
    riskAppetite: "balanced",
    onboardingStatus: "complete",
  };
}

function seedDb(): InvestorsDb {
  const investor = seedInvestor();
  return {
    investors: [investor],
    ownership: [],
    notes: [
      {
        id: "note-mock-1",
        investorId: investor.id,
        body: "Interested in Harbour Residences 1-bed. Prefers staged payment schedule.",
        authorId: "mock-admin",
        authorName: "Ops Admin",
        kind: "follow_up",
        createdAt: nowIso(),
      },
    ],
    activity: [
      {
        id: "act-mock-1",
        investorId: investor.id,
        type: "profile",
        title: "Investor created",
        detail: "Mock investor seeded for portfolio design work.",
        propertyId: null,
        developmentId: null,
        timestamp: nowIso(),
      },
    ],
    invitations: [],
    documents: [],
    signals: [
      {
        id: "sig-mock-1",
        investorId: investor.id,
        assignedAgentId: null,
        signalType: "repeat_view",
        triggeringActivity: "Viewed Harbour Residences 3× in 7 days",
        propertyId: "prop-mock-hbr-1b",
        developmentId: "dev-mock-harbour",
        intentLevel: "medium",
        generatedAt: nowIso(),
        summary: "Strong interest in Harbour 1-bed unit.",
        suggestedNextAction: "Share payment schedule options and book a call.",
        status: "new",
        agentNotes: "",
        ruleId: null,
      },
    ],
  };
}

function readDb(): InvestorsDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = seedDb();
      writeDb(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as InvestorsDb;
    if (!Array.isArray(parsed.investors)) {
      const seeded = seedDb();
      writeDb(seeded);
      return seeded;
    }
    return {
      investors: parsed.investors ?? [],
      ownership: parsed.ownership ?? [],
      notes: parsed.notes ?? [],
      activity: parsed.activity ?? [],
      invitations: parsed.invitations ?? [],
      documents: parsed.documents ?? [],
      signals: parsed.signals ?? [],
    };
  } catch {
    const seeded = seedDb();
    writeDb(seeded);
    return seeded;
  }
}

function writeDb(db: InvestorsDb) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function pushActivity(
  db: InvestorsDb,
  event: Omit<ActivityEvent, "id" | "timestamp"> & {
    id?: string;
    timestamp?: string;
  },
) {
  db.activity.unshift({
    id: event.id ?? createClientId(),
    investorId: event.investorId,
    type: event.type,
    title: event.title,
    detail: event.detail,
    propertyId: event.propertyId ?? null,
    developmentId: event.developmentId ?? null,
    timestamp: event.timestamp ?? nowIso(),
    metadata: event.metadata,
  });
}

function requireInvestor(investorId: string): Investor {
  const item = readDb().investors.find((i) => String(i.id) === String(investorId));
  if (!item) throw new Error(`Investor ${investorId} not found in mock store.`);
  return item;
}

function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export async function mockListInvestors(): Promise<Investor[]> {
  return delay([...readDb().investors]);
}

export async function mockGetInvestor(
  investorId: string,
): Promise<Investor | undefined> {
  const item = readDb().investors.find((i) => String(i.id) === String(investorId));
  return delay(item);
}

export async function mockUpdateInvestor(
  investorId: string,
  patch: Partial<Investor>,
): Promise<Investor> {
  const db = readDb();
  const idx = db.investors.findIndex((i) => String(i.id) === String(investorId));
  if (idx < 0) throw new Error(`Investor ${investorId} not found in mock store.`);
  const current = db.investors[idx];
  const nextName = patch.name ?? current.name;
  const names = splitName(nextName);
  const next: Investor = {
    ...current,
    ...patch,
    id: current.id,
    name: nextName,
    firstName: patch.firstName ?? names.firstName,
    lastName: patch.lastName ?? names.lastName,
    lastActiveAt: nowIso(),
  };
  db.investors[idx] = next;
  pushActivity(db, {
    investorId: next.id,
    type: "profile",
    title: "Investor updated",
    detail: "Profile fields updated (mock).",
    propertyId: null,
    developmentId: null,
  });
  writeDb(db);
  return delay(next);
}

export async function mockCreateInvestor(input: {
  name: string;
  email: string;
  phone?: string;
  country?: string;
  nationality?: string;
  residencyStatus?: Investor["residencyStatus"];
  assignedAgentId?: string | null;
  accountStatus?: Investor["accountStatus"];
  invitationStatus?: Investor["invitationStatus"];
  propertiesOwned?: number;
  buyingPower?: number;
  riskAppetite?: Investor["riskAppetite"];
}): Promise<Investor> {
  const db = readDb();
  const names = splitName(input.name);
  const investor: Investor = {
    id: createClientId(),
    name: input.name.trim() || input.email,
    firstName: names.firstName,
    lastName: names.lastName,
    email: input.email.trim(),
    phone: input.phone ?? "",
    country: input.country ?? "United Kingdom",
    nationality: input.nationality ?? "",
    residencyStatus: input.residencyStatus ?? "uk_resident",
    assignedAgentId: input.assignedAgentId ?? null,
    accountStatus: input.accountStatus ?? "pending",
    invitationStatus: input.invitationStatus ?? "sent",
    signUpStatus: "invited",
    intentLevel: "low",
    ownedPropertyCount: input.propertiesOwned ?? 0,
    lastActiveAt: null,
    createdAt: nowIso(),
    investmentPreferences: "",
    buyingPower: input.buyingPower ?? 0,
    investmentHorizon: "",
    riskAppetite: input.riskAppetite ?? "balanced",
    onboardingStatus: "invited",
  };
  db.investors.unshift(investor);
  pushActivity(db, {
    investorId: investor.id,
    type: "profile",
    title: "Investor created",
    detail: `Created ${investor.email} (mock).`,
    propertyId: null,
    developmentId: null,
  });
  writeDb(db);
  return delay(investor);
}

export async function mockListOwnership(
  investorId?: string,
): Promise<PortfolioOwnership[]> {
  const rows = readDb().ownership;
  const filtered = investorId
    ? rows.filter((o) => String(o.investorId) === String(investorId))
    : rows;
  return delay([...filtered]);
}

export async function mockAssignProperty(
  investorId: string,
  propertyId: string,
  planType?: PortfolioAssignPlanType,
): Promise<PortfolioOwnership> {
  requireInvestor(investorId);
  const property = await mockGetProperty(propertyId);
  if (!property) {
    throw new Error(`Property ${propertyId} not found in mock inventory.`);
  }

  await mockSetPropertyInvestor(propertyId, investorId);

  const db = readDb();
  const ownership = ownershipFromProperty(investorId, property, planType);
  db.ownership = [
    ...db.ownership.filter((o) => String(o.propertyId) !== String(propertyId)),
    ownership,
  ];

  const invIdx = db.investors.findIndex((i) => String(i.id) === String(investorId));
  if (invIdx >= 0) {
    const ownedIds = new Set(
      db.ownership
        .filter((o) => String(o.investorId) === String(investorId))
        .map((o) => o.propertyId),
    );
    db.investors[invIdx] = {
      ...db.investors[invIdx],
      ownedPropertyCount: ownedIds.size,
      lastActiveAt: nowIso(),
    };
  }

  pushActivity(db, {
    investorId,
    type: "portfolio",
    title: "Property assigned",
    detail: planType
      ? `Assigned ${property.name} · plan: ${planType}`
      : `Assigned ${property.name}`,
    propertyId,
    developmentId: property.developmentId,
  });
  writeDb(db);
  return delay(ownership);
}

export async function mockUnassignProperty(
  investorId: string,
  propertyId: string,
): Promise<void> {
  await mockSetPropertyInvestor(propertyId, null);
  const db = readDb();
  db.ownership = db.ownership.filter(
    (o) =>
      !(
        String(o.investorId) === String(investorId) &&
        String(o.propertyId) === String(propertyId)
      ),
  );
  const invIdx = db.investors.findIndex((i) => String(i.id) === String(investorId));
  if (invIdx >= 0) {
    const ownedIds = new Set(
      db.ownership
        .filter((o) => String(o.investorId) === String(investorId))
        .map((o) => o.propertyId),
    );
    db.investors[invIdx] = {
      ...db.investors[invIdx],
      ownedPropertyCount: ownedIds.size,
      lastActiveAt: nowIso(),
    };
  }
  pushActivity(db, {
    investorId,
    type: "portfolio",
    title: "Property removed",
    detail: `Removed property ${propertyId} from portfolio.`,
    propertyId,
    developmentId: null,
  });
  writeDb(db);
  await delay(undefined);
}

export async function mockListNotes(investorId: string): Promise<Note[]> {
  const items = readDb()
    .notes.filter((n) => String(n.investorId) === String(investorId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return delay(items);
}

export async function mockAddNote(
  investorId: string,
  input: { body: string; kind: Note["kind"] },
): Promise<{ note: Note; message: string }> {
  requireInvestor(investorId);
  const db = readDb();
  const note: Note = {
    id: createClientId(),
    investorId,
    body: input.body.trim(),
    authorId: "mock-admin",
    authorName: "Ops Admin",
    kind: input.kind,
    createdAt: nowIso(),
  };
  db.notes.unshift(note);
  pushActivity(db, {
    investorId,
    type: "note",
    title: "Note added",
    detail: input.body.trim().slice(0, 120),
    propertyId: null,
    developmentId: null,
  });
  writeDb(db);
  return delay({ note, message: "Note created." });
}

export async function mockListActivity(
  investorId?: string,
): Promise<ActivityEvent[]> {
  const rows = readDb().activity;
  const filtered = investorId
    ? rows.filter((a) => String(a.investorId) === String(investorId))
    : rows;
  return delay([...filtered]);
}

export async function mockListInvitations(): Promise<Invitation[]> {
  return delay([...readDb().invitations]);
}

export async function mockCreateInvitation(input: {
  name: string;
  email: string;
  assignedAgentId: string | null;
  propertyIds?: string[];
  folderIds?: string[];
}): Promise<{ invitation: Invitation; investor: Investor }> {
  const investor = await mockCreateInvestor({
    name: input.name,
    email: input.email,
    assignedAgentId: input.assignedAgentId,
    accountStatus: "pending",
    invitationStatus: "sent",
  });
  const db = readDb();
  const invitation: Invitation = {
    id: createClientId(),
    investorId: investor.id,
    email: investor.email,
    name: investor.name,
    assignedAgentId: input.assignedAgentId,
    propertyIds: input.propertyIds ?? [],
    folderIds: input.folderIds ?? [],
    status: "sent",
    sentAt: nowIso(),
    acceptedAt: null,
    lastReminderAt: null,
    expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    link: `https://mock.josephmews.local/invite/${investor.id}`,
    createdAt: nowIso(),
  };
  db.invitations.unshift(invitation);
  writeDb(db);
  return delay({ invitation, investor });
}

export async function mockUpdateInvitation(
  invitationId: string,
  patch: Partial<Invitation>,
): Promise<Invitation> {
  const db = readDb();
  const idx = db.invitations.findIndex((i) => String(i.id) === String(invitationId));
  if (idx < 0) throw new Error(`Invitation ${invitationId} not found in mock store.`);
  const next = { ...db.invitations[idx], ...patch, id: db.invitations[idx].id };
  db.invitations[idx] = next;
  writeDb(db);
  return delay(next);
}

export async function mockListDocuments(filters?: {
  investorId?: string;
  folderId?: string | null;
}): Promise<DocumentAsset[]> {
  let rows = [...readDb().documents];
  if (filters?.investorId) {
    rows = rows.filter((d) => String(d.investorId) === String(filters.investorId));
  }
  if (filters?.folderId !== undefined) {
    rows = rows.filter((d) =>
      filters.folderId == null
        ? d.folderId == null
        : String(d.folderId) === String(filters.folderId),
    );
  }
  return delay(rows);
}

export async function mockUploadInvestorDocument(
  investorId: string,
  input: {
    file: File;
    name?: string;
    visibility?: DocumentAsset["visibility"];
    category?: string;
    folderId?: string | null;
    propertyId?: string | null;
  },
): Promise<{ document: DocumentAsset; message: string }> {
  requireInvestor(investorId);
  const db = readDb();
  const document: DocumentAsset = {
    id: createClientId(),
    name: input.name?.trim() || input.file.name,
    folderId: input.folderId ?? null,
    category: input.category ?? "others",
    investorId,
    propertyId: input.propertyId ?? null,
    developmentId: null,
    paymentMilestoneId: null,
    fileType: input.file.type || "application/octet-stream",
    size: `${Math.max(1, Math.round(input.file.size / 1024))} KB`,
    url: URL.createObjectURL(input.file),
    uploadedBy: "Ops Admin",
    uploadedAt: nowIso(),
    expiryDate: null,
    version: 1,
    visibility: input.visibility ?? "both",
    downloadCount: 0,
    lastViewedAt: null,
  };
  db.documents.unshift(document);
  pushActivity(db, {
    investorId,
    type: "document",
    title: "Document uploaded",
    detail: document.name,
    propertyId: document.propertyId,
    developmentId: null,
  });
  writeDb(db);
  return delay({ document, message: "Document uploaded." });
}

export async function mockListSignals(): Promise<IntentSignal[]> {
  return delay([...readDb().signals]);
}

export async function mockUpdateSignal(
  signalId: string,
  patch: Partial<IntentSignal>,
): Promise<IntentSignal> {
  const db = readDb();
  const idx = db.signals.findIndex((s) => String(s.id) === String(signalId));
  if (idx < 0) throw new Error(`Signal ${signalId} not found in mock store.`);
  db.signals[idx] = { ...db.signals[idx], ...patch, id: db.signals[idx].id };
  writeDb(db);
  return delay(db.signals[idx]);
}

export function resetMockInvestors() {
  localStorage.removeItem(STORAGE_KEY);
}
