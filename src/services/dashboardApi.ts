import { apiRequest, unwrapData } from "@/lib/apiClient";
import { endpoints } from "@/services/endpoints";
import { mapActivity } from "@/services/activityApi";
import { mapEnquiry } from "@/services/enquiriesApi";
import { mapProperty } from "@/services/propertiesApi";
import {
  asRecord,
  asRecordArray,
  mapDocument,
  mapInvitation,
  type ApiEnvelope,
} from "@/services/mappers";
import type {
  DashboardMilestone,
  DashboardStats,
  IntentLevel,
  IntentSignal,
  PaymentMilestoneStatus,
  SignalStatus,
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

function isIntentLevel(value: string): value is IntentLevel {
  return ["low", "medium", "high", "urgent"].includes(value);
}

function isSignalStatus(value: string): value is SignalStatus {
  return [
    "new",
    "viewed",
    "contact_planned",
    "contacted",
    "qualified",
    "dismissed",
    "converted",
  ].includes(value);
}

function isMilestoneStatus(value: string): value is PaymentMilestoneStatus {
  return (
    value === "upcoming" ||
    value === "due" ||
    value === "paid" ||
    value === "overdue"
  );
}

function mapSignal(raw: Record<string, unknown>): IntentSignal {
  const intent = str(raw.intentLevel ?? raw.intent_level, "medium");
  const status = str(raw.status, "new");
  return {
    id: str(raw.id),
    investorId: str(raw.investorId ?? raw.investor_id),
    assignedAgentId:
      raw.assignedAgentId == null || raw.assignedAgentId === ""
        ? null
        : str(raw.assignedAgentId),
    signalType: str(raw.signalType ?? raw.type, "signal"),
    triggeringActivity: str(
      raw.triggeringActivity ?? raw.trigger ?? raw.summary ?? raw.detail,
    ),
    propertyId:
      raw.propertyId == null || raw.propertyId === ""
        ? null
        : str(raw.propertyId),
    developmentId:
      raw.developmentId == null || raw.developmentId === ""
        ? null
        : str(raw.developmentId),
    intentLevel: isIntentLevel(intent) ? intent : "medium",
    generatedAt: str(
      raw.generatedAt ?? raw.createdAt,
      new Date().toISOString(),
    ),
    summary: raw.summary == null || raw.summary === "" ? null : str(raw.summary),
    suggestedNextAction: str(raw.suggestedNextAction ?? raw.suggestedAction),
    status: isSignalStatus(status) ? status : "new",
    agentNotes: str(raw.agentNotes),
    ruleId: raw.ruleId == null || raw.ruleId === "" ? null : str(raw.ruleId),
  };
}

function mapMilestone(raw: Record<string, unknown>): DashboardMilestone {
  const status = str(raw.status, "upcoming");
  return {
    id: str(raw.id),
    label: str(raw.label),
    dueDate: str(raw.dueDate).slice(0, 10),
    status: isMilestoneStatus(status) ? status : "upcoming",
    scheduleId: str(raw.scheduleId ?? raw.paymentId ?? raw.payment_schedule_id),
  };
}

export function mapDashboardStats(raw: Record<string, unknown>): DashboardStats {
  return {
    totalInvestors: num(raw.totalInvestors),
    invitedUsers: num(raw.invitedUsers),
    signedUpUsers: num(raw.signedUpUsers),
    pendingInvitations: num(raw.pendingInvitations),
    activeProperties: num(raw.activeProperties),
    activeDevelopments: num(raw.activeDevelopments),
    openEnquiries: num(raw.openEnquiries),
    highIntentInvestors: num(raw.highIntentInvestors),
    upcomingPayments: num(raw.upcomingPayments),
    recentDocuments: asRecordArray(raw.recentDocuments).map(mapDocument),
    highPrioritySignals: asRecordArray(raw.highPrioritySignals)
      .map(mapSignal)
      .filter((s) => s.id),
    recentActivity: asRecordArray(raw.recentActivity)
      .map(mapActivity)
      .filter((a) => a.id),
    newEnquiries: asRecordArray(raw.newEnquiries)
      .map(mapEnquiry)
      .filter((e) => e.id),
    recentInvites: asRecordArray(raw.recentInvites)
      .map(mapInvitation)
      .filter((i) => i.id),
    upcomingMilestones: asRecordArray(raw.upcomingMilestones)
      .map(mapMilestone)
      .filter((m) => m.id),
    attentionProperties: asRecordArray(raw.attentionProperties)
      .map(mapProperty)
      .filter((p) => p.id),
  };
}

export async function fetchDashboardStats(): Promise<{
  stats: DashboardStats;
  message: string;
}> {
  const raw = await apiRequest<ApiEnvelope<unknown>>(endpoints.dashboard.stats);
  const data = asRecord(unwrapData(raw));
  return {
    stats: mapDashboardStats(data),
    message: envelopeMessage(raw, "Success."),
  };
}
