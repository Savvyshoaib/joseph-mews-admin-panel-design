/**
 * Domain API surface — mock-only mode.
 * All screens read/write local mock stores (no live JM Backend calls).
 */
import { emptyList } from "@/lib/apiClient";
import type { ContentWriteInput } from "@/services/contentApi";
import type { DevelopmentWriteInput } from "@/services/developmentsApi";
import type { EnquiryPatchInput } from "@/services/enquiriesApi";
import {
  mockArchiveProperty,
  mockDuplicateProperty,
  mockGetDevelopment,
  mockGetProperty,
  mockListDevelopments,
  mockListProperties,
  mockPublishProperty,
  mockSaveDevelopment,
  mockSaveProperty,
  mockUnarchiveProperty,
  mockUnpublishProperty,
} from "@/services/mockInventory";
import {
  mockAddNote,
  mockAssignProperty,
  mockCreateInvitation,
  mockCreateInvestor,
  mockGetInvestor,
  mockListActivity,
  mockListDocuments,
  mockListInvitations,
  mockListInvestors,
  mockListNotes,
  mockListOwnership,
  mockListSignals,
  mockUnassignProperty,
  mockUpdateInvitation,
  mockUpdateInvestor,
  mockUpdateSignal,
  mockUploadInvestorDocument,
} from "@/services/mockInvestors";
import {
  mockGetDashboardStats,
  mockGetSettings,
  mockInviteUser,
  mockListAgents,
  mockListAssumptionVersions,
  mockListAssumptions,
  mockListAudit,
  mockListContent,
  mockListEnquiries,
  mockListFolders,
  mockListPayments,
  mockListRules,
  mockListUsers,
  mockSaveContent,
  mockSaveDocument,
  mockSavePayment,
  mockUpdateAssumption,
  mockUpdateEnquiry,
  mockUpdateRule,
  mockUpdateSettings,
  mockUpdateUser,
} from "@/services/mockOps";
import type { PropertyWriteInput } from "@/services/propertiesApi";
import type {
  Assumption,
  AssumptionVersion,
  ActivityEvent,
  AuditRecord,
  ContentBlock,
  DashboardStats,
  Development,
  DocumentAsset,
  Enquiry,
  Folder,
  IntentSignal,
  InternalUser,
  Invitation,
  Investor,
  Note,
  PaymentSchedule,
  PlatformSettings,
  PortfolioAssignPlanType,
  PortfolioOwnership,
  PropertyUnit,
  Role,
  SignalRule,
} from "@/models";

export async function listUsers(): Promise<InternalUser[]> {
  return mockListUsers();
}

export async function listAgents(): Promise<InternalUser[]> {
  return mockListAgents();
}

export async function updateUser(
  userId: string,
  patch: Partial<InternalUser>,
): Promise<InternalUser> {
  return mockUpdateUser(userId, patch);
}

export async function inviteUser(input: {
  name: string;
  email: string;
  role: Role;
}): Promise<InternalUser> {
  return mockInviteUser(input);
}

export async function listInvestors(_opts?: {
  role?: Role;
  userId?: string;
}): Promise<Investor[]> {
  return mockListInvestors();
}

export async function getInvestor(investorId: string): Promise<Investor | undefined> {
  return mockGetInvestor(investorId);
}

export async function updateInvestor(
  investorId: string,
  patch: Partial<Investor>,
): Promise<Investor> {
  return mockUpdateInvestor(investorId, patch);
}

