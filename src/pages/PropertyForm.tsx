import { useEffect, useId, useRef, useState } from "react";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { FormSection } from "@/components/admin/FormSection";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import { formatCurrency } from "@/lib/format";
import {
  stageAmount,
  summarizeStandardPlan,
} from "@/lib/paymentPlan";
import { createClientId } from "@/lib/ids";
import { ChevronDown, ImageOff, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  Development,
  PaymentPlan,
  PropertyStatus,
  PropertyUnit,
  StandardPaymentPlan,
  StandardPaymentStage,
} from "@/models";
import {
  assignPropertyToInvestor,
  getProperty,
  saveProperty,
} from "@/services/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { upsertProperty } from "@/store/slices/propertiesSlice";
import { ensureDevelopments } from "@/store/slices/developmentsSlice";
import { invalidateInvestors } from "@/store/slices/investorsSlice";
import { isThunkConditionError } from "@/store/thunkUtils";

type PendingImage = {
  id: string;
  file: File;
  previewUrl: string;
};

type UnitPlanKind = "mortgage" | "payment_schedule";

type UnitScheduleStage = {
  id: string;
  label: string;
  amount: number;
  dueDate: string;
};

type UnitMortgagePlan = {
  id: string;
  kind: "mortgage";
  name: string;
  deposit: number;
  loanAmount: number;
  ratePct: number;
  monthlyPayment: number;
  termYears: number;
  ltvPct: number;
  type: "interest_only" | "repayment";
};

type UnitPaymentSchedulePlan = {
  id: string;
  kind: "payment_schedule";
  name: string;
  summary: string;
  closed: boolean;
  stages: UnitScheduleStage[];
};

type UnitPlan = UnitMortgagePlan | UnitPaymentSchedulePlan;

/** UI draft for one inventory unit. Nested financials + plans live here. */
type UnitDraft = {
  id: string;
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  sizeSqft: number;
  floor: string;
  /** How many units of this type (UI draft; not persisted until multi-unit API). */
  numberOfUnits: number;
  images: string[];
  pendingImages: PendingImage[];
  purchasePrice: number;
  currentValue: number;
  rentalEstimate: number;
  serviceCharge: number;
  groundRent: number;
  managementFee: number;
  projectedGrossYield: number;
  projectedNetYield: number;
  projectedCapitalGrowth: number;
  /** Mortgage and/or developer payment schedules for this unit (UI). */
  plans: UnitPlan[];
};

function emptyMortgagePlan(): UnitMortgagePlan {
  return {
    id: createClientId(),
    kind: "mortgage",
    name: "Mortgage plan",
    deposit: 0,
    loanAmount: 0,
    ratePct: 0,
    monthlyPayment: 0,
    termYears: 25,
    ltvPct: 0,
    type: "repayment",
  };
}

function emptyScheduleStage(): UnitScheduleStage {
  return {
    id: createClientId(),
    label: "",
    amount: 0,
    dueDate: "",
  };
}

function emptyPaymentSchedulePlan(): UnitPaymentSchedulePlan {
  return {
    id: createClientId(),
    kind: "payment_schedule",
    name: "Developer payment schedule",
    summary: "",
    closed: false,
    stages: [
      {
        id: createClientId(),
        label: "Reservation Fee",
        amount: 0,
        dueDate: "Now",
      },
      {
        id: createClientId(),
        label: "Exchange Deposit",
        amount: 0,
        dueDate: "On exchange",
      },
    ],
  };
}

function plansFromProperty(p: Partial<PropertyUnit>): UnitPlan[] {
  const plans: UnitPlan[] = [];
  const exploreClosed =
    p.standardPaymentPlan == null && p.paymentPlanSummary === "Closed";
  if (exploreClosed || p.standardPaymentPlan || p.paymentPlanSummary) {
    const stages =
      p.standardPaymentPlan?.stages.map((s) => ({
        id: createClientId(),
        label: s.label,
        amount: stageAmount(p.purchasePrice ?? 0, s.percent),
        dueDate: s.trigger,
      })) ?? [];
    plans.push({
      id: createClientId(),
      kind: "payment_schedule",
      name: p.standardPaymentPlan?.name || "Developer payment schedule",
      summary: p.paymentPlanSummary ?? "",
      closed: false,
      stages: stages.length ? stages : [emptyScheduleStage()],
    });
  }
  if ((p.monthlyMortgage ?? 0) > 0 || (p.loanBalance ?? 0) > 0) {
    const price = p.purchasePrice ?? 0;
    const loan = p.loanBalance ?? 0;
    plans.push({
      id: createClientId(),
      kind: "mortgage",
      name: "Mortgage plan",
      deposit: Math.max(0, price - loan),
      loanAmount: loan,
      ratePct: 0,
      monthlyPayment: p.monthlyMortgage ?? 0,
      termYears: 25,
      ltvPct: price > 0 ? Math.round((loan / price) * 1000) / 10 : 0,
      type: "repayment",
    });
  }
  // Every unit always has a mortgage plan in the form (defaults persist on save).
  if (!plans.some((plan) => plan.kind === "mortgage")) {
    plans.push(emptyMortgagePlan());
  }
  return plans;
}

function schedulePlanToApi(plan: UnitPaymentSchedulePlan | undefined, purchasePrice: number): {
  paymentPlanSummary: string;
  standardPaymentPlan: StandardPaymentPlan | null;
} {
  if (!plan) {
    return { paymentPlanSummary: "", standardPaymentPlan: null };
  }
  const stages: StandardPaymentStage[] = plan.stages.map((s) => ({
    label: s.label,
    percent:
      purchasePrice > 0
        ? Math.round((s.amount / purchasePrice) * 1000) / 10
        : 0,
    trigger: s.dueDate,
  }));
  const standard: StandardPaymentPlan = {
    name: plan.name || "Developer payment schedule",
    stages,
  };
  return {
    paymentPlanSummary:
      plan.summary.trim() || summarizeStandardPlan(standard),
    standardPaymentPlan: standard,
  };
}

