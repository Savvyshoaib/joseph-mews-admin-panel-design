import { apiRequest, unwrapData } from "@/lib/apiClient";
import { endpoints } from "@/services/endpoints";
import {
  asRecord,
  asRecordArray,
  type ApiEnvelope,
} from "@/services/mappers";
import type { ContentBlock, ContentStatus } from "@/models";

function envelopeMessage(raw: ApiEnvelope<unknown>, fallback: string): string {
  return raw.message || fallback;
}

function str(value: unknown, fallback = ""): string {
  if (value == null) return fallback;
  return String(value);
}

function isContentStatus(value: string): value is ContentStatus {
  return value === "draft" || value === "published";
}

export function mapContent(raw: Record<string, unknown>): ContentBlock {
  const status = str(raw.status, "draft");
  return {
    id: str(raw.id),
    key: str(raw.key),
    title: str(raw.title),
    area: str(raw.area, "general"),
    body: str(raw.body ?? raw.content),
    status: isContentStatus(status) ? status : "draft",
    updatedAt: str(raw.updatedAt ?? raw.updated_at, new Date().toISOString()),
    updatedBy: str(raw.updatedBy ?? raw.updated_by),
  };
}

function parseContentPayload(data: unknown): ContentBlock | null {
  if (data == null) return null;
  const record = asRecord(data);
  const unit =
    record.id != null || record.key != null || record.title != null
      ? record
      : asRecord(record.content ?? record.data);
  if (!unit.id && !unit.key && !unit.title) return null;
  const mapped = mapContent(unit);
  return mapped.id || mapped.key ? mapped : null;
}

export type ContentWriteInput = {
  id?: string;
  key: string;
  title: string;
  area?: string;
  body?: string;
  status?: ContentStatus;
};

export async function fetchContent(): Promise<{
  items: ContentBlock[];
  message: string;
}> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.content.list);
  const data = unwrapData(raw);
  const rows = Array.isArray(data)
    ? asRecordArray(data)
    : asRecordArray(asRecord(data).items ?? asRecord(data).content);
  return {
    items: rows.map(mapContent).filter((c) => c.id || c.key),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function postContent(
  input: ContentWriteInput,
): Promise<{ content: ContentBlock; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.content.create, {
    method: "POST",
    body: {
      key: input.key.trim(),
      title: input.title.trim(),
      area: input.area?.trim() || "general",
      body: input.body ?? "",
      status: input.status ?? "draft",
    },
  });
  const message = envelopeMessage(raw, "Created.");
  const fromApi = parseContentPayload(unwrapData(raw));
  const content: ContentBlock = fromApi ?? {
    id: "",
    key: input.key.trim(),
    title: input.title.trim(),
    area: input.area?.trim() || "general",
    body: input.body ?? "",
    status: input.status ?? "draft",
    updatedAt: new Date().toISOString(),
    updatedBy: "",
  };
  if (!content.id && !fromApi) {
    // Still return submitted shape; caller may refresh list.
    return { content, message };
  }
  return { content: { ...content, id: str(content.id) }, message };
}

export async function putContent(
  contentId: string,
  input: ContentWriteInput,
): Promise<{ content: ContentBlock; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(
    endpoints.content.one(contentId),
    {
      method: "PUT",
      body: {
        key: input.key.trim(),
        title: input.title.trim(),
        area: input.area?.trim() || "general",
        body: input.body ?? "",
        status: input.status ?? "draft",
      },
    },
  );
  const message = envelopeMessage(raw, "Updated.");
  const fromApi = parseContentPayload(unwrapData(raw));
  const content: ContentBlock = {
    id: str(fromApi?.id || contentId),
    key: fromApi?.key || input.key.trim(),
    title: fromApi?.title || input.title.trim(),
    area: fromApi?.area || input.area?.trim() || "general",
    body: fromApi?.body ?? input.body ?? "",
    status: fromApi?.status ?? input.status ?? "draft",
    updatedAt: fromApi?.updatedAt || new Date().toISOString(),
    updatedBy: fromApi?.updatedBy || "",
  };
  return { content, message };
}