export async function createInvestor(input: {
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
  return mockCreateInvestor(input);
}

export async function listInvitations(): Promise<Invitation[]> {
  return mockListInvitations();
}

export async function createInvitation(input: {
  name: string;
  email: string;
  assignedAgentId: string | null;
  propertyIds?: string[];
  folderIds?: string[];
}): Promise<{ invitation: Invitation; investor: Investor }> {
  return mockCreateInvitation(input);
}

export async function updateInvitation(
  invitationId: string,
  patch: Partial<Invitation>,
): Promise<Invitation> {
  return mockUpdateInvitation(invitationId, patch);
}

export async function listDevelopments(): Promise<Development[]> {
  return mockListDevelopments();
}

export async function getDevelopment(
  developmentId: string,
): Promise<Development | undefined> {
  return mockGetDevelopment(developmentId);
}

export async function saveDevelopment(
  input: DevelopmentWriteInput,
): Promise<Development> {
  return mockSaveDevelopment(input);
}

export async function listProperties(): Promise<PropertyUnit[]> {
  return mockListProperties();
}

export async function getProperty(propertyId: string): Promise<PropertyUnit | undefined> {
  return mockGetProperty(propertyId);
}

export async function saveProperty(
  input: PropertyWriteInput,
): Promise<PropertyUnit> {
  return mockSaveProperty(input);
}

export async function publishProperty(propertyId: string): Promise<PropertyUnit> {
  return mockPublishProperty(propertyId);
}

export async function unpublishProperty(propertyId: string): Promise<PropertyUnit> {
  return mockUnpublishProperty(propertyId);
}

export async function duplicateProperty(propertyId: string): Promise<PropertyUnit> {
  return mockDuplicateProperty(propertyId);
}

export async function archiveProperty(propertyId: string): Promise<PropertyUnit> {
  return mockArchiveProperty(propertyId);
}

export async function unarchiveProperty(propertyId: string): Promise<PropertyUnit> {
  return mockUnarchiveProperty(propertyId);
}

export async function listOwnership(investorId?: string): Promise<PortfolioOwnership[]> {
  return mockListOwnership(investorId);
}

export async function assignPropertyToInvestor(
  investorId: string,
  propertyId: string,
  planType?: PortfolioAssignPlanType,
): Promise<PortfolioOwnership> {
  return mockAssignProperty(investorId, propertyId, planType);
}

export async function removePropertyFromInvestor(
  investorId: string,
  propertyId: string,
): Promise<void> {
  await mockUnassignProperty(investorId, propertyId);
}

export async function listEnquiries(_opts?: {
  role?: Role;
  userId?: string;
}): Promise<Enquiry[]> {
  return mockListEnquiries();
}

export async function updateEnquiry(
  enquiryId: string,
  patch: EnquiryPatchInput,
): Promise<Enquiry> {
  return mockUpdateEnquiry(enquiryId, patch);
}

export async function listNotes(investorId?: string): Promise<Note[]> {
  if (!investorId) return emptyList();
  return mockListNotes(investorId);
}

export async function addNote(input: {
  investorId: string;
  body: string;
  kind: Note["kind"];
}): Promise<{ note: Note; message: string }> {
  return mockAddNote(input.investorId, {
    body: input.body,
    kind: input.kind,
  });
}

export async function listFolders(investorId?: string | null): Promise<Folder[]> {
  return mockListFolders(investorId);
}

export async function listDocuments(filters?: {
  investorId?: string;
  folderId?: string | null;
}): Promise<DocumentAsset[]> {
  return mockListDocuments(filters);
}

export async function listInvestorDocuments(investorId: string): Promise<DocumentAsset[]> {
  return mockListDocuments({ investorId });
}

export async function uploadInvestorDocument(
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
  return mockUploadInvestorDocument(investorId, input);
}

export async function saveDocument(
  input: Partial<DocumentAsset> & { name: string },
): Promise<DocumentAsset> {
  return mockSaveDocument(input);
}

export async function listPayments(_opts?: {
  role?: Role;
  userId?: string;
}): Promise<PaymentSchedule[]> {
  return mockListPayments();
}

export async function savePayment(
  input: PaymentSchedule,
): Promise<PaymentSchedule> {
  return mockSavePayment(input);
}

export async function listAssumptions(): Promise<Assumption[]> {
  return mockListAssumptions();
}

export async function listAssumptionVersions(
  assumptionId?: string,
): Promise<AssumptionVersion[]> {
  if (!assumptionId) return emptyList();
  return mockListAssumptionVersions(assumptionId);
}

export async function updateAssumption(
  assumptionId: string,
  value: number,
  note: string,
  extras?: { sourceNote?: string; effectiveDate?: string },
): Promise<Assumption> {
  return mockUpdateAssumption(assumptionId, value, note, extras);
}

export async function listRules(): Promise<SignalRule[]> {
  return mockListRules();
}

export async function updateRule(
  ruleId: string,
  patch: Partial<SignalRule>,
): Promise<SignalRule> {
  return mockUpdateRule(ruleId, patch);
}

export async function listSignals(_opts?: {
  role?: Role;
  userId?: string;
}): Promise<IntentSignal[]> {
  return mockListSignals();
}

export async function updateSignal(
  signalId: string,
  patch: Partial<IntentSignal>,
): Promise<IntentSignal> {
  return mockUpdateSignal(signalId, patch);
}

export async function listActivity(investorId?: string): Promise<ActivityEvent[]> {
  return mockListActivity(investorId);
}

export async function listAudit(): Promise<AuditRecord[]> {
  return mockListAudit();
}

export async function getSettings(): Promise<PlatformSettings> {
  return mockGetSettings();
}

export async function updateSettings(
  patch: Partial<PlatformSettings>,
): Promise<PlatformSettings> {
  return mockUpdateSettings(patch);
}

export async function listContent(): Promise<ContentBlock[]> {
  return mockListContent();
}

export async function saveContent(
  input: ContentWriteInput,
): Promise<ContentBlock> {
  return mockSaveContent(input);
}

export async function getDashboardStats(_opts?: {
  role?: Role;
  userId?: string;
}): Promise<DashboardStats> {
  return mockGetDashboardStats();
}