function emptyUnitDraft(): UnitDraft {
  return {
    id: createClientId(),
    propertyType: "1-bed",
    bedrooms: 1,
    bathrooms: 1,
    sizeSqft: 0,
    floor: "",
    numberOfUnits: 1,
    images: [],
    pendingImages: [],
    purchasePrice: 0,
    currentValue: 0,
    rentalEstimate: 0,
    serviceCharge: 0,
    groundRent: 0,
    managementFee: 0,
    projectedGrossYield: 0,
    projectedNetYield: 0,
    projectedCapitalGrowth: 0,
    plans: [emptyMortgagePlan()],
  };
}

function unitFromProperty(p: Partial<PropertyUnit>): UnitDraft {
  return {
    id: createClientId(),
    propertyType: p.propertyType ?? "1-bed",
    bedrooms: p.bedrooms ?? 1,
    bathrooms: p.bathrooms ?? 1,
    sizeSqft: p.sizeSqft ?? 0,
    floor: p.floor ?? "",
    numberOfUnits: 1,
    images:
      p.images && p.images.length > 0
        ? p.images
        : p.image
          ? [p.image]
          : [],
    pendingImages: [],
    purchasePrice: p.purchasePrice ?? 0,
    currentValue: p.currentValue ?? 0,
    rentalEstimate: p.rentalEstimate ?? 0,
    serviceCharge: p.serviceCharge ?? 0,
    groundRent: p.groundRent ?? 0,
    managementFee: p.managementFee ?? 0,
    projectedGrossYield: p.projectedGrossYield ?? 0,
    projectedNetYield: p.projectedNetYield ?? 0,
    projectedCapitalGrowth: p.projectedCapitalGrowth ?? 0,
    plans: plansFromProperty(p),
  };
}

function revokePending(images: PendingImage[]) {
  for (const item of images) URL.revokeObjectURL(item.previewUrl);
}

function validatePropertyForm(
  form: Partial<PropertyUnit>,
  primary: UnitDraft,
): string | null {
  if (!form.name?.trim() || form.name.trim().length < 2) {
    return "Property name is required (at least 2 characters).";
  }
  if (!form.reference?.trim()) {
    return "Reference is required.";
  }
  if ((primary.bedrooms ?? 0) < 0 || (primary.bathrooms ?? 0) < 0) {
    return "Bedrooms and bathrooms cannot be negative.";
  }
  if ((primary.numberOfUnits ?? 0) < 1) {
    return "No. of units must be at least 1.";
  }
  if ((primary.purchasePrice ?? 0) < 0 || (primary.currentValue ?? 0) < 0) {
    return "Prices cannot be negative.";
  }
  for (const plan of primary.plans) {
    if (plan.kind === "payment_schedule") {
      if (plan.stages.some((s) => !s.label.trim())) {
        return "Each payment schedule stage needs a label.";
      }
    }
    if (plan.kind === "mortgage") {
      if ((plan.ratePct ?? 0) < 0 || (plan.deposit ?? 0) < 0) {
        return "Mortgage rate and deposit cannot be negative.";
      }
    }
  }
  if (form.paymentPlan) {
    if (!form.paymentPlan.name.trim()) {
      return "Owned payment plan needs a name.";
    }
    if (form.paymentPlan.installments.some((i) => !i.label.trim())) {
      return "Each installment needs a label.";
    }
  }
  return null;
}

const empty: Partial<PropertyUnit> = {
  name: "",
  reference: "",
  status: "draft",
  city: "",
  address: "",
  region: "",
  location: "",
  postcode: "",
  highlights: [],
  amenities: [],
  locationInfo: "",
  paymentPlan: null,
  visibleInExplore: false,
  completionDate: "",
  image: "",
  images: [],
};

const IMAGE_ACCEPT = "image/png,image/jpeg,image/jpg,image/webp,image/gif";
const IMAGE_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function isAllowedImageFile(file: File): boolean {
  if (IMAGE_MIME.has(file.type)) return true;
  // Some browsers leave type empty — fall back to extension.
  if (!file.type && IMAGE_EXT.test(file.name)) return true;
  return false;
}

