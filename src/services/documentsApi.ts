import { apiFormRequest, apiRequest, unwrapData } from "@/lib/apiClient";
import { endpoints } from "@/services/endpoints";
import {
  asRecord,
  asRecordArray,
  mapDocument,
  type ApiEnvelope,
} from "@/services/mappers";
import type { DocumentAsset } from "@/models";

function envelopeMessage(raw: ApiEnvelope<unknown>, fallback: string): string {
  return raw.message || fallback;
}

export async function fetchInvestorDocuments(
  investorId: string,
): Promise<{ items: DocumentAsset[]; message: string }> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(
    endpoints.investors.documents(investorId),
  );
  return {
    items: asRecordArray(unwrapData(raw)).map(mapDocument),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function fetchDocuments(filters?: {
  investorId?: string;
  folderId?: string | null;
}): Promise<{ items: DocumentAsset[]; message: string }> {
  if (filters?.investorId) {
    return fetchInvestorDocuments(filters.investorId);
  }
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.documents.list, {
    query: {
      folderId: filters?.folderId ?? undefined,
    },
  });
  return {
    items: asRecordArray(unwrapData(raw)).map(mapDocument),
    message: envelopeMessage(raw, "Success."),
  };
}

export async function postInvestorDocument(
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
  const formData = new FormData();
  formData.append("file", input.file);
  formData.append("name", (input.name?.trim() || input.file.name).trim());
  formData.append("visibility", input.visibility ?? "both");
  formData.append("category", (input.category ?? "others").trim() || "others");
  if (input.folderId) formData.append("folderId", input.folderId);
  if (input.propertyId) formData.append("propertyId", input.propertyId);

  const raw = await apiFormRequest<ApiEnvelope<unknown>>(
    endpoints.investors.documents(investorId),
    { method: "POST", formData },
  );
  return {
    document: mapDocument(asRecord(unwrapData(raw))),
    message: envelopeMessage(raw, "Uploaded."),
  };
}
