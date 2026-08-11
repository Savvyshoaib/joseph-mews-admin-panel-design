import {
  ApiError,
  apiFormRequest,
  apiRequest,
  resolveMediaUrl,
  unwrapData,
} from "@/lib/apiClient";
import { toApiDate } from "@/lib/format";
import { endpoints } from "@/services/endpoints";
import {
  asRecord,
  asRecordArray,
  type ApiEnvelope,
} from "@/services/mappers";
import type { Development, DevelopmentStatus } from "@/models";

function envelopeMessage(raw: ApiEnvelope<unknown>, fallback: string): string {
  return raw.message || fallback;
}

function str(value: unknown, fallback = ""): string {
  if (value == null) return fallback;
  return String(value);
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function bool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return fallback;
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

const STATUSES: DevelopmentStatus[] = [
  "draft",
  "coming_soon",
  "available",
  "sold_out",
  "completed",
  "archived",
];

function isStatus(value: string): value is DevelopmentStatus {
  return STATUSES.includes(value as DevelopmentStatus);
}

function isTenure(value: string): value is Development["tenure"] {
  return value === "Leasehold" || value === "Freehold";
}

export function mapDevelopment(raw: Record<string, unknown>): Development {
  const status = str(raw.status, "draft");
  const tenure = str(raw.tenure, "Leasehold");
  const imageRaw = str(raw.image ?? raw.imageUrl ?? raw.image_url);
  const image = resolveMediaUrl(imageRaw) || imageRaw;

  return {
    id: str(raw.id),
    reference: str(raw.reference ?? raw.ref),
    name: str(raw.name),
    developer: str(raw.developer),
    address: str(raw.address),
    city: str(raw.city),
    region: str(raw.region),
    postcode: str(raw.postcode ?? raw.postal_code),
    description: str(raw.description),
    status: isStatus(status) ? status : "draft",
    completionDate:
      toApiDate(str(raw.completionDate ?? raw.completion_date)) ||
      str(raw.completionDate ?? raw.completion_date).slice(0, 10),
    propertyTypes: stringList(raw.propertyTypes ?? raw.property_types),
    startingPrice: num(raw.startingPrice ?? raw.starting_price),
    expectedRentalYield: num(
      raw.expectedRentalYield ?? raw.expected_rental_yield,
    ),
    expectedCapitalGrowth: num(
      raw.expectedCapitalGrowth ?? raw.expected_capital_growth,
    ),
    image,
    amenities: stringList(raw.amenities),
    highlights: stringList(raw.highlights),
    locationInfo: str(raw.locationInfo ?? raw.location_info),
    availableUnits: num(raw.availableUnits ?? raw.available_units),
    totalUnits: num(raw.totalUnits ?? raw.total_units),
    featured: bool(raw.featured),
    visibleInExplore: bool(
      raw.visibleInExplore ?? raw.visible_in_explore,
    ),
    paymentPlanSummary: str(
      raw.paymentPlanSummary ?? raw.payment_plan_summary,
    ),
    tenure: isTenure(tenure) ? tenure : "Leasehold",
    leaseYears:
      raw.leaseYears == null && raw.lease_years == null
        ? undefined
        : num(raw.leaseYears ?? raw.lease_years),
    updatedAt: str(
      raw.updatedAt ?? raw.updated_at,
      new Date().toISOString(),
    ),
    updatedBy: str(raw.updatedBy ?? raw.updated_by),
  };
}

function parseDevelopmentPayload(data: unknown): Development | null {
  if (data == null) return null;
  const record = asRecord(data);
  const unit =
    record.id != null || record.name != null
      ? record
      : asRecord(record.development ?? record.data);
  if (!unit.id && !unit.name) return null;
  return mapDevelopment(unit);
}

export type DevelopmentWriteInput = Partial<Development> & {
  name: string;
  imageFiles?: File[];
  /** Keep previously uploaded URLs when sending multipart. */
  existingImages?: string[];
};

function developmentWriteBody(input: DevelopmentWriteInput) {
  const existing =
    input.existingImages?.filter((u) => u && !u.startsWith("blob:")) ??
    (input.image && !input.image.startsWith("blob:") ? [input.image] : []);
  const body: Record<string, unknown> = {
    name: input.name.trim(),
    reference: (input.reference ?? "").trim(),
    developer: input.developer ?? "",
    address: input.address ?? "",
    city: input.city ?? "",
    region: input.region ?? "",
    postcode: input.postcode ?? "",
    description: input.description ?? "",
    status: input.status ?? "draft",
    completionDate: toApiDate(input.completionDate) || input.completionDate || "",
    propertyTypes: input.propertyTypes ?? [],
    startingPrice: input.startingPrice ?? 0,
    expectedRentalYield: input.expectedRentalYield ?? 0,
    expectedCapitalGrowth: input.expectedCapitalGrowth ?? 0,
    image: existing[0] ?? input.image ?? "",
    amenities: input.amenities ?? [],
    highlights: input.highlights ?? [],
    locationInfo: input.locationInfo ?? "",
    availableUnits: input.availableUnits ?? 0,
    totalUnits: input.totalUnits ?? 0,
    featured: Boolean(input.featured),
    visibleInExplore: Boolean(input.visibleInExplore),
    paymentPlanSummary: input.paymentPlanSummary ?? "",
    tenure: input.tenure ?? "Leasehold",
  };
  if (input.leaseYears != null) body.leaseYears = input.leaseYears;
  return body;
}

function appendField(form: FormData, key: string, value: string | Blob) {
  form.append(key, value);
}

function appendStringArray(form: FormData, key: string, values: string[]) {
  for (const value of values) {
    appendField(form, `${key}[]`, value);
  }
}

/** Multipart body for development writes (supports image file uploads). */
export function buildDevelopmentFormData(input: DevelopmentWriteInput): FormData {
  const form = new FormData();
  const body = developmentWriteBody(input);

  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      appendStringArray(form, key, value.map((v) => String(v)));
      continue;
    }
    if (typeof value === "boolean") {
      appendField(form, key, value ? "true" : "false");
      continue;
    }
    appendField(form, key, String(value));
  }

  const existing =
    input.existingImages?.filter((u) => u && !u.startsWith("blob:")) ?? [];
  for (const url of existing) {
    form.append("existingImages[]", url);
  }

  for (const file of input.imageFiles ?? []) {
    form.append("images[]", file);
  }

  return form;
}

