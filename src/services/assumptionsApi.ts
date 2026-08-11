import { apiRequest, unwrapData } from "@/lib/apiClient";
import { endpoints } from "@/services/endpoints";
import {
  asRecord,
  asRecordArray,
  type ApiEnvelope,
} from "@/services/mappers";
import type {
  Assumption,
  AssumptionScope,
  AssumptionVersion,
} from "@/models";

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

function isScope(value: string): value is AssumptionScope {
  return (
    value === "global" ||
    value === "development" ||
    value === "property" ||
    value === "nationality" ||
    value === "residency"
  );
}

function isUnit(value: string): value is Assumption["unit"] {
  return (
    value === "%" ||
    value === "GBP" ||
    value === "years" ||
    value === "months" ||
    value === "ratio"
  );
}

export function mapAssumption(raw: Record<string, unknown>): Assumption {
  const scope = str(raw.scope, "global");
  const unit = str(raw.unit, "%");
  return {
    id: str(raw.id),
    key: str(raw.key),
    label: str(raw.label ?? raw.name ?? raw.key),
    value: num(raw.value),
    unit: isUnit(unit) ? unit : "%",
    description: str(raw.description),
    scope: isScope(scope) ? scope : "global",
    scopeRefId:
      raw.scopeRefId == null || raw.scopeRefId === ""
        ? null
        : str(raw.scopeRefId),
    effectiveDate: str(raw.effectiveDate).slice(0, 10),
    updatedAt: str(raw.updatedAt ?? raw.updated_at, new Date().toISOString()),
    updatedBy: str(raw.updatedBy ?? raw.updated_by),
    sourceNote: str(raw.sourceNote ?? raw.source_note),
    isDraftPlaceholder: Boolean(
      raw.isDraftPlaceholder ?? raw.is_draft_placeholder,
    ),
  };
}

export function mapAssumptionVersion(
  raw: Record<string, unknown>,
  assumptionIdFallback = "",
): AssumptionVersion {
  return {
    id: str(raw.id),
    assumptionId: str(
      raw.assumptionId ?? raw.assumption_id,
      assumptionIdFallback,
    ),
    previousValue: num(raw.previousValue ?? raw.previous_value),
    newValue: num(raw.newValue ?? raw.new_value ?? raw.value),
    changedAt: str(
      raw.changedAt ?? raw.changed_at ?? raw.createdAt,
      new Date().toISOString(),
    ),
    changedBy: str(
      raw.changedBy ?? raw.changed_by ?? raw.updatedBy ?? raw.userName,
    ),
    note: str(raw.note ?? raw.changeNote),
  };
}

function parseAssumptionPayload(data: unknown): Assumption | null {
  if (data == null) return null;
  const record = asRecord(data);
  const unit =
    record.id != null || record.key != null || record.label != null
      ? record
      : asRecord(record.assumption ?? record.data);
  if (!unit.id && !unit.key) return null;
  return mapAssumption(unit);
}

export async function fetchAssumptions(): Promise<{
  items: Assumption[];
  message: string;
}> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.assumptions.list);
  const data = unwrapData(raw);
  const rows = Array.isArray(data)
    ? asRecordArray(data)
    : asRecordArray(asRecord(data).items ?? asRecord(data).assumptions);
  return {
    items: rows.map(mapAssumption).filter((a) => a.id),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function fetchAssumptionVersions(
  assumptionId: string,
): Promise<{ items: AssumptionVersion[]; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(
    endpoints.assumptions.versions(assumptionId),
  );
  const data = unwrapData(raw);
  const rows = Array.isArray(data)
    ? asRecordArray(data)
    : asRecordArray(asRecord(data).items ?? asRecord(data).versions);
  return {
    items: rows
      .map((r) => mapAssumptionVersion(r, assumptionId))
      .filter((v) => v.id || v.changedAt),
    message: envelopeMessage(raw, "Success."),
  };
}

export type AssumptionPatchInput = {
  value: number;
  note?: string;
  sourceNote?: string;
  effectiveDate?: string;
};

export async function patchAssumption(
  assumptionId: string,
  patch: AssumptionPatchInput,
): Promise<{ assumption: Assumption; message: string }> {
  const body: Record<string, unknown> = {
    value: patch.value,
  };
  if (patch.note !== undefined) body.note = patch.note;
  if (patch.sourceNote !== undefined) body.sourceNote = patch.sourceNote;
  if (patch.effectiveDate !== undefined) body.effectiveDate = patch.effectiveDate;

  const raw = await apiRequest<ApiEnvelope<unknown>>(
    endpoints.assumptions.one(assumptionId),
    { method: "PATCH", body },
  );
  const message = envelopeMessage(raw, "Updated.");
  const fromApi = parseAssumptionPayload(unwrapData(raw));
  const assumption: Assumption = fromApi
    ? { ...fromApi, id: str(fromApi.id || assumptionId), value: fromApi.value ?? patch.value }
    : {
        id: assumptionId,
        key: "",
        label: "",
        value: patch.value,
        unit: "%",
        description: "",
        scope: "global",
        scopeRefId: null,
        effectiveDate: patch.effectiveDate ?? "",
        updatedAt: new Date().toISOString(),
        updatedBy: "",
        sourceNote: patch.sourceNote ?? "",
      };

  return { assumption, message };
}
