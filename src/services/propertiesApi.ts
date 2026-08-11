import { ApiError, apiFormRequest, apiRequest, resolveMediaUrl, unwrapData } from "@/lib/apiClient";
import { toApiDate, toDateInputValue } from "@/lib/format";
import { createClientId } from "@/lib/ids";
import { endpoints } from "@/services/endpoints";
import {
  asRecord,
  asRecordArray,
  type ApiEnvelope,
} from "@/services/mappers";
import type {
  PaymentInstallment,
  PaymentInstallmentStatus,
  PaymentPlan,
  PropertyStatus,
  PropertyUnit,
  StandardPaymentPlan,
  StandardPaymentStage,
} from "@/models";

function envelopeMessage(raw: ApiEnvelope<unknown>, fallback: string): string {
  return raw.message || fallback;
}

function str(value: unknown, fallback = ""): string {
  if (value == null) return fallback;
  return String(value);
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => str(v).trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function mapImageEntry(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value === "string") return resolveMediaUrl(value);
  if (typeof value === "object") {
    const row = asRecord(value);
    return resolveMediaUrl(
      str(row.url ?? row.path ?? row.src ?? row.full_url ?? row.original_url),
    );
  }
  return "";
}

function mapImageList(raw: unknown, fallbackImage?: unknown): string[] {
  const fromArray = Array.isArray(raw)
    ? raw.map(mapImageEntry).filter(Boolean)
    : [];
  const primary = mapImageEntry(fallbackImage);
  const list = [...fromArray];
  if (primary && !list.includes(primary)) list.unshift(primary);
  return list;
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function bool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return fallback;
}

function isPropertyStatus(value: string): value is PropertyStatus {
  return [
    "draft",
    "coming_soon",
    "available",
    "reserved",
    "sold",
    "completed",
    "archived",
    "tenanted",
    "in_build",
    "vacant",
  ].includes(value);
}

function isInstallmentStatus(value: string): value is PaymentInstallmentStatus {
  return value === "paid" || value === "due" || value === "upcoming";
}

function mapStage(raw: Record<string, unknown>): StandardPaymentStage {
  return {
    label: str(raw.label),
    percent: num(raw.percent),
    trigger: str(raw.trigger),
  };
}

function mapInstallment(raw: Record<string, unknown>): PaymentInstallment {
  const status = str(raw.status, "upcoming");
  return {
    id: str(raw.id) || createClientId(),
    label: str(raw.label),
    percent: num(raw.percent),
    amount: num(raw.amount),
    dueDate: toDateInputValue(str(raw.dueDate)),
    paidAt:
      raw.paidAt == null || raw.paidAt === ""
        ? undefined
        : toDateInputValue(str(raw.paidAt)) || undefined,
    status: isInstallmentStatus(status) ? status : "upcoming",
  };
}

function mapStandardPlan(raw: unknown): StandardPaymentPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const stages = Array.isArray(obj.stages)
    ? obj.stages.map((s) => mapStage(asRecord(s)))
    : [];
  return {
    name: str(obj.name, "Standard staged plan"),
    stages,
  };
}

function mapOwnedPlan(raw: unknown): PaymentPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const installments = Array.isArray(obj.installments)
    ? obj.installments.map((i) => mapInstallment(asRecord(i)))
    : Array.isArray(obj.stages)
      ? []
      : [];
  return {
    name: str(obj.name, "Staged off-plan plan"),
    basisPrice: num(obj.basePrice ?? obj.basisPrice),
    installments,
  };
}

