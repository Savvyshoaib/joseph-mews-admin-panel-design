import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { FormSection } from "@/components/admin/FormSection";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { createClientId } from "@/lib/ids";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { ChevronDown } from "lucide-react";
import type {
  ActivityEvent,
  DocumentAsset,
  IntentSignal,
  Investor,
  Note,
  PortfolioAssignPlanType,
  PortfolioOwnership,
  PropertyUnit,
} from "@/models";
import {
  addNote,
  assignPropertyToInvestor,
  getInvestor,
  listActivity,
  listDocuments,
  listNotes,
  listOwnership,
  listProperties,
  listSignals,
  removePropertyFromInvestor,
  updateInvestor,
  uploadInvestorDocument,
} from "@/services/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import { ensureAgents } from "@/store/slices/agentsSlice";
import { invalidateInvestors, upsertInvestor } from "@/store/slices/investorsSlice";
import {
  ensureProperties,
  invalidateProperties,
  upsertProperty,
} from "@/store/slices/propertiesSlice";

type PlanApplyMode = "same" | "custom";
type AssignFlowStep = 1 | 2 | 3;

type MortgageDraft = {
  name: string;
  deposit: number;
  loanAmount: number;
  ratePct: number;
  monthlyPayment: number;
  termYears: number;
  ltvPct: number;
  type: "repayment" | "interest_only";
};

type ScheduleStageDraft = {
  id: string;
  label: string;
  amount: number;
  dueDate: string;
};

type ScheduleDraft = {
  name: string;
  summary: string;
  stages: ScheduleStageDraft[];
};

function planTypeLabel(plan: PortfolioAssignPlanType | null | undefined): string {
  if (plan === "mortgage") return "Mortgage";
  if (plan === "payment_schedule") return "Payment schedule";
  if (plan === "cash") return "Cash (no plan)";
  return "—";
}

function planColumnLabel(row: PortfolioOwnership): string {
  const base = planTypeLabel(row.assignedPlanType);
  if (base === "—" || row.assignedPlanType === "cash") return base;
  return row.assignedPlanVariant === "custom" ? `${base} (custom)` : base;
}

function getAssignPlanOptions(property: PropertyUnit): Array<{
  value: PortfolioAssignPlanType;
  label: string;
  description: string;
}> {
  const options: Array<{
    value: PortfolioAssignPlanType;
    label: string;
    description: string;
  }> = [];

  const scheduleClosed =
    property.standardPaymentPlan == null && property.paymentPlanSummary === "Closed";
  const hasSchedule =
    !scheduleClosed &&
    (property.standardPaymentPlan != null ||
      Boolean(property.paymentPlanSummary?.trim()));

  if (hasSchedule) {
    options.push({
      value: "payment_schedule",
      label: property.standardPaymentPlan?.name || "Developer payment schedule",
      description:
        property.paymentPlanSummary?.trim() ||
        "Staged cash payments through completion",
    });
  }

  // Always offer mortgage — properties keep a default mortgage plan on save.
  const mortgageBits = [
    property.loanBalance > 0 ? `Loan ${formatCurrency(property.loanBalance)}` : null,
    property.monthlyMortgage > 0
      ? `${formatCurrency(property.monthlyMortgage)}/mo`
      : null,
  ].filter(Boolean);
  options.push({
    value: "mortgage",
    label: "Mortgage",
    description:
      mortgageBits.length > 0
        ? mortgageBits.join(" · ")
        : "Use the property’s default mortgage plan",
  });

  options.push({
    value: "cash",
    label: "Continue without any plan",
    description: "No mortgage or staged schedule — treat as direct cash payments.",
  });

  return options;
}

function mortgageDraftFromProperty(property: PropertyUnit): MortgageDraft {
  const price = property.purchasePrice ?? 0;
  const loan = property.loanBalance ?? 0;
  return {
    name: "Mortgage plan",
    deposit: Math.max(0, price - loan),
    loanAmount: loan,
    ratePct: 0,
    monthlyPayment: property.monthlyMortgage ?? 0,
    termYears: 25,
    ltvPct: price > 0 ? Math.round((loan / price) * 1000) / 10 : 0,
    type: "repayment",
  };
}

function scheduleDraftFromProperty(property: PropertyUnit): ScheduleDraft {
  const price = property.purchasePrice ?? 0;
  const stages =
    property.standardPaymentPlan?.stages.map((s) => ({
      id: createClientId(),
      label: s.label,
      amount:
        price > 0 ? Math.round((price * (Number(s.percent) || 0)) / 100) : 0,
      dueDate: s.trigger,
    })) ?? [];
  return {
    name: property.standardPaymentPlan?.name || "Developer payment schedule",
    summary: property.paymentPlanSummary ?? "",
    stages: stages.length
      ? stages
      : [{ id: createClientId(), label: "", amount: 0, dueDate: "" }],
  };
}

