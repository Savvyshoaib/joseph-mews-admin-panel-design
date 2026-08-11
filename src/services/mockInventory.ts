/**
 * Local mock inventory for Developments + Properties.
 * Persists to localStorage (`jm-admin-mock-inventory-v1`) so FE testing survives reloads.
 */
import { createClientId } from "@/lib/ids";
import type { Development, PropertyUnit } from "@/models";
import {
  mergeSavedDevelopment,
  type DevelopmentWriteInput,
} from "@/services/developmentsApi";
import { USE_MOCK_DATA as USE_MOCK_INVENTORY } from "@/services/mockFlags";
import {
  propertyFromWriteInput,
  type PropertyWriteInput,
} from "@/services/propertiesApi";

export { USE_MOCK_INVENTORY };

const STORAGE_KEY = "jm-admin-mock-inventory-v1";

type InventoryDb = {
  developments: Development[];
  properties: PropertyUnit[];
};

function nowIso() {
  return new Date().toISOString();
}

function seedDb(): InventoryDb {
  const developmentId = "dev-mock-harbour";
  const development: Development = {
    id: developmentId,
    reference: "HBR-01",
    name: "Harbour Residences",
    developer: "Joseph Mews Developments",
    address: "12 Quayside Walk",
    city: "London",
    region: "Greater London",
    postcode: "E14 9SG",
    description: "Waterfront apartments for investor portfolios.",
    status: "available",
    completionDate: "2027-06-30",
    propertyTypes: ["1-bed", "2-bed"],
    startingPrice: 425000,
    expectedRentalYield: 5.2,
    expectedCapitalGrowth: 3.8,
    image: "",
    amenities: ["Concierge", "Gym", "River views"],
    highlights: ["Zone 2", "Crossrail nearby", "High rental demand"],
    locationInfo: "Canary Wharf fringe with strong tenant demand.",
    availableUnits: 12,
    totalUnits: 48,
    featured: true,
    visibleInExplore: true,
    paymentPlanSummary: "20% deposit · 80% on completion",
    tenure: "Leasehold",
    leaseYears: 125,
    updatedAt: nowIso(),
    updatedBy: "mock",
  };

  const property: PropertyUnit = {
    id: "prop-mock-hbr-1b",
    reference: "HBR-1B-01",
    name: "Harbour Residences · 1 Bed",
    developmentId,
    propertyType: "1-bed",
    bedrooms: 1,
    bathrooms: 1,
    sizeSqft: 520,
    floor: "8",
    purchasePrice: 425000,
    currentValue: 425000,
    reservationStatus: "",
    status: "draft",
    completionDate: development.completionDate,
    rentalEstimate: 1850,
    serviceCharge: 2400,
    groundRent: 250,
    managementFee: 0,
    projectedGrossYield: 5.2,
    projectedNetYield: 4.1,
    projectedCapitalGrowth: 3.8,
    paymentPlanSummary: development.paymentPlanSummary,
    standardPaymentPlan: {
      name: "Standard staged plan",
      stages: [
        { label: "Deposit", percent: 20, trigger: "On reservation" },
        { label: "Balance", percent: 80, trigger: "On completion" },
      ],
    },
    paymentPlan: null,
    image: "",
    images: [],
    visibleInExplore: false,
    assignedInvestorId: null,
    city: development.city,
    address: development.address,
    region: development.region,
    location: development.address,
    postcode: development.postcode,
    highlights: [...development.highlights],
    amenities: [...development.amenities],
    locationInfo: development.locationInfo,
    loanBalance: 340000,
    equity: 85000,
    monthlyMortgage: 1450,
    occupancy: 0,
    updatedAt: nowIso(),
    updatedBy: "mock",
  };

  return {
    developments: [development],
    properties: [property],
  };
}

function readDb(): InventoryDb {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = seedDb();
      writeDb(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as InventoryDb;
    if (!Array.isArray(parsed.developments) || !Array.isArray(parsed.properties)) {
      const seeded = seedDb();
      writeDb(seeded);
      return seeded;
    }
    return parsed;
  } catch {
    const seeded = seedDb();
    writeDb(seeded);
    return seeded;
  }
}

function writeDb(db: InventoryDb) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function delay<T>(value: T, ms = 180): Promise<T> {
  return new Promise((resolve) => {
    window.setTimeout(() => resolve(value), ms);
  });
}

function filesToObjectUrls(files?: File[]): string[] {
  if (!files?.length) return [];
  return files.map((file) => URL.createObjectURL(file));
}

export async function mockListDevelopments(): Promise<Development[]> {
  return delay([...readDb().developments]);
}

export async function mockGetDevelopment(
  developmentId: string,
): Promise<Development | undefined> {
  const item = readDb().developments.find(
    (d) => String(d.id) === String(developmentId),
  );
  return delay(item);
}