export function mapProperty(raw: Record<string, unknown>): PropertyUnit {
  const status = str(raw.status, "draft");
  let paymentPlan = mapOwnedPlan(raw.paymentPlan);
  if (!paymentPlan && Array.isArray(raw.installments) && raw.installments.length > 0) {
    paymentPlan = {
      name: "Staged off-plan plan",
      basisPrice: num(raw.purchasePrice),
      installments: raw.installments.map((i) => mapInstallment(asRecord(i))),
    };
  }
  const ownedEnabled = bool(
    raw.ownedPaymentPlanEnabled,
    Boolean(paymentPlan?.installments.length),
  );

  const images = mapImageList(raw.images, raw.image);
  const image = images[0] ?? "";

  // Prefer unit-style `type` for the Type field when API separates category vs type.
  const unitType = str(raw.type || raw.propertyType, "apartment");

  const exploreClosed = bool(raw.explorePaymentClosed);
  const standard =
    mapStandardPlan(raw.standardPaymentPlan) ??
    (Array.isArray(raw.stages) && raw.stages.length > 0
      ? {
          name: str(raw.standardPlanName, "Standard staged plan"),
          stages: raw.stages.map((s) => mapStage(asRecord(s))),
        }
      : null);

  return {
    id: str(raw.id),
    reference: str(raw.reference),
    name: str(raw.name),
    developmentId:
      raw.developmentId == null || raw.developmentId === ""
        ? null
        : str(raw.developmentId),
    propertyType: unitType,
    bedrooms: num(raw.bedrooms),
    bathrooms: num(raw.bathrooms),
    sizeSqft: num(raw.sizeSqft),
    floor: str(raw.floor),
    purchasePrice: num(raw.purchasePrice),
    currentValue: num(raw.currentValue),
    reservationStatus: str(raw.reservationStatus),
    status: isPropertyStatus(status) ? status : "draft",
    completionDate: toDateInputValue(str(raw.completionDate)),
    rentalEstimate: num(raw.rentalEstimate),
    serviceCharge: num(raw.serviceCharge),
    groundRent: num(raw.groundRent),
    managementFee: num(raw.managementFee),
    projectedGrossYield: num(raw.projectedGrossYield),
    projectedNetYield: num(raw.projectedNetYield),
    projectedCapitalGrowth: num(raw.projectedCapitalGrowth),
    paymentPlanSummary: exploreClosed
      ? "Closed"
      : str(raw.paymentPlanSummary),
    standardPaymentPlan: exploreClosed ? null : standard,
    paymentPlan: ownedEnabled
      ? paymentPlan ?? {
          name: "Staged off-plan plan",
          basisPrice: num(raw.purchasePrice),
          installments: [],
        }
      : null,
    image,
    images,
    visibleInExplore: bool(raw.visibleInExplore),
    assignedInvestorId:
      raw.assignedInvestorId == null || raw.assignedInvestorId === ""
        ? null
        : str(raw.assignedInvestorId),
    city: str(raw.city),
    address: str(raw.address || raw.location),
    region: str(raw.region),
    location: str(raw.location || raw.address),
    postcode: str(raw.postcode),
    highlights: stringList(raw.highlights),
    amenities: stringList(raw.amenities),
    locationInfo: str(raw.locationInfo ?? raw.location_info),
    loanBalance: num(raw.loanBalance),
    equity: num(raw.equity),
    monthlyMortgage: num(raw.monthlyMortgage),
    occupancy: num(raw.occupancy),
    tenantName: raw.tenantName == null ? undefined : str(raw.tenantName),
    tenancyEnd: raw.tenancyEnd == null ? undefined : toDateInputValue(str(raw.tenancyEnd)) || undefined,
    updatedAt: str(raw.updatedAt, new Date().toISOString()),
    updatedBy: str(raw.updatedBy),
  };
}

export type PropertyWriteInput = Partial<PropertyUnit> & {
  name: string;
  /** @deprecated Prefer `imageFiles` — kept for one-file callers. */
  imageFile?: File | null;
  /** New image files for multipart `images[]`. */
  imageFiles?: File[];
  /**
   * Existing gallery URLs to keep on update (removed ones are omitted).
   * Sent as `existingImages[]`.
   */
  existingImages?: string[];
};