function AssignField({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

type AssignUnitRow = {
  id: string;
  label: string;
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  floor: string;
  sizeSqft: number;
  purchasePrice: number;
  available: number;
  assignCount: number;
};

type NewUnitFormDraft = {
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  floor: string;
  sizeSqft: number;
  purchasePrice: number;
  available: number;
};

function emptyNewUnitForm(): NewUnitFormDraft {
  return {
    propertyType: "1-bed",
    bedrooms: 1,
    bathrooms: 1,
    floor: "",
    sizeSqft: 0,
    purchasePrice: 0,
    available: 1,
  };
}

function unitRowFromProperty(property: PropertyUnit): AssignUnitRow {
  const type = property.propertyType || "Unit";
  const floor = property.floor?.trim();
  return {
    id: `prop-unit-${property.id}`,
    label: floor ? `${type} · Floor ${floor}` : type,
    propertyType: property.propertyType || "1-bed",
    bedrooms: property.bedrooms ?? 1,
    bathrooms: property.bathrooms ?? 1,
    floor: property.floor ?? "",
    sizeSqft: property.sizeSqft ?? 0,
    purchasePrice: property.purchasePrice ?? 0,
    available: 1,
    assignCount: 1,
  };
}

function AssignUnitRowCard({
  unit,
  assigning,
  canRemove,
  onChange,
  onRemove,
}: {
  unit: AssignUnitRow;
  assigning: boolean;
  canRemove: boolean;
  onChange: (patch: Partial<AssignUnitRow>) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const details = [
    `${unit.bedrooms} bed`,
    `${unit.bathrooms} bath`,
    unit.sizeSqft > 0 ? `${unit.sizeSqft} sqft` : null,
    formatCurrency(unit.purchasePrice),
    `${unit.available} available`,
  ]
    .filter(Boolean)
    .join(" · ");

  const patchUnit = (patch: Partial<AssignUnitRow>) => {
    const nextType = patch.propertyType ?? unit.propertyType;
    const nextFloor = patch.floor !== undefined ? patch.floor : unit.floor;
    const label =
      patch.propertyType !== undefined || patch.floor !== undefined
        ? nextFloor.trim()
          ? `${nextType} · Floor ${nextFloor.trim()}`
          : nextType
        : undefined;
    let assignCount = patch.assignCount;
    const available = patch.available ?? unit.available;
    if (patch.available !== undefined) {
      assignCount = Math.min(unit.assignCount, Math.max(0, available));
    }
    if (assignCount !== undefined) {
      assignCount = Math.max(0, Math.min(available, assignCount));
    }
    onChange({
      ...patch,
      ...(label !== undefined ? { label } : {}),
      ...(assignCount !== undefined ? { assignCount } : {}),
    });
  };

  return (
    <div className="overflow-hidden rounded-md border border-border">
      <div className="flex items-start gap-2 px-3 py-2.5">
        <button
          type="button"
          className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <div className="flex items-start gap-2">
            <ChevronDown
              className={cn(
                "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform",
                !open && "-rotate-90",
              )}
              aria-hidden
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">{unit.label}</p>
              {!open ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Assign {unit.assignCount}
                  {details ? ` · ${details}` : ""}
                </p>
              ) : null}
            </div>
          </div>
        </button>
        {canRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0"
            disabled={assigning}
            onClick={onRemove}
          >
            Remove
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="space-y-3 border-t border-border px-3 py-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <AssignField label="Property type">
              <Input
                disabled={assigning}
                value={unit.propertyType}
                onChange={(e) => patchUnit({ propertyType: e.target.value })}
                placeholder="e.g. 1-bed"
              />
            </AssignField>
            <AssignField label="Floor">
              <Input
                disabled={assigning}
                value={unit.floor}
                onChange={(e) => patchUnit({ floor: e.target.value })}
              />
            </AssignField>
            <AssignField label="Bedrooms">
              <Input
                type="number"
                disabled={assigning}
                value={unit.bedrooms}
                onChange={(e) =>
                  patchUnit({ bedrooms: Number(e.target.value) })
                }
              />
            </AssignField>
            <AssignField label="Bathrooms">
              <Input
                type="number"
                disabled={assigning}
                value={unit.bathrooms}
                onChange={(e) =>
                  patchUnit({ bathrooms: Number(e.target.value) })
                }
              />
            </AssignField>
            <AssignField label="Size (sqft)">
              <Input
                type="number"
                disabled={assigning}
                value={unit.sizeSqft}
                onChange={(e) =>
                  patchUnit({ sizeSqft: Number(e.target.value) })
                }
              />
            </AssignField>
            <AssignField label="Purchase price (GBP)">
              <Input
                type="number"
                disabled={assigning}
                value={unit.purchasePrice}
                onChange={(e) =>
                  patchUnit({ purchasePrice: Number(e.target.value) })
                }
              />
            </AssignField>
            <AssignField label="Available units">
              <Input
                type="number"
                min={1}
                disabled={assigning}
                value={unit.available}
                onChange={(e) =>
                  patchUnit({
                    available: Math.max(1, Number(e.target.value) || 1),
                  })
                }
              />
            </AssignField>
            <AssignField label="Assign">
              <Input
                id={`assign-qty-${unit.id}`}
                type="number"
                min={0}
                max={unit.available}
                disabled={assigning}
                value={unit.assignCount}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const next = Number.isFinite(raw)
                    ? Math.max(0, Math.min(unit.available, raw))
                    : 0;
                  patchUnit({ assignCount: next });
                }}
              />
            </AssignField>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function InvestorDetailPage() {
  const params = useParams<{ id: string }>();
  const searchString = typeof window !== "undefined" ? window.location.search : "";
  const initialTab =
    new URLSearchParams(searchString).get("tab") === "portfolio" ? "portfolio" : "overview";
  const { user, canMutate } = useAuth();
  const dispatch = useAppDispatch();
  const agents = useAppSelector((s) => s.agents.items);
  const cachedProperties = useAppSelector((s) => s.properties.items);
  const [investor, setInvestor] = useState<Investor | null>(null);
  const [ownership, setOwnership] = useState<PortfolioOwnership[]>([]);
  const [properties, setProperties] = useState<PropertyUnit[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [signals, setSignals] = useState<IntentSignal[]>([]);
  const [documents, setDocuments] = useState<DocumentAsset[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [noteBody, setNoteBody] = useState("");
  const [noteKind, setNoteKind] = useState<Note["kind"]>("follow_up");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [docName, setDocName] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docVisibility, setDocVisibility] =
    useState<DocumentAsset["visibility"]>("both");
  const [docCategory, setDocCategory] = useState("others");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [assignFlowOpen, setAssignFlowOpen] = useState(false);
  const [assignStep, setAssignStep] = useState<AssignFlowStep>(1);
  const [selectedPlanType, setSelectedPlanType] =
    useState<PortfolioAssignPlanType | "">("");
  const [planApplyMode, setPlanApplyMode] = useState<PlanApplyMode | "">("");
  const [customMortgage, setCustomMortgage] = useState<MortgageDraft | null>(null);
  const [customSchedule, setCustomSchedule] = useState<ScheduleDraft | null>(null);
  const [assignUnits, setAssignUnits] = useState<AssignUnitRow[]>([]);
  const [showNewUnitForm, setShowNewUnitForm] = useState(false);
  const [newUnitForm, setNewUnitForm] = useState<NewUnitFormDraft>(emptyNewUnitForm);
  const [assigning, setAssigning] = useState(false);
  const [removingPropertyId, setRemovingPropertyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const syncPortfolioCaches = (
    nextInvestor: Investor,
    nextOwnership: PortfolioOwnership[],
    nextProperties: PropertyUnit[],
  ) => {
    setInvestor(nextInvestor);
    setOwnership(nextOwnership);
    setProperties(nextProperties);
    dispatch(upsertInvestor(nextInvestor));
    dispatch(invalidateInvestors());
    for (const p of nextProperties) dispatch(upsertProperty(p));
    dispatch(invalidateProperties());
  };

  const reloadNotes = async (investorId: string) => {
    setNotesLoading(true);
    try {
      const items = await listNotes(investorId);
      setNotes(items);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to load notes.");
    } finally {
      setNotesLoading(false);
    }
  };

  const load = async () => {
    if (!params.id) {
      setLoading(false);
      return;
    }
    setLoadError(null);
    try {
      const inv = await getInvestor(params.id);
      setInvestor(inv ?? null);
      if (inv) dispatch(upsertInvestor(inv));

      const propsPromise = dispatch(ensureProperties({ force: true }))
        .unwrap()
        .catch(async (err: unknown) => {
          if (isThunkConditionError(err)) return cachedProperties;
          // Fall back to direct list if Redux condition/race blocks.
          try {
            return await listProperties();
          } catch {
            throw err;
          }
        });

      const settled = await Promise.allSettled([
        listOwnership(params.id),
        propsPromise,
        listActivity(params.id),
        listSignals(),
        listDocuments({ investorId: params.id }),
        listNotes(params.id),
      ]);

      const value = <T,>(i: number, fallback: T): T =>
        settled[i].status === "fulfilled" ? (settled[i] as PromiseFulfilledResult<T>).value : fallback;

      const props = value(1, [] as PropertyUnit[]);
      setProperties(props);

      let holdings = value(0, [] as PortfolioOwnership[]);
      if (holdings.length === 0 && params.id) {
        holdings = props
          .filter((p) => p.assignedInvestorId === params.id)
          .map((p) => ({
            id: `${params.id}:${p.id}`,
            investorId: params.id!,
            propertyId: p.id,
            purchaseValue: p.purchasePrice,
            currentValue: p.currentValue,
            mortgageBalance: p.loanBalance ?? 0,
            equity: p.equity ?? Math.max(0, p.currentValue - (p.loanBalance ?? 0)),
            monthlyRent: p.rentalEstimate ?? 0,
            netCashFlow: 0,
          }));
      }
      setOwnership(holdings);

      setActivity(value(2, [] as ActivityEvent[]));
      const sigs = value(3, [] as IntentSignal[]);
      setSignals(sigs.filter((s) => s.investorId === params.id));
      setDocuments(value(4, [] as DocumentAsset[]));
      if (settled[5].status === "fulfilled") {
        setNotes((settled[5] as PromiseFulfilledResult<Note[]>).value);
      } else {
        setNotes([]);
        const reason = (settled[5] as PromiseRejectedResult).reason;
        toast.error(
          reason instanceof ApiError ? reason.message : "Unable to load notes.",
        );
      }
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Unable to load investor.";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    load();
    void dispatch(ensureAgents())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(typeof err === "string" ? err : "Unable to load agents.");
      });
  }, [params.id, dispatch]);

  if (loading) return <LoadingBlock variant="detail" />;
  if (loadError && !investor) {
    return (
      <div className="space-y-4">
        <PageHeader title="Investor" description={loadError} />
        <Button variant="outline" onClick={() => { setLoading(true); load(); }}>
          Retry
        </Button>
      </div>
    );
  }
  if (!investor) {
    return (
      <PageHeader title="Investor not found" description="This investor record does not exist." />
    );
  }

  const ownedPropertyIds = new Set(ownership.map((o) => o.propertyId));
  const availableProperties = properties.filter(
    (p) => !ownedPropertyIds.has(p.id) && (!p.assignedInvestorId || p.assignedInvestorId === investor.id),
  );
  const propertyPendingAssign = properties.find((p) => p.id === selectedPropertyId);
  const assignPlanOptions = propertyPendingAssign
    ? getAssignPlanOptions(propertyPendingAssign)
    : [];

  const resetAssignDialogState = () => {
    setSelectedPlanType("");
    setPlanApplyMode("");
    setCustomMortgage(null);
    setCustomSchedule(null);
    setAssignUnits([]);
    setShowNewUnitForm(false);
    setNewUnitForm(emptyNewUnitForm());
    setAssignStep(1);
  };

  const cancelAssignFlow = () => {
    if (assigning) return;
    resetAssignDialogState();
    setAssignFlowOpen(false);
  };

  const startAssignFlow = () => {
    if (!selectedPropertyId) return;
    const prop = properties.find((p) => p.id === selectedPropertyId);
    if (!prop) return;
    resetAssignDialogState();
    seedPlanDrafts(prop);
    seedAssignUnits(prop);
    const options = getAssignPlanOptions(prop);
    if (options.length === 1) {
      setSelectedPlanType(options[0].value);
      if (options[0].value === "cash") setPlanApplyMode("same");
    }
    setAssignStep(1);
    setAssignFlowOpen(true);
  };

  const seedAssignUnits = (property: PropertyUnit) => {
    setAssignUnits([unitRowFromProperty(property)]);
    setShowNewUnitForm(false);
    setNewUnitForm({
      ...emptyNewUnitForm(),
      purchasePrice: property.purchasePrice ?? 0,
    });
  };

  const seedPlanDrafts = (property: PropertyUnit) => {
    setCustomMortgage(mortgageDraftFromProperty(property));
    setCustomSchedule(scheduleDraftFromProperty(property));
  };

  const selectPlanType = (value: PortfolioAssignPlanType) => {
    setSelectedPlanType(value);
    setPlanApplyMode(value === "cash" ? "same" : "");
    if (value !== "cash" && propertyPendingAssign) {
      seedPlanDrafts(propertyPendingAssign);
    }
  };

  const totalAssignUnits = assignUnits.reduce((sum, u) => sum + (u.assignCount || 0), 0);

  const addNewUnitToList = () => {
    const available = Math.max(1, Number(newUnitForm.available) || 1);
    const row: AssignUnitRow = {
      id: createClientId(),
      label: newUnitForm.floor.trim()
        ? `${newUnitForm.propertyType} · Floor ${newUnitForm.floor.trim()}`
        : newUnitForm.propertyType,
      propertyType: newUnitForm.propertyType,
      bedrooms: Number(newUnitForm.bedrooms) || 0,
      bathrooms: Number(newUnitForm.bathrooms) || 0,
      floor: newUnitForm.floor.trim(),
      sizeSqft: Number(newUnitForm.sizeSqft) || 0,
      purchasePrice: Number(newUnitForm.purchasePrice) || 0,
      available,
      assignCount: Math.min(1, available),
    };
    setAssignUnits((prev) => [...prev, row]);
    setShowNewUnitForm(false);
    setNewUnitForm(emptyNewUnitForm());
    toast.success("Unit added to assignment list");
  };

  const confirmAssignToPortfolio = async () => {
    if (!selectedPropertyId || !selectedPlanType) return;
    const isCash = selectedPlanType === "cash";
    if (!isCash && !planApplyMode) return;
    if (totalAssignUnits < 1) {
      toast.error("Select at least one unit to assign.");
      return;
    }
    setAssigning(true);
    try {
      const row = await assignPropertyToInvestor(
        investor.id,
        selectedPropertyId,
        selectedPlanType,
      );
      const prop = properties.find((p) => p.id === selectedPropertyId);
      const isCustom = !isCash && planApplyMode === "custom";
      let mortgageBalance =
        selectedPlanType === "mortgage" ? (prop?.loanBalance ?? 0) : 0;
      let equity =
        selectedPlanType === "mortgage"
          ? (prop?.equity ??
            Math.max(0, (prop?.currentValue ?? 0) - (prop?.loanBalance ?? 0)))
          : (prop?.currentValue ?? row.currentValue);

      if (isCustom && selectedPlanType === "mortgage" && customMortgage && prop) {
        mortgageBalance = customMortgage.loanAmount;
        equity = Math.max(0, prop.currentValue - customMortgage.loanAmount);
      }

      const unitsPurchase = assignUnits.reduce(
        (sum, u) => sum + (u.purchasePrice || 0) * (u.assignCount || 0),
        0,
      );

      const enriched: PortfolioOwnership = {
        ...row,
        purchaseValue:
          unitsPurchase || row.purchaseValue || prop?.purchasePrice || 0,
        currentValue: row.currentValue || prop?.currentValue || unitsPurchase || 0,
        mortgageBalance,
        equity,
        monthlyRent: row.monthlyRent || prop?.rentalEstimate || 0,
        assignedPlanType: selectedPlanType,
        assignedPlanVariant: isCash ? "default" : isCustom ? "custom" : "default",
        assignedUnitCount: totalAssignUnits,
      };
      const nextOwnership = [
        ...ownership.filter((o) => o.propertyId !== selectedPropertyId),
        enriched,
      ];
      const nextProperties = properties.map((p) =>
        p.id === selectedPropertyId
          ? { ...p, assignedInvestorId: investor.id }
          : p,
      );
      const nextInvestor: Investor = {
        ...investor,
        ownedPropertyCount: investor.ownedPropertyCount + 1,
      };
      syncPortfolioCaches(nextInvestor, nextOwnership, nextProperties);
      setSelectedPropertyId("");
      resetAssignDialogState();
      setAssignFlowOpen(false);
      toast.success(
        isCash
          ? `Assigned ${totalAssignUnits} unit${totalAssignUnits === 1 ? "" : "s"} with direct cash payments`
          : isCustom
            ? `Assigned ${totalAssignUnits} unit${totalAssignUnits === 1 ? "" : "s"} with custom ${planTypeLabel(selectedPlanType).toLowerCase()}`
            : `Assigned ${totalAssignUnits} unit${totalAssignUnits === 1 ? "" : "s"} with ${planTypeLabel(selectedPlanType).toLowerCase()} plan`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Failed to assign property",
      );
    } finally {
      setAssigning(false);
    }
  };

  const portfolioColumns: Column<PortfolioOwnership>[] = [
    {
      key: "property",
      header: "Property",
      cell: (r) => {
        const name =
          properties.find((p) => p.id === r.propertyId)?.name ?? r.propertyId;
        return (
          <Link
            href={`/properties/${r.propertyId}`}
            className="text-primary hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {name}
          </Link>
        );
      },
    },
    {
      key: "plan",
      header: "Plan",
      cell: (r) => planColumnLabel(r),
    },
    {
      key: "units",
      header: "Units",
      cell: (r) =>
        r.assignedUnitCount != null && r.assignedUnitCount > 0
          ? String(r.assignedUnitCount)
          : "—",
    },
    { key: "purchase", header: "Purchase", cell: (r) => formatCurrency(r.purchaseValue) },
    { key: "value", header: "Current value", cell: (r) => formatCurrency(r.currentValue) },
    { key: "mortgage", header: "Mortgage", cell: (r) => formatCurrency(r.mortgageBalance) },
    { key: "equity", header: "Equity", cell: (r) => formatCurrency(r.equity) },
    { key: "rent", header: "Rent", cell: (r) => formatCurrency(r.monthlyRent) },
    { key: "ncf", header: "Net cash flow", cell: (r) => formatCurrency(r.netCashFlow) },
    {
      key: "actions",
      header: "Actions",
      cell: (r) =>
        canMutate("investors") ? (
          <Button
            size="sm"
            variant="outline"
            disabled={removingPropertyId === r.propertyId}
            onClick={async (e) => {
              e.stopPropagation();
              setRemovingPropertyId(r.propertyId);
              try {
                await removePropertyFromInvestor(investor.id, r.propertyId);
                const nextOwnership = ownership.filter((o) => o.propertyId !== r.propertyId);
                const nextProperties = properties.map((p) =>
                  p.id === r.propertyId ? { ...p, assignedInvestorId: null } : p,
                );
                const nextInvestor: Investor = {
                  ...investor,
                  ownedPropertyCount: Math.max(0, investor.ownedPropertyCount - 1),
                };
                syncPortfolioCaches(nextInvestor, nextOwnership, nextProperties);
                toast.success("Property removed from portfolio");
              } catch (err) {
                toast.error(
                  err instanceof ApiError ? err.message : "Failed to remove property",
                );
              } finally {
                setRemovingPropertyId(null);
              }
            }}
          >
            {removingPropertyId === r.propertyId ? "Removing…" : "Remove"}
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={investor.name}
        description={investor.email}
        breadcrumbs={[
          { label: "Investors", href: "/investors" },
          { label: investor.name },
        ]}
      />

      <Tabs defaultValue={initialTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="portfolio">Portfolio</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="signals">Intent Signals</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <FormSection title="Profile" description="Contact and investment preference fields.">
            <Field label="Name" value={investor.name} />
            <Field label="Email" value={investor.email} />
            <Field label="Phone" value={investor.phone} />
            <Field label="Country" value={investor.country} />
            <Field label="Nationality" value={investor.nationality} />
            <Field label="Residency" value={investor.residencyStatus} />
            <Field label="Onboarding" value={investor.onboardingStatus} />
            <Field label="Account status" value={investor.accountStatus} />
            <Field label="Buying power" value={formatCurrency(investor.buyingPower)} />
            <Field label="Horizon" value={investor.investmentHorizon} />
            <Field label="Risk appetite" value={investor.riskAppetite} />
            <Field label="Preferences" value={investor.investmentPreferences} />
          </FormSection>

          {canMutate("investors") && (
            <FormSection title="Assignment">
              <div className="md:col-span-2 space-y-2">
                <Label htmlFor="agent">Assigned agent</Label>
                <Select
                  value={investor.assignedAgentId ?? "none"}
                  onValueChange={async (v) => {
                    try {
                      const updated = await updateInvestor(investor.id, {
                        assignedAgentId: v === "none" ? null : v,
                      });
                      setInvestor(updated);
                      dispatch(upsertInvestor(updated));
                      dispatch(invalidateInvestors());
                      toast.success("Agent assignment updated");
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError ? err.message : "Unable to update agent.",
                      );
                    }
                  }}
                >
                  <SelectTrigger id="agent"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {agents.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </FormSection>
          )}
        </TabsContent>

        <TabsContent value="portfolio" className="space-y-4">
          {canMutate("investors") && (
            <FormSection
              title={assignFlowOpen ? "Assign to portfolio" : "Add property"}
              description={
                assignFlowOpen
                  ? propertyPendingAssign
                    ? `Assigning ${propertyPendingAssign.name} · step ${assignStep} of 3`
                    : `Step ${assignStep} of 3`
                  : "Assign an existing property to this investor’s portfolio, or create a new one."
              }
              actions={
                assignFlowOpen ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={assigning}
                    onClick={cancelAssignFlow}
                  >
                    Cancel
                  </Button>
                ) : undefined
              }
            >
              <div className="space-y-5 md:col-span-2">
                {!assignFlowOpen ? (
                  <div className="space-y-2">
                    <Label>Select property</Label>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Select
                        value={selectedPropertyId || undefined}
                        onValueChange={setSelectedPropertyId}
                      >
                        <SelectTrigger className="w-full sm:max-w-md">
                          <SelectValue placeholder="Choose a property…" />
                        </SelectTrigger>
                        <SelectContent>
                          {availableProperties.length === 0 ? (
                            <SelectItem value="__none" disabled>
                              No unassigned properties available
                            </SelectItem>
                          ) : (
                            availableProperties.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} · {p.reference}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      <Button
                        className="min-h-10 w-full sm:w-auto"
                        disabled={!selectedPropertyId || assigning}
                        onClick={startAssignFlow}
                      >
                        Continue
                      </Button>
                      <Button
                        variant="outline"
                        className="min-h-10 w-full sm:w-auto"
                        asChild
                      >
                        <Link href={`/properties/new?investorId=${investor.id}`}>
                          Assign new property
                        </Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      className="flex flex-wrap gap-2"
                      role="list"
                      aria-label="Assignment steps"
                    >
                      {(
                        [
                          [1, "Units"],
                          [2, "Payment plan"],
                          [3, "Review"],
                        ] as const
                      ).map(([step, label]) => {
                        const active = assignStep === step;
                        const done = assignStep > step;
                        return (
                          <div
                            key={step}
                            role="listitem"
                            className={cn(
                              "rounded-md border px-3 py-1.5 text-xs font-medium",
                              active
                                ? "border-primary bg-primary/10 text-foreground"
                                : done
                                  ? "border-border bg-muted/30 text-muted-foreground"
                                  : "border-border text-muted-foreground",
                            )}
                          >
                            {step}. {label}
                          </div>
                        );
                      })}
                    </div>

                    {assignStep === 1 ? (
                <section className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-medium text-foreground">Units</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Select how many of each available unit to assign. Add a new
                        unit type if needed.
                      </p>
                    </div>
                    {!showNewUnitForm ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={assigning}
                        onClick={() => setShowNewUnitForm(true)}
                      >
                        Add unit
                      </Button>
                    ) : null}
                  </div>

                  {assignUnits.length === 0 ? (
                    <div className="rounded-md border border-border bg-muted/20 px-3 py-4 text-sm text-muted-foreground">
                      No units listed yet. Add a unit to continue.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {assignUnits.map((unit) => (
                        <AssignUnitRowCard
                          key={unit.id}
                          unit={unit}
                          assigning={assigning}
                          canRemove
                          onChange={(patch) =>
                            setAssignUnits((prev) =>
                              prev.map((u) =>
                                u.id === unit.id ? { ...u, ...patch } : u,
                              ),
                            )
                          }
                          onRemove={() =>
                            setAssignUnits((prev) =>
                              prev.filter((u) => u.id !== unit.id),
                            )
                          }
                        />
                      ))}
                      <p className="text-xs text-muted-foreground">
                        Total units to assign:{" "}
                        <span className="font-medium text-foreground tabular-nums">
                          {totalAssignUnits}
                        </span>
                      </p>
                    </div>
                  )}

                  {showNewUnitForm ? (
                    <div className="space-y-3 rounded-md border border-border p-3">
                      <p className="text-sm font-medium">New unit</p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <AssignField label="Property type">
                          <Input
                            disabled={assigning}
                            value={newUnitForm.propertyType}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                propertyType: e.target.value,
                              })
                            }
                            placeholder="e.g. 1-bed"
                          />
                        </AssignField>
                        <AssignField label="Floor">
                          <Input
                            disabled={assigning}
                            value={newUnitForm.floor}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                floor: e.target.value,
                              })
                            }
                          />
                        </AssignField>
                        <AssignField label="Bedrooms">
                          <Input
                            type="number"
                            disabled={assigning}
                            value={newUnitForm.bedrooms}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                bedrooms: Number(e.target.value),
                              })
                            }
                          />
                        </AssignField>
                        <AssignField label="Bathrooms">
                          <Input
                            type="number"
                            disabled={assigning}
                            value={newUnitForm.bathrooms}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                bathrooms: Number(e.target.value),
                              })
                            }
                          />
                        </AssignField>
                        <AssignField label="Size (sqft)">
                          <Input
                            type="number"
                            disabled={assigning}
                            value={newUnitForm.sizeSqft}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                sizeSqft: Number(e.target.value),
                              })
                            }
                          />
                        </AssignField>
                        <AssignField label="Purchase price (GBP)">
                          <Input
                            type="number"
                            disabled={assigning}
                            value={newUnitForm.purchasePrice}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                purchasePrice: Number(e.target.value),
                              })
                            }
                          />
                        </AssignField>
                        <AssignField label="Available units">
                          <Input
                            type="number"
                            min={1}
                            disabled={assigning}
                            value={newUnitForm.available}
                            onChange={(e) =>
                              setNewUnitForm({
                                ...newUnitForm,
                                available: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                          />
                        </AssignField>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            assigning || !newUnitForm.propertyType.trim()
                          }
                          onClick={addNewUnitToList}
                        >
                          Add to list
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={assigning}
                          onClick={() => {
                            setShowNewUnitForm(false);
                            setNewUnitForm(emptyNewUnitForm());
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </section>
                    ) : null}

                    {assignStep === 2 ? (
                <section className="space-y-3">
                  <div>
                    <h3 className="text-sm font-medium text-foreground">
                      Payment plan
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Choose how this holding should be financed.
                    </p>
                  </div>

                {assignPlanOptions.length === 0 ? (
                  <div className="rounded-md border border-border bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
                    <p>
                      This property has no mortgage or developer payment schedule configured.
                    </p>
                    {selectedPropertyId ? (
                      <Button variant="link" className="mt-2 h-auto px-0" asChild>
                        <Link href={`/properties/${selectedPropertyId}`}>
                          Edit property plans
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <div
                      className="space-y-2"
                      role="radiogroup"
                      aria-label="Payment plan"
                    >
                      {assignPlanOptions.map((option) => {
                        const selected = selectedPlanType === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={assigning}
                            onClick={() => selectPlanType(option.value)}
                            className={cn(
                              "w-full rounded-md border px-3 py-3 text-left transition-colors",
                              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              selected
                                ? "border-primary bg-primary/10"
                                : "border-border hover:bg-muted/40",
                            )}
                          >
                            <div className="text-sm font-medium text-foreground">
                              {option.label}
                            </div>
                            {option.description ? (
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                {option.description}
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    {selectedPlanType === "cash" ? (
                      <p className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                        No mortgage or developer payment schedule will be attached.
                        This holding is treated as direct cash payments.
                      </p>
                    ) : null}

                    {selectedPlanType && selectedPlanType !== "cash" ? (
                      <div className="space-y-3 border-t border-border pt-4">
                        <p className="text-sm font-medium text-foreground">
                          How should this plan apply?
                        </p>
                        <div
                          className="grid gap-2 sm:grid-cols-2"
                          role="radiogroup"
                          aria-label="Plan apply mode"
                        >
                          {(
                            [
                              {
                                value: "same" as const,
                                label: "Keep it same",
                                description:
                                  selectedPlanType === "mortgage"
                                    ? "Use the property’s default mortgage as-is."
                                    : "Use the property’s default payment schedule as-is.",
                              },
                              {
                                value: "custom" as const,
                                label:
                                  selectedPlanType === "mortgage"
                                    ? "Custom mortgage"
                                    : "Custom standard plan",
                                description:
                                  selectedPlanType === "mortgage"
                                    ? "Edit mortgage details for this investor only."
                                    : "Edit the payment schedule for this investor only.",
                              },
                            ] as const
                          ).map((mode) => {
                            const selected = planApplyMode === mode.value;
                            return (
                              <button
                                key={mode.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                disabled={assigning}
                                onClick={() => {
                                  setPlanApplyMode(mode.value);
                                  if (
                                    mode.value === "custom" &&
                                    propertyPendingAssign
                                  ) {
                                    seedPlanDrafts(propertyPendingAssign);
                                  }
                                }}
                                className={cn(
                                  "rounded-md border px-3 py-3 text-left transition-colors",
                                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  selected
                                    ? "border-primary bg-primary/10"
                                    : "border-border hover:bg-muted/40",
                                )}
                              >
                                <div className="text-sm font-medium">{mode.label}</div>
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {mode.description}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {planApplyMode === "same" ? (
                          <p className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                            Property defaults will be applied to this investor holding.
                            No plan fields need editing.
                          </p>
                        ) : null}

                        {planApplyMode === "custom" &&
                        selectedPlanType === "mortgage" &&
                        customMortgage ? (
                          <div className="space-y-3 rounded-md border border-border p-3">
                            <p className="text-sm font-medium">Custom mortgage</p>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <AssignField label="Plan name" className="sm:col-span-2">
                                <Input
                                  disabled={assigning}
                                  value={customMortgage.name}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      name: e.target.value,
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="Type" className="sm:col-span-2">
                                <div
                                  className="inline-flex h-9 w-full max-w-xs items-center gap-0.5 rounded-md border border-input bg-background p-0.5"
                                  role="group"
                                  aria-label="Mortgage type"
                                >
                                  {(
                                    [
                                      ["repayment", "Repayment"],
                                      ["interest_only", "Interest only"],
                                    ] as const
                                  ).map(([value, label]) => {
                                    const selected = customMortgage.type === value;
                                    return (
                                      <button
                                        key={value}
                                        type="button"
                                        disabled={assigning}
                                        aria-pressed={selected}
                                        className={cn(
                                          "h-8 flex-1 rounded-sm px-2 text-sm transition-colors outline-none",
                                          "focus-visible:ring-2 focus-visible:ring-ring",
                                          "disabled:cursor-not-allowed disabled:opacity-50",
                                          selected
                                            ? "bg-primary text-primary-foreground font-medium"
                                            : "bg-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                                        )}
                                        onClick={() =>
                                          setCustomMortgage({
                                            ...customMortgage,
                                            type: value,
                                          })
                                        }
                                      >
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </AssignField>
                              <AssignField label="Deposit (GBP)">
                                <Input
                                  type="number"
                                  disabled={assigning}
                                  value={customMortgage.deposit}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      deposit: Number(e.target.value),
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="Loan amount (GBP)">
                                <Input
                                  type="number"
                                  disabled={assigning}
                                  value={customMortgage.loanAmount}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      loanAmount: Number(e.target.value),
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="Interest rate %">
                                <Input
                                  type="number"
                                  step="0.01"
                                  disabled={assigning}
                                  value={customMortgage.ratePct}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      ratePct: Number(e.target.value),
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="Monthly payment (GBP)">
                                <Input
                                  type="number"
                                  disabled={assigning}
                                  value={customMortgage.monthlyPayment}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      monthlyPayment: Number(e.target.value),
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="Term (years)">
                                <Input
                                  type="number"
                                  disabled={assigning}
                                  value={customMortgage.termYears}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      termYears: Number(e.target.value),
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="LTV %">
                                <Input
                                  type="number"
                                  step="0.1"
                                  disabled={assigning}
                                  value={customMortgage.ltvPct}
                                  onChange={(e) =>
                                    setCustomMortgage({
                                      ...customMortgage,
                                      ltvPct: Number(e.target.value),
                                    })
                                  }
                                />
                              </AssignField>
                            </div>
                          </div>
                        ) : null}

                        {planApplyMode === "custom" &&
                        selectedPlanType === "payment_schedule" &&
                        customSchedule ? (
                          <div className="space-y-3 rounded-md border border-border p-3">
                            <p className="text-sm font-medium">Custom standard plan</p>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <AssignField label="Plan name">
                                <Input
                                  disabled={assigning}
                                  value={customSchedule.name}
                                  onChange={(e) =>
                                    setCustomSchedule({
                                      ...customSchedule,
                                      name: e.target.value,
                                    })
                                  }
                                />
                              </AssignField>
                              <AssignField label="Payment plan summary">
                                <Input
                                  disabled={assigning}
                                  value={customSchedule.summary}
                                  onChange={(e) =>
                                    setCustomSchedule({
                                      ...customSchedule,
                                      summary: e.target.value,
                                    })
                                  }
                                  placeholder="e.g. 20% deposit · 80% on completion"
                                />
                              </AssignField>
                            </div>

                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs text-muted-foreground">
                                  Payment schedule
                                </Label>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={assigning}
                                  onClick={() =>
                                    setCustomSchedule({
                                      ...customSchedule,
                                      stages: [
                                        ...customSchedule.stages,
                                        {
                                          id: createClientId(),
                                          label: "",
                                          amount: 0,
                                          dueDate: "",
                                        },
                                      ],
                                    })
                                  }
                                >
                                  Add stage
                                </Button>
                              </div>
                              <div className="overflow-hidden rounded-md border border-border">
                                <Table>
                                  <TableHeader>
                                    <TableRow className="bg-primary/15 hover:bg-primary/15">
                                      <TableHead>Payment Stage</TableHead>
                                      <TableHead className="text-right">
                                        Amount (£)
                                      </TableHead>
                                      <TableHead>Due Date</TableHead>
                                      <TableHead className="w-20" />
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {customSchedule.stages.length === 0 ? (
                                      <TableRow>
                                        <TableCell
                                          colSpan={4}
                                          className="text-muted-foreground"
                                        >
                                          No stages yet.
                                        </TableCell>
                                      </TableRow>
                                    ) : (
                                      customSchedule.stages.map((stage, stageIndex) => (
                                        <TableRow
                                          key={stage.id}
                                          className={
                                            stageIndex % 2 === 1
                                              ? "bg-muted/20"
                                              : undefined
                                          }
                                        >
                                          <TableCell>
                                            <Input
                                              disabled={assigning}
                                              value={stage.label}
                                              placeholder="e.g. Reservation Fee"
                                              onChange={(e) =>
                                                setCustomSchedule({
                                                  ...customSchedule,
                                                  stages: customSchedule.stages.map(
                                                    (s) =>
                                                      s.id === stage.id
                                                        ? {
                                                            ...s,
                                                            label: e.target.value,
                                                          }
                                                        : s,
                                                  ),
                                                })
                                              }
                                            />
                                          </TableCell>
                                          <TableCell>
                                            <Input
                                              type="number"
                                              className="text-right tabular-nums"
                                              disabled={assigning}
                                              value={stage.amount}
                                              onChange={(e) =>
                                                setCustomSchedule({
                                                  ...customSchedule,
                                                  stages: customSchedule.stages.map(
                                                    (s) =>
                                                      s.id === stage.id
                                                        ? {
                                                            ...s,
                                                            amount: Number(
                                                              e.target.value,
                                                            ),
                                                          }
                                                        : s,
                                                  ),
                                                })
                                              }
                                            />
                                          </TableCell>
                                          <TableCell>
                                            <Input
                                              disabled={assigning}
                                              value={stage.dueDate}
                                              placeholder="Now / On exchange"
                                              onChange={(e) =>
                                                setCustomSchedule({
                                                  ...customSchedule,
                                                  stages: customSchedule.stages.map(
                                                    (s) =>
                                                      s.id === stage.id
                                                        ? {
                                                            ...s,
                                                            dueDate: e.target.value,
                                                          }
                                                        : s,
                                                  ),
                                                })
                                              }
                                            />
                                          </TableCell>
                                          <TableCell className="text-right">
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="sm"
                                              disabled={assigning}
                                              onClick={() =>
                                                setCustomSchedule({
                                                  ...customSchedule,
                                                  stages: customSchedule.stages.filter(
                                                    (s) => s.id !== stage.id,
                                                  ),
                                                })
                                              }
                                            >
                                              Remove
                                            </Button>
                                          </TableCell>
                                        </TableRow>
                                      ))
                                    )}
                                  </TableBody>
                                  <TableFooter>
                                    <TableRow>
                                      <TableCell className="font-medium">
                                        Total Cash Required
                                      </TableCell>
                                      <TableCell className="text-right font-medium tabular-nums">
                                        {formatCurrency(
                                          customSchedule.stages.reduce(
                                            (sum, s) =>
                                              sum + (Number(s.amount) || 0),
                                            0,
                                          ),
                                        )}
                                      </TableCell>
                                      <TableCell />
                                      <TableCell />
                                    </TableRow>
                                  </TableFooter>
                                </Table>
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                )}
                </section>
                    ) : null}

                    {assignStep === 3 ? (
                      <section className="space-y-3">
                        <div>
                          <h3 className="text-sm font-medium text-foreground">
                            Review
                          </h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Confirm units and plan before assigning to this investor.
                          </p>
                        </div>
                        <div className="rounded-md border border-border divide-y divide-border">
                          <div className="flex items-start justify-between gap-3 px-3 py-3">
                            <span className="text-xs text-muted-foreground">Property</span>
                            <span className="text-sm text-right font-medium">
                              {propertyPendingAssign?.name ?? "—"}
                            </span>
                          </div>
                          <div className="flex items-start justify-between gap-3 px-3 py-3">
                            <span className="text-xs text-muted-foreground">Units</span>
                            <span className="text-sm text-right tabular-nums">
                              {totalAssignUnits}
                              {assignUnits
                                .filter((u) => u.assignCount > 0)
                                .map(
                                  (u) =>
                                    ` · ${u.assignCount}× ${u.label}`,
                                )
                                .join("")}
                            </span>
                          </div>
                          <div className="flex items-start justify-between gap-3 px-3 py-3">
                            <span className="text-xs text-muted-foreground">Plan</span>
                            <span className="text-sm text-right font-medium">
                              {!selectedPlanType
                                ? "—"
                                : selectedPlanType === "cash"
                                  ? "Cash (no plan)"
                                  : planApplyMode === "custom"
                                    ? `${planTypeLabel(selectedPlanType)} (custom)`
                                    : planTypeLabel(selectedPlanType)}
                            </span>
                          </div>
                        </div>
                      </section>
                    ) : null}

                    <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-between">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={assigning}
                        onClick={() => {
                          if (assignStep === 1) cancelAssignFlow();
                          else setAssignStep((s) => (s - 1) as AssignFlowStep);
                        }}
                      >
                        {assignStep === 1 ? "Cancel" : "Back"}
                      </Button>
                      {assignStep < 3 ? (
                        <Button
                          type="button"
                          disabled={
                            assigning ||
                            (assignStep === 1 && totalAssignUnits < 1) ||
                            (assignStep === 2 &&
                              (!selectedPlanType ||
                                (selectedPlanType !== "cash" && !planApplyMode) ||
                                assignPlanOptions.length === 0))
                          }
                          onClick={() =>
                            setAssignStep((s) => (s + 1) as AssignFlowStep)
                          }
                        >
                          Continue
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          disabled={
                            assigning ||
                            totalAssignUnits < 1 ||
                            !selectedPlanType ||
                            (selectedPlanType !== "cash" && !planApplyMode) ||
                            assignPlanOptions.length === 0
                          }
                          onClick={() => void confirmAssignToPortfolio()}
                        >
                          {assigning ? "Assigning…" : "Confirm & assign"}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </FormSection>
          )}
          <DataTable
            columns={portfolioColumns}
            rows={ownership}
            rowKey={(r) => r.id}
            emptyTitle="No portfolio holdings"
            emptyDescription="Assign properties to this investor to populate portfolio metrics."
          />
        </TabsContent>

        <TabsContent value="activity">
          <DataTable
            columns={[
              { key: "title", header: "Event", cell: (r) => r.title },
              { key: "detail", header: "Detail", cell: (r) => r.detail },
              { key: "type", header: "Type", cell: (r) => <StatusBadge value={r.type} /> },
              { key: "time", header: "When", cell: (r) => formatDateTime(r.timestamp) },
            ]}
            rows={activity}
            rowKey={(r) => r.id}
            emptyTitle="No activity yet"
          />
        </TabsContent>

        <TabsContent value="signals">
          <DataTable
            columns={[
              { key: "type", header: "Signal", cell: (r) => r.signalType },
              { key: "status", header: "Status", cell: (r) => <StatusBadge value={r.status} /> },
              { key: "action", header: "Suggested action", cell: (r) => r.suggestedNextAction },
              { key: "date", header: "Generated", cell: (r) => formatDateTime(r.generatedAt) },
            ]}
            rows={signals}
            rowKey={(r) => r.id}
            emptyTitle="No signals"
          />
          <div className="mt-3">
            <Button variant="outline" asChild>
              <Link href="/signals">Open signals workspace</Link>
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="documents" className="space-y-4">
          {canMutate("investors") && (
            <div className="space-y-3 rounded-md border border-border p-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                  <Label htmlFor="doc-file">Upload document</Label>
                  <Input
                    id="doc-file"
                    type="file"
                    disabled={uploadingDoc}
                    aria-invalid={!!docError}
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      setDocFile(file);
                      setDocError(null);
                      if (file && !docName.trim()) setDocName(file.name);
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="doc-name">Display name</Label>
                  <Input
                    id="doc-name"
                    placeholder="Document file name.pdf"
                    value={docName}
                    disabled={uploadingDoc}
                    onChange={(e) => setDocName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Category</Label>
                  <Select
                    value={docCategory}
                    onValueChange={setDocCategory}
                    disabled={uploadingDoc}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="contracts">Contracts</SelectItem>
                      <SelectItem value="rental">Rental</SelectItem>
                      <SelectItem value="tax">Tax</SelectItem>
                      <SelectItem value="mortgage">Mortgage</SelectItem>
                      <SelectItem value="legal">Legal</SelectItem>
                      <SelectItem value="others">Others</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Visibility</Label>
                  <Select
                    value={docVisibility}
                    onValueChange={(v) =>
                      setDocVisibility(v as DocumentAsset["visibility"])
                    }
                    disabled={uploadingDoc}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="both">Both</SelectItem>
                      <SelectItem value="investor">Investor</SelectItem>
                      <SelectItem value="internal">Internal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {docError && (
                <p className="text-xs text-error" role="alert">
                  {docError}
                </p>
              )}
              <Button
                disabled={uploadingDoc}
                onClick={async () => {
                  if (!docFile) {
                    setDocError("Select a file to upload.");
                    return;
                  }
                  setUploadingDoc(true);
                  setDocError(null);
                  try {
                    const { document: uploaded, message } = await uploadInvestorDocument(
                      investor.id,
                      {
                        file: docFile,
                        name: docName.trim() || docFile.name,
                        visibility: docVisibility,
                        category: docCategory,
                      },
                    );
                    setDocuments((prev) => [
                      uploaded,
                      ...prev.filter((d) => d.id !== uploaded.id),
                    ]);
                    setDocName("");
                    setDocFile(null);
                    setDocCategory("others");
                    setDocVisibility("both");
                    const input = window.document.getElementById(
                      "doc-file",
                    ) as HTMLInputElement | null;
                    if (input) input.value = "";
                    toast.success(message || "Document uploaded");
                    const fresh = await listDocuments({ investorId: investor.id });
                    setDocuments(fresh);
                  } catch (err) {
                    toast.error(
                      err instanceof ApiError
                        ? err.message
                        : "Unable to upload document.",
                    );
                  } finally {
                    setUploadingDoc(false);
                  }
                }}
              >
                {uploadingDoc ? "Uploading…" : "Upload"}
              </Button>
            </div>
          )}
          <DataTable
            columns={[
              {
                key: "name",
                header: "File",
                cell: (r) =>
                  r.url ? (
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-foreground underline-offset-2 hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {r.name}
                    </a>
                  ) : (
                    r.name
                  ),
              },
              { key: "cat", header: "Category", cell: (r) => r.category },
              {
                key: "vis",
                header: "Visibility",
                cell: (r) => <StatusBadge value={r.visibility} />,
              },
              { key: "type", header: "Type", cell: (r) => r.fileType },
              { key: "size", header: "Size", cell: (r) => r.size },
              {
                key: "up",
                header: "Uploaded",
                cell: (r) => formatDate(r.uploadedAt),
              },
              {
                key: "exp",
                header: "Expiry",
                cell: (r) => formatDate(r.expiryDate),
              },
              { key: "ver", header: "Version", cell: (r) => `v${r.version}` },
              { key: "dl", header: "Downloads", cell: (r) => r.downloadCount },
            ]}
            rows={documents}
            rowKey={(r) => r.id}
            emptyTitle="No documents for this investor"
            emptyDescription="Upload a file here to attach it to this investor profile."
          />
        </TabsContent>

        <TabsContent value="notes" className="space-y-4">
          {canMutate("investors") && (
            <div className="rounded-md border border-border p-4 space-y-3">
              <Label htmlFor="note">Add note</Label>
              <Textarea
                id="note"
                value={noteBody}
                onChange={(e) => {
                  setNoteBody(e.target.value);
                  if (noteError) setNoteError(null);
                }}
                placeholder="Internal or follow-up note…"
                aria-invalid={!!noteError}
                disabled={savingNote}
              />
              {noteError && (
                <p className="text-xs text-error" role="alert">
                  {noteError}
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="space-y-1 sm:w-48">
                  <Label htmlFor="note-kind" className="text-xs text-muted-foreground">
                    Kind
                  </Label>
                  <Select
                    value={noteKind}
                    onValueChange={(v) => setNoteKind(v as Note["kind"])}
                    disabled={savingNote}
                  >
                    <SelectTrigger id="note-kind" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="follow_up">Follow up</SelectItem>
                      <SelectItem value="agent">Agent</SelectItem>
                      <SelectItem value="internal">Internal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  className="sm:mt-5"
                  disabled={savingNote || !user}
                  onClick={async () => {
                    if (!user) return;
                    const body = noteBody.trim();
                    if (body.length < 3) {
                      setNoteError("Note must be at least 3 characters.");
                      return;
                    }
                    setSavingNote(true);
                    setNoteError(null);
                    try {
                      const { note, message } = await addNote({
                        investorId: investor.id,
                        body,
                        kind: noteKind,
                      });
                      setNotes((prev) => [note, ...prev.filter((n) => n.id !== note.id)]);
                      setNoteBody("");
                      toast.success(message || "Note added");
                      void reloadNotes(investor.id);
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError ? err.message : "Unable to add note.",
                      );
                    } finally {
                      setSavingNote(false);
                    }
                  }}
                >
                  {savingNote ? "Saving…" : "Save note"}
                </Button>
              </div>
            </div>
          )}
          {notesLoading && notes.length === 0 ? (
            <LoadingBlock variant="table" />
          ) : (
            <DataTable
              columns={[
                { key: "body", header: "Note", cell: (r) => r.body },
                { key: "kind", header: "Kind", cell: (r) => <StatusBadge value={r.kind} /> },
                { key: "author", header: "Author", cell: (r) => r.authorName || "—" },
                { key: "at", header: "When", cell: (r) => formatDateTime(r.createdAt) },
              ]}
              rows={notes}
              rowKey={(r) => r.id}
              emptyTitle="No notes"
              emptyDescription="Save a note above to keep a record on this investor."
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm text-foreground">{value || "—"}</p>
      <Input className="sr-only" readOnly value={value} aria-hidden tabIndex={-1} />
    </div>
  );
}