export async function mockSaveDevelopment(
  input: DevelopmentWriteInput,
): Promise<Development> {
  const db = readDb();
  const id = String(input.id || createClientId());
  const existingKeep =
    input.existingImages?.filter((u) => u && !u.startsWith("blob:")) ??
    (input.image && !String(input.image).startsWith("blob:")
      ? [input.image]
      : []);
  const uploaded = filesToObjectUrls(input.imageFiles);
  const images = [...existingKeep, ...uploaded];
  const saved = mergeSavedDevelopment(id, {
    ...input,
    image: images[0] ?? "",
  }, null);
  saved.image = images[0] ?? "";
  saved.updatedAt = nowIso();
  saved.updatedBy = "mock";

  const idx = db.developments.findIndex((d) => String(d.id) === id);
  if (idx >= 0) db.developments[idx] = saved;
  else db.developments.unshift(saved);
  writeDb(db);
  return delay(saved);
}

export async function mockListProperties(): Promise<PropertyUnit[]> {
  return delay([...readDb().properties]);
}

export async function mockGetProperty(
  propertyId: string,
): Promise<PropertyUnit | undefined> {
  const item = readDb().properties.find(
    (p) => String(p.id) === String(propertyId),
  );
  return delay(item);
}

export async function mockSaveProperty(
  input: PropertyWriteInput,
): Promise<PropertyUnit> {
  const db = readDb();
  const id = String(input.id || createClientId());
  const existingKeep =
    input.existingImages?.filter((u) => u && !u.startsWith("blob:")) ??
    (input.images ?? []).filter((u) => u && !u.startsWith("blob:"));
  const uploaded = filesToObjectUrls(
    input.imageFiles?.length
      ? input.imageFiles
      : input.imageFile
        ? [input.imageFile]
        : [],
  );
  const images = [...existingKeep, ...uploaded];
  const saved = propertyFromWriteInput(id, {
    ...input,
    images,
    image: images[0] ?? "",
  });
  saved.updatedAt = nowIso();
  saved.updatedBy = "mock";

  const idx = db.properties.findIndex((p) => String(p.id) === id);
  if (idx >= 0) db.properties[idx] = saved;
  else db.properties.unshift(saved);
  writeDb(db);
  return delay(saved);
}

function requireProperty(propertyId: string): PropertyUnit {
  const item = readDb().properties.find(
    (p) => String(p.id) === String(propertyId),
  );
  if (!item) {
    throw new Error(`Property ${propertyId} not found in mock inventory.`);
  }
  return item;
}

function patchProperty(
  propertyId: string,
  patch: Partial<PropertyUnit>,
): PropertyUnit {
  const db = readDb();
  const idx = db.properties.findIndex((p) => String(p.id) === String(propertyId));
  if (idx < 0) {
    throw new Error(`Property ${propertyId} not found in mock inventory.`);
  }
  const next = {
    ...db.properties[idx],
    ...patch,
    id: String(propertyId),
    updatedAt: nowIso(),
    updatedBy: "mock",
  };
  db.properties[idx] = next;
  writeDb(db);
  return next;
}

/** Assign / clear investor link on a mock property without a full form rewrite. */
export async function mockSetPropertyInvestor(
  propertyId: string,
  investorId: string | null,
): Promise<PropertyUnit> {
  return delay(patchProperty(propertyId, { assignedInvestorId: investorId }));
}

export async function mockPublishProperty(
  propertyId: string,
): Promise<PropertyUnit> {
  return delay(
    patchProperty(propertyId, {
      status: "available",
      visibleInExplore: true,
    }),
  );
}

export async function mockUnpublishProperty(
  propertyId: string,
): Promise<PropertyUnit> {
  return delay(
    patchProperty(propertyId, {
      visibleInExplore: false,
    }),
  );
}

export async function mockArchiveProperty(
  propertyId: string,
): Promise<PropertyUnit> {
  return delay(patchProperty(propertyId, { status: "archived" }));
}

export async function mockUnarchiveProperty(
  propertyId: string,
): Promise<PropertyUnit> {
  return delay(patchProperty(propertyId, { status: "draft" }));
}

export async function mockDuplicateProperty(
  propertyId: string,
): Promise<PropertyUnit> {
  const source = requireProperty(propertyId);
  const copy: PropertyUnit = {
    ...source,
    id: createClientId(),
    reference: `${source.reference}-COPY`,
    name: `${source.name} (copy)`,
    status: "draft",
    visibleInExplore: false,
    assignedInvestorId: null,
    updatedAt: nowIso(),
    updatedBy: "mock",
  };
  const db = readDb();
  db.properties.unshift(copy);
  writeDb(db);
  return delay(copy);
}

export function resetMockInventory() {
  localStorage.removeItem(STORAGE_KEY);
}