/** Build a PropertyUnit from the form payload we just submitted. */
export function propertyFromWriteInput(
  propertyId: string,
  input: PropertyWriteInput,
): PropertyUnit {
  return {
    id: propertyId,
    reference: (input.reference ?? input.name).trim(),
    name: input.name.trim(),
    developmentId: input.developmentId ?? null,
    propertyType: input.propertyType?.trim() || "apartment",
    bedrooms: input.bedrooms ?? 0,
    bathrooms: input.bathrooms ?? 0,
    sizeSqft: input.sizeSqft ?? 0,
    floor: input.floor ?? "",
    purchasePrice: input.purchasePrice ?? 0,
    currentValue: input.currentValue ?? 0,
    reservationStatus: input.reservationStatus ?? "",
    status: input.status ?? "draft",
    completionDate: toDateInputValue(input.completionDate),
    rentalEstimate: input.rentalEstimate ?? 0,
    serviceCharge: input.serviceCharge ?? 0,
    groundRent: input.groundRent ?? 0,
    managementFee: input.managementFee ?? 0,
    projectedGrossYield: input.projectedGrossYield ?? 0,
    projectedNetYield: input.projectedNetYield ?? 0,
    projectedCapitalGrowth: input.projectedCapitalGrowth ?? 0,
    paymentPlanSummary: input.paymentPlanSummary ?? "",
    standardPaymentPlan: input.standardPaymentPlan ?? null,
    paymentPlan: input.paymentPlan ?? null,
    image: input.image ?? input.images?.[0] ?? "",
    images: input.images?.length
      ? input.images
      : input.image
        ? [input.image]
        : [],
    visibleInExplore: Boolean(input.visibleInExplore),
    assignedInvestorId: input.assignedInvestorId ?? null,
    city: input.city ?? "",
    address: input.address ?? input.location ?? "",
    region: input.region ?? "",
    location: input.location || input.address || "",
    postcode: input.postcode ?? "",
    highlights: input.highlights ?? [],
    amenities: input.amenities ?? [],
    locationInfo: input.locationInfo ?? "",
    loanBalance: input.loanBalance ?? 0,
    equity:
      input.equity ??
      Math.max(0, (input.currentValue ?? 0) - (input.loanBalance ?? 0)),
    monthlyMortgage: input.monthlyMortgage ?? 0,
    occupancy: input.occupancy ?? 0,
    tenantName: input.tenantName,
    tenancyEnd: input.tenancyEnd,
    updatedAt: new Date().toISOString(),
    updatedBy: input.updatedBy ?? "",
  };
}

function parsePropertyPayload(data: unknown): PropertyUnit | null {
  if (data == null) return null;
  const record = asRecord(data);
  const unit =
    record.id != null || record.name != null || record.reference != null
      ? record
      : asRecord(record.property ?? record.data);
  if (unit.id == null && !unit.name && !unit.reference) return null;
  const mapped = mapProperty(unit);
  return mapped.id || mapped.name ? mapped : null;
}

/**
 * Prefer API entity when complete; fill gaps from the submitted form so Redux/UI
 * still reflect the save when the PUT response is thin or nested oddly.
 */
export function mergeSavedProperty(
  propertyId: string,
  input: PropertyWriteInput,
  fromApi: PropertyUnit | null,
): PropertyUnit {
  const submitted = propertyFromWriteInput(propertyId, input);
  const keepUrls = (urls: string[] | undefined) =>
    (urls ?? []).filter((u) => u && !u.startsWith("blob:"));

  if (!fromApi) {
    const images = keepUrls(submitted.images);
    return {
      ...submitted,
      images,
      image: images[0] ?? "",
    };
  }

  const apiImages = keepUrls(fromApi.images);
  const images =
    apiImages.length > 0
      ? apiImages
      : fromApi.image && !fromApi.image.startsWith("blob:")
        ? [fromApi.image]
        : keepUrls(submitted.images);

  return {
    ...submitted,
    ...fromApi,
    id: str(fromApi.id || propertyId),
    name: fromApi.name || submitted.name,
    reference: fromApi.reference || submitted.reference,
    paymentPlanSummary: fromApi.paymentPlanSummary || submitted.paymentPlanSummary,
    standardPaymentPlan:
      fromApi.standardPaymentPlan ?? submitted.standardPaymentPlan,
    paymentPlan: fromApi.paymentPlan ?? submitted.paymentPlan,
    images,
    image: images[0] ?? "",
    completionDate: fromApi.completionDate || submitted.completionDate,
  };
}

function appendField(form: FormData, key: string, value: string | Blob) {
  form.append(key, value);
}