function PropertyImageThumb({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-muted/30 px-2 text-center">
        <ImageOff className="size-6 text-muted-foreground" aria-hidden />
        <p className="text-xs text-muted-foreground">
          {failed ? "Image unavailable" : "No preview"}
        </p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className="aspect-[4/3] w-full object-cover"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function UnitSubsection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3 rounded-md border border-border/80 bg-muted/10 p-3 sm:p-4">
      <div className="min-w-0 border-b border-border/60 pb-2">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
        {description ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </div>
  );
}

function UnitBlock({
  title,
  subtitle,
  actions,
  children,
  defaultOpen = true,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <div className="overflow-hidden rounded-md border border-border bg-card/40">
      <div className="flex items-start justify-between gap-3 border-b border-border/80 bg-muted/15 px-4 py-3">
        <button
          type="button"
          className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={open}
          aria-controls={contentId}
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
              <h3 className="text-sm font-medium text-foreground">{title}</h3>
              {subtitle ? (
                <p className="text-xs text-muted-foreground">{subtitle}</p>
              ) : null}
            </div>
          </div>
        </button>
        {actions ? (
          <div
            className="shrink-0"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        ) : null}
      </div>
      {open ? (
        <div id={contentId} className="space-y-4 p-4">
          {children}
        </div>
      ) : null}
    </div>
  );
}

function propertyPatchFromDevelopment(
  d: Development,
): Partial<PropertyUnit> {
  const contentImages = d.image ? [d.image] : [];
  return {
    developmentId: d.id,
    city: d.city || "",
    address: d.address || "",
    region: d.region || "",
    location: d.address || "",
    postcode: d.postcode || "",
    locationInfo: d.locationInfo || "",
    highlights: [...(d.highlights ?? [])],
    amenities: [...(d.amenities ?? [])],
    images: contentImages,
    image: contentImages[0] ?? "",
    completionDate: d.completionDate || "",
  };
}

export function PropertyFormPage() {
  const params = useParams<{ id: string }>();
  const isNew = params.id === "new" || !params.id;
  const searchParams =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search)
      : null;
  const investorIdFromQuery = searchParams?.get("investorId") ?? null;
  const developmentIdFromQuery = searchParams?.get("developmentId") ?? null;
  const { can } = useAuth();
  const canEdit = can("edit", "properties") || can("create", "properties");
  const dispatch = useAppDispatch();
  const [, setLocation] = useLocation();
  const [form, setForm] = useState<Partial<PropertyUnit>>({
    ...empty,
    assignedInvestorId: investorIdFromQuery,
    developmentId: isNew ? developmentIdFromQuery : null,
  });
  const [units, setUnits] = useState<UnitDraft[]>([emptyUnitDraft()]);
  const [contentPendingImages, setContentPendingImages] = useState<
    PendingImage[]
  >([]);
  const developmentsState = useAppSelector((s) => s.developments);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const developmentPrefillKey = useRef<string | null>(null);

  useEffect(() => {
    void dispatch(ensureDevelopments())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
      });
    if (!isNew && params.id) {
      setLoading(true);
      setLoadError(null);
      getProperty(params.id)
        .then((p) => {
          if (p) {
            setForm({
              ...p,
              address: p.address || p.location || "",
              region: p.region || "",
              highlights: p.highlights ?? [],
              amenities: p.amenities ?? [],
              locationInfo: p.locationInfo ?? "",
              images:
                p.images?.length > 0
                  ? p.images
                  : p.image
                    ? [p.image]
                    : [],
            });
            setContentPendingImages((prev) => {
              revokePending(prev);
              return [];
            });
            setUnits((prev) => {
              for (const u of prev) revokePending(u.pendingImages);
              return [unitFromProperty(p)];
            });
          } else setLoadError("Property not found.");
        })
        .catch((err) => {
          setLoadError(err instanceof ApiError ? err.message : "Unable to load property.");
        })
        .finally(() => setLoading(false));
    }
  }, [dispatch, isNew, params.id]);

  useEffect(() => {
    if (!isNew || !developmentIdFromQuery) return;
    if (developmentPrefillKey.current === developmentIdFromQuery) return;
    const d = developmentsState.items.find(
      (item) => item.id === developmentIdFromQuery,
    );
    if (!d) return;
    developmentPrefillKey.current = developmentIdFromQuery;
    setContentPendingImages((prev) => {
      revokePending(prev);
      return [];
    });
    setForm((f) => ({
      ...f,
      ...propertyPatchFromDevelopment(d),
      assignedInvestorId: f.assignedInvestorId ?? investorIdFromQuery,
    }));
  }, [
    isNew,
    developmentIdFromQuery,
    developmentsState.items,
    investorIdFromQuery,
  ]);

  const devs = developmentsState.items;

  if (loading) return <LoadingBlock variant="form" />;

  if (loadError && !isNew) {
    return (
      <div className="space-y-4">
        <PageHeader title="Property" description={loadError} />
        <Button variant="outline" onClick={() => setLocation("/properties")}>
          Back to properties
        </Button>
      </div>
    );
  }

  const set = <K extends keyof PropertyUnit>(key: K, value: PropertyUnit[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const applyDevelopment = (developmentId: string | null) => {
    if (!developmentId) {
      setContentPendingImages((prev) => {
        revokePending(prev);
        return [];
      });
      setForm((f) => ({
        ...f,
        developmentId: null,
        city: "",
        address: "",
        region: "",
        location: "",
        postcode: "",
        locationInfo: "",
        highlights: [],
        amenities: [],
        images: [],
        image: "",
        completionDate: "",
      }));
      return;
    }
    const d = devs.find((x) => x.id === developmentId);
    if (!d) {
      set("developmentId", developmentId);
      return;
    }
    setContentPendingImages((prev) => {
      revokePending(prev);
      return [];
    });
    setForm((f) => ({
      ...f,
      ...propertyPatchFromDevelopment(d),
    }));
  };

  const patchUnit = (unitId: string, patch: Partial<UnitDraft>) => {
    setUnits((prev) =>
      prev.map((u) => (u.id === unitId ? { ...u, ...patch } : u)),
    );
  };

  const updateUnit = (
    unitId: string,
    updater: (unit: UnitDraft) => UnitDraft,
  ) => {
    setUnits((prev) => prev.map((u) => (u.id === unitId ? updater(u) : u)));
  };

  const addUnit = () => {
    setUnits((prev) => [...prev, emptyUnitDraft()]);
  };

  const removeUnit = (unitId: string) => {
    setUnits((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((u) => u.id === unitId);
      if (target) revokePending(target.pendingImages);
      return prev.filter((u) => u.id !== unitId);
    });
  };

  const updateUnitPlan = (
    unitId: string,
    planId: string,
    patch: Partial<UnitMortgagePlan> | Partial<UnitPaymentSchedulePlan>,
  ) => {
    updateUnit(unitId, (u) => ({
      ...u,
      plans: u.plans.map((plan) =>
        plan.id === planId ? ({ ...plan, ...patch } as UnitPlan) : plan,
      ),
    }));
  };

  const addUnitPlan = (unitId: string, kind: UnitPlanKind) => {
    updateUnit(unitId, (u) => ({
      ...u,
      plans: [
        ...u.plans,
        kind === "mortgage" ? emptyMortgagePlan() : emptyPaymentSchedulePlan(),
      ],
    }));
  };

  const removeUnitPlan = (unitId: string, planId: string) => {
    updateUnit(unitId, (u) => {
      const next = u.plans.filter((p) => p.id !== planId);
      // Keep a default mortgage plan so it always persists on save.
      if (!next.some((p) => p.kind === "mortgage")) {
        return { ...u, plans: [...next, emptyMortgagePlan()] };
      }
      return { ...u, plans: next };
    });
  };

  return (
    <div>
      <PageHeader
        title={isNew ? "Add property" : form.name || "Edit property"}
        description="Property identity and location at the top; inventory units carry specs, media, financials, and payment plans."
        breadcrumbs={[
          { label: "Properties", href: "/properties" },
          { label: isNew ? "New" : form.reference || "Edit" },
        ]}
        actions={
          form.id ? (
            <Button variant="outline" asChild>
              <a href={`https://invest.josephmews.com/explore/${form.id}`} target="_blank" rel="noreferrer">
                Preview investor page
              </a>
            </Button>
          ) : undefined
        }
      />

      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canEdit) return;
          const primary = units[0];
          if (!primary) {
            toast.error("Add at least one unit.");
            return;
          }
          const validationError = validatePropertyForm(form, primary);
          if (validationError) {
            toast.error(validationError);
            return;
          }
          if (units.length > 1) {
            toast.message(
              "Saving the first unit only. Additional units stay local until multi-unit API is wired.",
            );
          }
          setSaving(true);
          try {
            const contentKeep = (form.images ?? []).filter(
              (u) => u && !u.startsWith("blob:"),
            );
            const unitKeep = (primary.images ?? []).filter(
              (u) => u && !u.startsWith("blob:"),
            );
            const useContentGallery =
              contentKeep.length > 0 || contentPendingImages.length > 0;
            const existingKeep = useContentGallery ? contentKeep : unitKeep;
            const imageFiles = useContentGallery
              ? contentPendingImages.map((p) => p.file)
              : primary.pendingImages.map((p) => p.file);
            const saved = await saveProperty({
              ...form,
              id: isNew ? form.id : (form.id ?? params.id),
              name: form.name!.trim(),
              reference: form.reference?.trim() || form.name!.trim(),
              assignedInvestorId: form.assignedInvestorId ?? investorIdFromQuery,
              address: form.address ?? "",
              region: form.region ?? "",
              location: form.address || form.location || "",
              city: form.city ?? "",
              postcode: form.postcode ?? "",
              locationInfo: form.locationInfo ?? "",
              highlights: form.highlights ?? [],
              amenities: form.amenities ?? [],
              propertyType: primary.propertyType,
              bedrooms: primary.bedrooms,
              bathrooms: primary.bathrooms,
              sizeSqft: primary.sizeSqft,
              floor: primary.floor,
              purchasePrice: primary.purchasePrice,
              currentValue: primary.currentValue,
              rentalEstimate: primary.rentalEstimate,
              serviceCharge: primary.serviceCharge,
              groundRent: primary.groundRent,
              managementFee: primary.managementFee,
              projectedGrossYield: primary.projectedGrossYield,
              projectedNetYield: primary.projectedNetYield,
              projectedCapitalGrowth: primary.projectedCapitalGrowth,
              ...schedulePlanToApi(
                primary.plans.find(
                  (p): p is UnitPaymentSchedulePlan =>
                    p.kind === "payment_schedule",
                ),
                primary.purchasePrice ?? 0,
              ),
              paymentPlan: form.paymentPlan ?? null,
              monthlyMortgage:
                primary.plans.find(
                  (p): p is UnitMortgagePlan => p.kind === "mortgage",
                )?.monthlyPayment ?? form.monthlyMortgage ?? 0,
              loanBalance:
                primary.plans.find(
                  (p): p is UnitMortgagePlan => p.kind === "mortgage",
                )?.loanAmount ?? form.loanBalance ?? 0,
              imageFiles,
              existingImages: existingKeep,
              image: existingKeep[0] ?? "",
              images: existingKeep,
              equity: (() => {
                const loan =
                  primary.plans.find(
                    (p): p is UnitMortgagePlan => p.kind === "mortgage",
                  )?.loanAmount ?? form.loanBalance ?? 0;
                return Math.max(0, (primary.currentValue ?? 0) - loan);
              })(),
            });
            setContentPendingImages((prev) => {
              revokePending(prev);
              return [];
            });
            setUnits((prev) => {
              for (const u of prev) revokePending(u.pendingImages);
              return [unitFromProperty(saved)];
            });
            // Trust save response — upsert Redux; no follow-up GET spam.
            const next = {
              ...saved,
              address: saved.address || saved.location || "",
              region: saved.region || "",
              highlights: saved.highlights ?? [],
              amenities: saved.amenities ?? [],
              locationInfo: saved.locationInfo ?? "",
              images:
                saved.images?.length > 0
                  ? saved.images
                  : saved.image
                    ? [saved.image]
                    : [],
              image: saved.images?.[0] ?? saved.image ?? "",
            };
            setForm(next);
            dispatch(upsertProperty(next));
            if (isNew && (investorIdFromQuery || form.assignedInvestorId)) {
              const investorId = (investorIdFromQuery || form.assignedInvestorId)!;
              try {
                await assignPropertyToInvestor(investorId, next.id);
                const assigned = { ...next, assignedInvestorId: investorId };
                setForm(assigned);
                dispatch(upsertProperty(assigned));
                dispatch(invalidateInvestors());
              } catch {
                /* already assigned via property field */
              }
              toast.success("Property created and assigned to investor");
              setLocation(`/investors/${investorId}?tab=portfolio`);
            } else {
              toast.success(isNew ? "Property created" : "Property updated");
              if (isNew || String(params.id) !== String(next.id)) {
                setLocation(`/properties/${next.id}`);
              }
            }
          } catch (err) {
            toast.error(
              err instanceof ApiError ? err.message : "Unable to save property.",
            );
          } finally {
            setSaving(false);
          }
        }}
      >
        <FormSection title="Identity" collapsible={false}>
          <Field label="Name">
            <Input
              required
              disabled={!canEdit}
              value={form.name ?? ""}
              onChange={(e) => set("name", e.target.value)}
            />
          </Field>
          <Field label="Reference">
            <Input
              disabled={!canEdit}
              value={form.reference ?? ""}
              onChange={(e) => set("reference", e.target.value)}
            />
          </Field>
          <Field label="Development">
            <Select
              value={form.developmentId ?? "none"}
              onValueChange={(v) =>
                applyDevelopment(v === "none" ? null : v)
              }
              disabled={!canEdit}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {devs.map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Status">
            <Select
              value={form.status ?? "draft"}
              onValueChange={(v) => set("status", v as PropertyStatus)}
              disabled={!canEdit}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["draft", "coming_soon", "available", "reserved", "sold", "completed", "archived", "tenanted", "in_build", "vacant"].map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Completion date">
            <DatePicker
              disabled={!canEdit}
              value={form.completionDate}
              onChange={(v) => set("completionDate", v)}
              placeholder="Select completion date"
            />
          </Field>
        </FormSection>

        <FormSection
          title="Location"
          collapsible={false}
          description={
            form.developmentId
              ? "Filled from the selected development. Choose None to clear and enter details manually."
              : "Enter location details manually, or select a development to fill these automatically."
          }
        >
          <Field label="City">
            <Input
              disabled={!canEdit}
              value={form.city ?? ""}
              onChange={(e) => set("city", e.target.value)}
            />
          </Field>
          <Field label="Address">
            <Input
              disabled={!canEdit}
              value={form.address ?? ""}
              onChange={(e) => {
                const address = e.target.value;
                setForm((f) => ({ ...f, address, location: address }));
              }}
            />
          </Field>
          <Field label="Postcode">
            <Input
              disabled={!canEdit}
              value={form.postcode ?? ""}
              onChange={(e) => set("postcode", e.target.value)}
            />
          </Field>
          <Field label="Region">
            <Input
              disabled={!canEdit}
              value={form.region ?? ""}
              onChange={(e) => set("region", e.target.value)}
            />
          </Field>
        </FormSection>

        <FormSection
          title="Content"
          collapsible={false}
          description="Copied from the selected development. Edit to override, or choose None to hide this block."
        >
          <div className="space-y-2 md:col-span-2">
            <Label>Highlights (comma-separated)</Label>
            <Textarea
              disabled={!canEdit}
              value={(form.highlights ?? []).join(", ")}
              onChange={(e) =>
                set(
                  "highlights",
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                )
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Amenities (comma-separated)</Label>
            <Textarea
              disabled={!canEdit}
              value={(form.amenities ?? []).join(", ")}
              onChange={(e) =>
                set(
                  "amenities",
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                )
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label>Location</Label>
            <Textarea
              disabled={!canEdit}
              value={form.locationInfo ?? ""}
              onChange={(e) => set("locationInfo", e.target.value)}
            />
          </div>
          <div className="md:col-span-2 space-y-4">
            {(() => {
              const gallery = [
                ...(form.images ?? []).map((url) => ({
                  key: `ex-${url}`,
                  url,
                  kind: "existing" as const,
                })),
                ...contentPendingImages.map((p) => ({
                  key: p.id,
                  url: p.previewUrl,
                  kind: "pending" as const,
                  id: p.id,
                })),
              ];
              if (gallery.length === 0) {
                return (
                  <div className="flex h-40 items-center justify-center rounded-md border border-dashed border-border bg-card/20 text-sm text-muted-foreground">
                    No images selected
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {gallery.map((item) => (
                    <div
                      key={item.key}
                      className="group relative overflow-hidden rounded-md border border-border bg-card/40"
                    >
                      <PropertyImageThumb
                        src={item.url}
                        alt={form.name || "Property"}
                      />
                      {canEdit && (
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="absolute right-2 top-2 size-8 bg-background/90"
                          aria-label="Remove image"
                          onClick={() => {
                            if (item.kind === "existing") {
                              const next = (form.images ?? []).filter(
                                (u) => u !== item.url,
                              );
                              setForm((f) => ({
                                ...f,
                                images: next,
                                image: next[0] ?? "",
                              }));
                              toast.message("Image removed");
                              return;
                            }
                            setContentPendingImages((prev) => {
                              const target = prev.find((p) => p.id === item.id);
                              if (target) URL.revokeObjectURL(target.previewUrl);
                              return prev.filter((p) => p.id !== item.id);
                            });
                            toast.message("Image removed");
                          }}
                        >
                          <X className="size-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="space-y-2">
              <Label htmlFor="property-content-image-upload">Images</Label>
              <Input
                id="property-content-image-upload"
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                disabled={!canEdit}
                onChange={(e) => {
                  const list = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (!list.length) return;

                  const accepted: PendingImage[] = [];
                  let rejected = 0;
                  let oversized = 0;

                  for (const file of list) {
                    if (!isAllowedImageFile(file)) {
                      rejected += 1;
                      continue;
                    }
                    if (file.size > MAX_IMAGE_BYTES) {
                      oversized += 1;
                      continue;
                    }
                    accepted.push({
                      id: createClientId(),
                      file,
                      previewUrl: URL.createObjectURL(file),
                    });
                  }

                  if (rejected) {
                    toast.error(
                      "Only image files are allowed (PNG, JPG, WEBP, GIF).",
                    );
                  }
                  if (oversized) {
                    toast.error("Each image must be under 5 MB.");
                  }
                  if (accepted.length) {
                    setContentPendingImages((prev) => [...prev, ...accepted]);
                    toast.success(
                      accepted.length === 1
                        ? "Image ready to upload"
                        : `${accepted.length} images ready to upload`,
                    );
                  }
                }}
              />
            </div>
          </div>
        </FormSection>

        <FormSection
          title="Units"
          collapsible={false}
          description="Each unit has its own specs, images, financials, and payment plans (mortgage and/or developer schedule). Save currently persists the first unit only."
          actions={
            canEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={addUnit}>
                Add New
              </Button>
            ) : undefined
          }
        >
          <div className="md:col-span-2 space-y-4">
            {units.map((unit, index) => {
              const unitPrice = unit.purchasePrice ?? 0;
              const gallery = [
                ...unit.images.map((url) => ({
                  key: `ex-${url}`,
                  url,
                  kind: "existing" as const,
                })),
                ...unit.pendingImages.map((p) => ({
                  key: p.id,
                  url: p.previewUrl,
                  kind: "pending" as const,
                  id: p.id,
                })),
              ];

              return (
                <UnitBlock
                  key={unit.id}
                  title={`Unit ${index + 1}`}
                  subtitle={
                    index === 0
                      ? "Primary unit — saved with this property"
                      : "Draft only until multi-unit save is available"
                  }
                  actions={
                    canEdit && units.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => removeUnit(unit.id)}
                      >
                        Remove
                      </Button>
                    ) : undefined
                  }
                >
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <Field label="Type">
                      <Input
                        disabled={!canEdit}
                        value={unit.propertyType}
                        onChange={(e) =>
                          patchUnit(unit.id, { propertyType: e.target.value })
                        }
                      />
                    </Field>
                    <Field label="Bedrooms">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.bedrooms}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            bedrooms: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Bathrooms">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.bathrooms}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            bathrooms: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Size (sqft)">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.sizeSqft}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            sizeSqft: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Floor">
                      <Input
                        disabled={!canEdit}
                        value={unit.floor}
                        onChange={(e) =>
                          patchUnit(unit.id, { floor: e.target.value })
                        }
                      />
                    </Field>
                    <Field label="No. of units">
                      <Input
                        type="number"
                        min={1}
                        disabled={!canEdit}
                        value={unit.numberOfUnits}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            numberOfUnits: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                  </div>

                  <UnitSubsection
                    title="Images"
                    description="Upload one or more unit images (PNG, JPG, WEBP, GIF — max 5 MB each)."
                  >
                    <div className="md:col-span-2 space-y-4">
                      {gallery.length === 0 ? (
                        <div className="flex h-40 items-center justify-center rounded-md border border-dashed border-border bg-card/20 text-sm text-muted-foreground">
                          No images selected
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                          {gallery.map((item) => (
                            <div
                              key={item.key}
                              className="group relative overflow-hidden rounded-md border border-border bg-card/40"
                            >
                              <PropertyImageThumb
                                src={item.url}
                                alt={`${form.name || "Property"} unit ${index + 1}`}
                              />
                              {canEdit && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  className="absolute right-2 top-2 size-8 bg-background/90"
                                  aria-label="Remove image"
                                  onClick={() => {
                                    if (item.kind === "existing") {
                                      const next = unit.images.filter(
                                        (u) => u !== item.url,
                                      );
                                      patchUnit(unit.id, { images: next });
                                      toast.message("Image removed");
                                      return;
                                    }
                                    updateUnit(unit.id, (u) => {
                                      const target = u.pendingImages.find(
                                        (p) => p.id === item.id,
                                      );
                                      if (target) {
                                        URL.revokeObjectURL(target.previewUrl);
                                      }
                                      return {
                                        ...u,
                                        pendingImages: u.pendingImages.filter(
                                          (p) => p.id !== item.id,
                                        ),
                                      };
                                    });
                                    toast.message("Image removed");
                                  }}
                                >
                                  <X className="size-4" />
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label htmlFor={`unit-image-upload-${unit.id}`}>
                          Upload images
                        </Label>
                        <Input
                          id={`unit-image-upload-${unit.id}`}
                          type="file"
                          accept={IMAGE_ACCEPT}
                          multiple
                          disabled={!canEdit}
                          onChange={(e) => {
                            const list = Array.from(e.target.files ?? []);
                            e.target.value = "";
                            if (!list.length) return;

                            const accepted: PendingImage[] = [];
                            let rejected = 0;
                            let oversized = 0;

                            for (const file of list) {
                              if (!isAllowedImageFile(file)) {
                                rejected += 1;
                                continue;
                              }
                              if (file.size > MAX_IMAGE_BYTES) {
                                oversized += 1;
                                continue;
                              }
                              accepted.push({
                                id: createClientId(),
                                file,
                                previewUrl: URL.createObjectURL(file),
                              });
                            }

                            if (rejected) {
                              toast.error(
                                "Only image files are allowed (PNG, JPG, WEBP, GIF).",
                              );
                            }
                            if (oversized) {
                              toast.error("Each image must be under 5 MB.");
                            }
                            if (accepted.length) {
                              updateUnit(unit.id, (u) => ({
                                ...u,
                                pendingImages: [
                                  ...u.pendingImages,
                                  ...accepted,
                                ],
                              }));
                              toast.success(
                                accepted.length === 1
                                  ? "Image ready to upload"
                                  : `${accepted.length} images ready to upload`,
                              );
                            }
                          }}
                        />
                      </div>
                    </div>
                  </UnitSubsection>

                  <UnitSubsection title="Financials">
                    <Field label="Purchase price">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.purchasePrice}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            purchasePrice: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Current value">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.currentValue}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            currentValue: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Rental estimate (monthly)">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.rentalEstimate}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            rentalEstimate: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Service charge">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.serviceCharge}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            serviceCharge: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Ground rent">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.groundRent}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            groundRent: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Management fee">
                      <Input
                        type="number"
                        disabled={!canEdit}
                        value={unit.managementFee}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            managementFee: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Gross yield %">
                      <Input
                        type="number"
                        step="0.1"
                        disabled={!canEdit}
                        value={unit.projectedGrossYield}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            projectedGrossYield: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Capital growth %">
                      <Input
                        type="number"
                        step="0.1"
                        disabled={!canEdit}
                        value={unit.projectedCapitalGrowth}
                        onChange={(e) =>
                          patchUnit(unit.id, {
                            projectedCapitalGrowth: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                  </UnitSubsection>

                  <UnitSubsection
                    title="Payment plans"
                    description="Add a mortgage plan and/or a developer payment schedule for this unit."
                  >
                    <div className="md:col-span-2 space-y-4">
                      <div className="flex flex-wrap gap-2">
                        {canEdit && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                addUnitPlan(unit.id, "payment_schedule")
                              }
                            >
                              <Plus className="size-4" />
                              Add payment schedule
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => addUnitPlan(unit.id, "mortgage")}
                            >
                              <Plus className="size-4" />
                              Add mortgage plan
                            </Button>
                          </>
                        )}
                      </div>

                      {unit.plans.length === 0 && (
                        <p className="text-xs text-muted-foreground">
                          No plans yet. Add a developer payment schedule and/or a mortgage plan.
                        </p>
                      )}

                      {unit.plans.map((plan) => (
                        <div
                          key={plan.id}
                          className="space-y-4 rounded-md border border-border bg-background/50 p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium">
                                {plan.kind === "mortgage"
                                  ? "Mortgage plan"
                                  : "Payment schedule"}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {plan.kind === "mortgage"
                                  ? "Rate, deposit, monthly payment, and loan terms."
                                  : "Developer staged cash requirements (Payment Stage · Amount · Due Date)."}
                              </p>
                            </div>
                            {canEdit && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  removeUnitPlan(unit.id, plan.id)
                                }
                              >
                                Remove
                              </Button>
                            )}
                          </div>

                          {plan.kind === "mortgage" ? (
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              <Field label="Plan name">
                                <Input
                                  disabled={!canEdit}
                                  value={plan.name}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      name: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Type">
                                <div
                                  role="group"
                                  aria-label="Mortgage type"
                                  className="grid grid-cols-2 gap-1 rounded-md border border-border bg-input/20 p-1"
                                >
                                  {(
                                    [
                                      ["repayment", "Repayment"],
                                      ["interest_only", "Interest only"],
                                    ] as const
                                  ).map(([value, label]) => {
                                    const selected = plan.type === value;
                                    return (
                                      <button
                                        key={value}
                                        type="button"
                                        disabled={!canEdit}
                                        aria-pressed={selected}
                                        className={cn(
                                          "h-8 rounded-sm px-2 text-sm transition-colors outline-none",
                                          "focus-visible:ring-2 focus-visible:ring-ring",
                                          "disabled:cursor-not-allowed disabled:opacity-50",
                                          selected
                                            ? "bg-primary text-primary-foreground font-medium"
                                            : "bg-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                                        )}
                                        onClick={() =>
                                          updateUnitPlan(unit.id, plan.id, {
                                            type: value,
                                          })
                                        }
                                      >
                                        {label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </Field>
                              <Field label="Deposit (GBP)">
                                <Input
                                  type="number"
                                  disabled={!canEdit}
                                  value={plan.deposit}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      deposit: Number(e.target.value),
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Loan amount (GBP)">
                                <Input
                                  type="number"
                                  disabled={!canEdit}
                                  value={plan.loanAmount}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      loanAmount: Number(e.target.value),
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Interest rate %">
                                <Input
                                  type="number"
                                  step="0.01"
                                  disabled={!canEdit}
                                  value={plan.ratePct}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      ratePct: Number(e.target.value),
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Monthly payment (GBP)">
                                <Input
                                  type="number"
                                  disabled={!canEdit}
                                  value={plan.monthlyPayment}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      monthlyPayment: Number(e.target.value),
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Term (years)">
                                <Input
                                  type="number"
                                  disabled={!canEdit}
                                  value={plan.termYears}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      termYears: Number(e.target.value),
                                    })
                                  }
                                />
                              </Field>
                              <Field label="LTV %">
                                <Input
                                  type="number"
                                  step="0.1"
                                  disabled={!canEdit}
                                  value={plan.ltvPct}
                                  onChange={(e) =>
                                    updateUnitPlan(unit.id, plan.id, {
                                      ltvPct: Number(e.target.value),
                                    })
                                  }
                                />
                              </Field>
                            </div>
                          ) : (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                <Field label="Plan name">
                                  <Input
                                    disabled={!canEdit}
                                    value={plan.name}
                                    onChange={(e) =>
                                      updateUnitPlan(unit.id, plan.id, {
                                        name: e.target.value,
                                      })
                                    }
                                  />
                                </Field>
                                <Field label="Payment plan summary">
                                  <Input
                                    disabled={!canEdit}
                                    value={plan.summary}
                                    onChange={(e) =>
                                      updateUnitPlan(unit.id, plan.id, {
                                        summary: e.target.value,
                                      })
                                    }
                                    placeholder="e.g. 20% deposit · 80% on completion"
                                  />
                                </Field>
                              </div>

                              <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <Label>Payment Schedule</Label>
                                    {canEdit && (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                          updateUnitPlan(unit.id, plan.id, {
                                            stages: [
                                              ...plan.stages,
                                              emptyScheduleStage(),
                                            ],
                                          })
                                        }
                                      >
                                        Add stage
                                      </Button>
                                    )}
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
                                          {canEdit ? (
                                            <TableHead className="w-20" />
                                          ) : null}
                                        </TableRow>
                                      </TableHeader>
                                      <TableBody>
                                        {plan.stages.length === 0 ? (
                                          <TableRow>
                                            <TableCell
                                              colSpan={canEdit ? 4 : 3}
                                              className="text-muted-foreground"
                                            >
                                              No stages yet.
                                            </TableCell>
                                          </TableRow>
                                        ) : (
                                          plan.stages.map((stage, stageIndex) => (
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
                                                  disabled={!canEdit}
                                                  value={stage.label}
                                                  placeholder="e.g. Reservation Fee"
                                                  onChange={(e) =>
                                                    updateUnitPlan(
                                                      unit.id,
                                                      plan.id,
                                                      {
                                                        stages: plan.stages.map(
                                                          (s) =>
                                                            s.id === stage.id
                                                              ? {
                                                                  ...s,
                                                                  label:
                                                                    e.target
                                                                      .value,
                                                                }
                                                              : s,
                                                        ),
                                                      },
                                                    )
                                                  }
                                                />
                                              </TableCell>
                                              <TableCell>
                                                <Input
                                                  type="number"
                                                  className="text-right tabular-nums"
                                                  disabled={!canEdit}
                                                  value={stage.amount}
                                                  onChange={(e) =>
                                                    updateUnitPlan(
                                                      unit.id,
                                                      plan.id,
                                                      {
                                                        stages: plan.stages.map(
                                                          (s) =>
                                                            s.id === stage.id
                                                              ? {
                                                                  ...s,
                                                                  amount:
                                                                    Number(
                                                                      e.target
                                                                        .value,
                                                                    ),
                                                                }
                                                              : s,
                                                        ),
                                                      },
                                                    )
                                                  }
                                                />
                                              </TableCell>
                                              <TableCell>
                                                <Input
                                                  disabled={!canEdit}
                                                  value={stage.dueDate}
                                                  placeholder="Now / On exchange / On completion"
                                                  onChange={(e) =>
                                                    updateUnitPlan(
                                                      unit.id,
                                                      plan.id,
                                                      {
                                                        stages: plan.stages.map(
                                                          (s) =>
                                                            s.id === stage.id
                                                              ? {
                                                                  ...s,
                                                                  dueDate:
                                                                    e.target
                                                                      .value,
                                                                }
                                                              : s,
                                                        ),
                                                      },
                                                    )
                                                  }
                                                />
                                              </TableCell>
                                              {canEdit ? (
                                                <TableCell className="text-right">
                                                  <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() =>
                                                      updateUnitPlan(
                                                        unit.id,
                                                        plan.id,
                                                        {
                                                          stages:
                                                            plan.stages.filter(
                                                              (s) =>
                                                                s.id !==
                                                                stage.id,
                                                            ),
                                                        },
                                                      )
                                                    }
                                                  >
                                                    Remove
                                                  </Button>
                                                </TableCell>
                                              ) : null}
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
                                              plan.stages.reduce(
                                                (sum, s) =>
                                                  sum + (Number(s.amount) || 0),
                                                0,
                                              ),
                                            )}
                                          </TableCell>
                                          <TableCell />
                                          {canEdit ? <TableCell /> : null}
                                        </TableRow>
                                      </TableFooter>
                                    </Table>
                                  </div>
                                  {unitPrice > 0 && (
                                    <p className="text-xs text-muted-foreground">
                                      Amounts are cash figures for this unit
                                      (purchase price{" "}
                                      {formatCurrency(unitPrice)}). On save,
                                      stages map to the marketplace plan using
                                      percent of purchase price.
                                    </p>
                                  )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </UnitSubsection>
                </UnitBlock>
              );
            })}
          </div>
        </FormSection>

        <FormSection title="Visibility" collapsible={false}>
          <div className="flex items-center gap-3 md:col-span-2">
            <Switch
              checked={!!form.visibleInExplore}
              disabled={!canEdit}
              onCheckedChange={(v) => set("visibleInExplore", v)}
              id="visible"
            />
            <Label htmlFor="visible">Visible in Explore</Label>
          </div>
        </FormSection>

        {canEdit && (
          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save property"}</Button>
            <Button type="button" variant="outline" onClick={() => setLocation("/properties")}>Cancel</Button>
          </div>
        )}
      </form>
    </div>
  );
}