/**
 * Prefer API entity when complete; fill gaps from the submitted form when
 * the write response is thin.
 */
export function mergeSavedDevelopment(
  developmentId: string,
  input: DevelopmentWriteInput,
  fromApi: Development | null,
): Development {
  const submitted: Development = {
    id: developmentId,
    reference: (input.reference ?? "").trim(),
    name: input.name.trim(),
    developer: input.developer ?? "",
    address: input.address ?? "",
    city: input.city ?? "",
    region: input.region ?? "",
    postcode: input.postcode ?? "",
    description: input.description ?? "",
    status: input.status ?? "draft",
    completionDate: input.completionDate ?? "",
    propertyTypes: input.propertyTypes ?? [],
    startingPrice: input.startingPrice ?? 0,
    expectedRentalYield: input.expectedRentalYield ?? 0,
    expectedCapitalGrowth: input.expectedCapitalGrowth ?? 0,
    image: input.image ?? "",
    amenities: input.amenities ?? [],
    highlights: input.highlights ?? [],
    locationInfo: input.locationInfo ?? "",
    availableUnits: input.availableUnits ?? 0,
    totalUnits: input.totalUnits ?? 0,
    featured: Boolean(input.featured),
    visibleInExplore: Boolean(input.visibleInExplore),
    paymentPlanSummary: input.paymentPlanSummary ?? "",
    tenure: input.tenure ?? "Leasehold",
    leaseYears: input.leaseYears,
    updatedAt: new Date().toISOString(),
    updatedBy: input.updatedBy ?? "",
  };

  if (!fromApi) return submitted;

  return {
    ...submitted,
    ...fromApi,
    id: str(fromApi.id || developmentId),
    name: fromApi.name || submitted.name,
    reference: fromApi.reference || submitted.reference,
    image: fromApi.image || submitted.image,
    amenities: fromApi.amenities?.length ? fromApi.amenities : submitted.amenities,
    highlights: fromApi.highlights?.length
      ? fromApi.highlights
      : submitted.highlights,
    propertyTypes: fromApi.propertyTypes?.length
      ? fromApi.propertyTypes
      : submitted.propertyTypes,
  };
}

export async function fetchDevelopments(): Promise<{
  items: Development[];
  message: string;
}> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.developments.list);
  const data = unwrapData(raw);
  const rows = Array.isArray(data)
    ? asRecordArray(data)
    : asRecordArray(
        asRecord(data).items ?? asRecord(data).developments,
      );
  return {
    items: rows.map(mapDevelopment).filter((d) => d.id),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function fetchDevelopment(
  developmentId: string,
): Promise<{ development: Development | null; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(
    endpoints.developments.one(developmentId),
  );
  const development = parseDevelopmentPayload(unwrapData(raw));
  return {
    development: development
      ? { ...development, id: development.id || developmentId }
      : null,
    message: envelopeMessage(raw, "Success."),
  };
}

export async function postDevelopment(
  input: DevelopmentWriteInput,
): Promise<{ development: Development; message: string }> {
  const hasFiles = Boolean(input.imageFiles?.length);
  const raw = hasFiles
    ? await apiFormRequest<ApiEnvelope<unknown>>(endpoints.developments.create, {
        method: "POST",
        formData: buildDevelopmentFormData(input),
      })
    : await apiRequest<ApiEnvelope<unknown>>(endpoints.developments.create, {
        method: "POST",
        body: developmentWriteBody(input),
      });
  const message = envelopeMessage(raw, "Created.");
  const fromApi = parseDevelopmentPayload(unwrapData(raw));
  const developmentId = str(fromApi?.id || input.id);
  if (!developmentId) {
    throw new ApiError(
      message || "Create succeeded but no development id was returned.",
      0,
    );
  }
  return {
    development: mergeSavedDevelopment(developmentId, input, fromApi),
    message,
  };
}

export async function putDevelopment(
  developmentId: string,
  input: DevelopmentWriteInput,
): Promise<{ development: Development; message: string }> {
  const hasFiles = Boolean(input.imageFiles?.length);
  const raw = hasFiles
    ? await (() => {
        const formData = buildDevelopmentFormData(input);
        formData.append("_method", "PUT");
        return apiFormRequest<ApiEnvelope<unknown>>(
          endpoints.developments.one(developmentId),
          {
            method: "POST",
            formData,
            headers: { "X-HTTP-Method-Override": "PUT" },
          },
        );
      })()
    : await apiRequest<ApiEnvelope<unknown>>(
        endpoints.developments.one(developmentId),
        {
          method: "PUT",
          body: developmentWriteBody(input),
        },
      );
  const message = envelopeMessage(raw, "Updated.");
  const fromApi = parseDevelopmentPayload(unwrapData(raw));
  return {
    development: mergeSavedDevelopment(developmentId, input, fromApi),
    message,
  };
}