function appendObjectArray(
  form: FormData,
  key: string,
  rows: Array<Record<string, string | number | boolean | null | undefined>>,
) {
  rows.forEach((row, index) => {
    for (const [field, value] of Object.entries(row)) {
      if (value === undefined || value === null) continue;
      appendField(form, `${key}[${index}][${field}]`, String(value));
    }
  });
}

/** Build multipart body matching Laravel array validation (bracket keys). */
export function buildPropertyFormData(input: PropertyWriteInput): FormData {
  const form = new FormData();
  const exploreClosed =
    input.standardPaymentPlan == null && input.paymentPlanSummary === "Closed";
  const ownedEnabled = Boolean(input.paymentPlan);
  const unitType = input.propertyType?.trim() || "apartment";
  // API has both: category-ish propertyType + display type. Send apartment when type looks like beds.
  const looksLikeUnitLabel = /\d|bed|bath/i.test(unitType);
  const propertyType = looksLikeUnitLabel ? "apartment" : unitType;
  const type = unitType;

  const fields: Record<string, string> = {
    name: input.name.trim(),
    reference: (input.reference ?? "").trim(),
    developmentId: input.developmentId ?? "",
    status: input.status ?? "draft",
    propertyType,
    type,
    bedrooms: String(input.bedrooms ?? 0),
    bathrooms: String(input.bathrooms ?? 0),
    sizeSqft: String(input.sizeSqft ?? 0),
    floor: input.floor ?? "",
    completionDate: toApiDate(input.completionDate),
    city: input.city ?? "",
    address: input.address ?? "",
    region: input.region ?? "",
    location: input.location || input.address || "",
    postcode: input.postcode ?? "",
    locationInfo: input.locationInfo ?? "",
    purchasePrice: String(input.purchasePrice ?? 0),
    currentValue: String(input.currentValue ?? 0),
    rentalEstimate: String(input.rentalEstimate ?? 0),
    serviceCharge: String(input.serviceCharge ?? 0),
    groundRent: String(input.groundRent ?? 0),
    managementFee: String(input.managementFee ?? 0),
    projectedGrossYield: String(input.projectedGrossYield ?? 0),
    projectedNetYield: String(input.projectedNetYield ?? 0),
    projectedCapitalGrowth: String(input.projectedCapitalGrowth ?? 0),
    explorePaymentClosed: exploreClosed ? "true" : "false",
    paymentPlanSummary: input.paymentPlanSummary ?? "",
    standardPlanName: input.standardPaymentPlan?.name ?? "Standard staged plan",
    ownedPaymentPlanEnabled: ownedEnabled ? "true" : "false",
    visibleInExplore: input.visibleInExplore ? "true" : "false",
    assignedInvestorId: input.assignedInvestorId ?? "",
    reservationStatus: input.reservationStatus ?? "",
    loanBalance: String(input.loanBalance ?? 0),
    equity: String(input.equity ?? input.currentValue ?? input.purchasePrice ?? 0),
    monthlyMortgage: String(input.monthlyMortgage ?? 0),
    occupancy: String(input.occupancy ?? 0),
    tenantName: input.tenantName ?? "",
    tenancyEnd: toApiDate(input.tenancyEnd),
  };

  for (const [key, value] of Object.entries(fields)) {
    appendField(form, key, value);
  }

  for (const value of input.highlights ?? []) {
    appendField(form, "highlights[]", value);
  }
  for (const value of input.amenities ?? []) {
    appendField(form, "amenities[]", value);
  }

  const stages = exploreClosed ? [] : input.standardPaymentPlan?.stages ?? [];
  appendObjectArray(
    form,
    "stages",
    stages.map((s) => ({
      label: s.label,
      percent: s.percent,
      trigger: s.trigger,
    })),
  );

  if (ownedEnabled && input.paymentPlan) {
    appendField(form, "paymentPlan[name]", input.paymentPlan.name);
    appendField(form, "paymentPlan[basePrice]", String(input.paymentPlan.basisPrice));
    appendObjectArray(
      form,
      "installments",
      input.paymentPlan.installments.map((i) => ({
        label: i.label,
        percent: i.percent,
        amount: i.amount,
        dueDate: toApiDate(i.dueDate),
        status: i.status,
        paidAt: toApiDate(i.paidAt),
      })),
    );
  } else {
    // Satisfy array validators with empty arrays via a dummy that Laravel may ignore —
    // omit installments; owned disabled is enough.
    appendObjectArray(form, "installments", []);
  }

  if (input.existingImages?.length) {
    for (const url of input.existingImages) {
      if (url && !url.startsWith("blob:")) {
        form.append("existingImages[]", url);
      }
    }
  }

  const files =
    input.imageFiles?.length
      ? input.imageFiles
      : input.imageFile
        ? [input.imageFile]
        : [];
  for (const file of files) {
    form.append("images[]", file);
  }

  return form;
}

export async function fetchProperties(): Promise<{
  items: PropertyUnit[];
  message: string;
}> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.properties.list);
  return {
    items: asRecordArray(unwrapData(raw)).map(mapProperty),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function fetchProperty(
  propertyId: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(
    endpoints.properties.one(propertyId),
  );
  const data = unwrapData(raw);
  if (!data) return { property: null, message: envelopeMessage(raw, "Success.") };
  return {
    property: mapProperty(asRecord(data)),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function postProperty(
  input: PropertyWriteInput,
): Promise<{ property: PropertyUnit; message: string }> {
  const formData = buildPropertyFormData(input);
  const raw = await apiFormRequest<ApiEnvelope<unknown>>(endpoints.properties.create, {
    method: "POST",
    formData,
  });
  const message = envelopeMessage(raw, "Created.");
  const fromApi = parsePropertyPayload(unwrapData(raw));
  const propertyId = str(fromApi?.id || input.id);
  if (!propertyId) {
    throw new ApiError(
      message || "Create succeeded but no property id was returned.",
      0,
    );
  }

  return {
    property: mergeSavedProperty(propertyId, input, fromApi),
    message,
  };
}

export async function putProperty(
  propertyId: string,
  input: PropertyWriteInput,
): Promise<{ property: PropertyUnit; message: string }> {
  // Multipart via POST + method spoof — Laravel does not parse multipart on real PUT.
  const formData = buildPropertyFormData(input);
  formData.append("_method", "PUT");
  const raw = await apiFormRequest<ApiEnvelope<unknown>>(
    endpoints.properties.one(propertyId),
    {
      method: "POST",
      formData,
      headers: { "X-HTTP-Method-Override": "PUT" },
    },
  );
  const message = envelopeMessage(raw, "Updated.");
  const fromApi = parsePropertyPayload(unwrapData(raw));

  return {
    property: mergeSavedProperty(propertyId, input, fromApi),
    message,
  };
}

async function postPropertyAction(
  path: string,
  fallbackMessage: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(path, { method: "POST" });
  const data = unwrapData(raw);
  if (!data) {
    return { property: null, message: envelopeMessage(raw, fallbackMessage) };
  }
  const record = asRecord(data);
  // Some actions wrap the unit: { property: {...} }
  const unit =
    record.id != null || record.name != null || record.reference != null
      ? record
      : asRecord(record.property ?? record.data);
  if (!unit.id && !unit.name && !unit.reference) {
    return { property: null, message: envelopeMessage(raw, fallbackMessage) };
  }
  return {
    property: mapProperty(unit),
    message: envelopeMessage(raw, fallbackMessage),
  };
}

export async function postPublishProperty(
  propertyId: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  return postPropertyAction(endpoints.properties.publish(propertyId), "Published.");
}

export async function postUnpublishProperty(
  propertyId: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  return postPropertyAction(endpoints.properties.unpublish(propertyId), "Unpublished.");
}

export async function postDuplicateProperty(
  propertyId: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  return postPropertyAction(endpoints.properties.duplicate(propertyId), "Duplicated.");
}

export async function postArchiveProperty(
  propertyId: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  return postPropertyAction(endpoints.properties.archive(propertyId), "Archived.");
}

export async function postUnarchiveProperty(
  propertyId: string,
): Promise<{ property: PropertyUnit | null; message: string }> {
  return postPropertyAction(endpoints.properties.unarchive(propertyId), "Unarchived.");
}
