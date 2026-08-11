import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { FormSection } from "@/components/admin/FormSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatDateTime } from "@/lib/format";
import type { Assumption, AssumptionVersion } from "@/models";
import { listAssumptionVersions, updateAssumption } from "@/services/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import {
  ensureAssumptions,
  invalidateAssumptions,
  upsertAssumption,
} from "@/store/slices/assumptionsSlice";

export function AssumptionsPage() {
  const { can } = useAuth();
  const canEdit = can("manage_assumptions", "assumptions");
  const dispatch = useAppDispatch();
  const assumptionsState = useAppSelector((s) => s.assumptions);
  const [versions, setVersions] = useState<AssumptionVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [selected, setSelected] = useState<Assumption | null>(null);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void dispatch(ensureAssumptions())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(
          typeof err === "string" ? err : "Unable to load assumptions.",
        );
      });
  }, [dispatch, assumptionsState.invalidated]);

  const rows = assumptionsState.items;

  const loadVersions = async (assumptionId: string) => {
    setVersionsLoading(true);
    try {
      const items = await listAssumptionVersions(assumptionId);
      setVersions(items);
    } catch (err) {
      setVersions([]);
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Unable to load version history.",
      );
    } finally {
      setVersionsLoading(false);
    }
  };

  const openEditor = (row: Assumption) => {
    setSelected(row);
    setValue(String(row.value));
    setNote("");
    void loadVersions(row.id);
  };

  const columns: Column<Assumption>[] = [
    { key: "label", header: "Assumption", cell: (r) => r.label },
    {
      key: "value",
      header: "Value",
      cell: (r) => `${r.value} ${r.unit}`,
      className: "tabular-nums",
    },
    {
      key: "scope",
      header: "Scope",
      cell: (r) => <StatusBadge value={r.scope} />,
    },
    {
      key: "ref",
      header: "Scope ref",
      cell: (r) => r.scopeRefId ?? "—",
      mobileHidden: true,
    },
    {
      key: "draft",
      header: "Status",
      cell: (r) =>
        r.isDraftPlaceholder ? (
          <StatusBadge value="draft_placeholder" />
        ) : (
          <StatusBadge value="configured" />
        ),
    },
    {
      key: "updated",
      header: "Updated",
      cell: (r) => formatDateTime(r.updatedAt),
      mobileHidden: true,
    },
    {
      key: "by",
      header: "By",
      cell: (r) => r.updatedBy || "—",
      mobileHidden: true,
    },
  ];

  const loading =
    (assumptionsState.status === "loading" ||
      assumptionsState.status === "idle") &&
    assumptionsState.items.length === 0;

  if (loading) return <LoadingBlock variant="table" />;

  if (
    assumptionsState.status === "failed" &&
    assumptionsState.items.length === 0
  ) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Calculations & Assumptions"
          description="Editable configuration used by the calculator and projections."
        />
        <div className="rounded-md border border-error/40 bg-error/10 px-4 py-6 text-sm text-error">
          {assumptionsState.error ?? "Unable to load assumptions."}
          <div className="mt-3">
            <Button
              variant="outline"
              onClick={() => void dispatch(ensureAssumptions({ force: true }))}
            >
              Retry
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Calculations & Assumptions"
        description="Editable configuration used by the calculator and projections. Placeholders are labelled — no new finance logic invented."
      />
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        onRowClick={(r) => openEditor(r)}
        pageSize={12}
        emptyTitle="No assumptions"
        emptyDescription="Assumptions from the API will appear here."
      />

      {selected && (
        <div className="mt-6 space-y-4">
          <FormSection
            title={`Edit: ${selected.label}`}
            description={selected.description}
          >
            <div className="space-y-2">
              <Label htmlFor="assumption-value">Value ({selected.unit})</Label>
              <Input
                id="assumption-value"
                type="number"
                step="0.01"
                disabled={!canEdit || saving}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="assumption-note">Change note</Label>
              <Input
                id="assumption-note"
                disabled={!canEdit || saving}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reason for change"
              />
            </div>
            <div className="md:col-span-2 text-xs text-muted-foreground">
              Source: {selected.sourceNote || "—"} · Effective{" "}
              {selected.effectiveDate || "—"}
              {selected.isDraftPlaceholder &&
                " · Draft placeholder — not yet used in live calculator math"}
            </div>
            {canEdit && (
              <div className="md:col-span-2">
                <Button
                  disabled={saving}
                  onClick={async () => {
                    const nextValue = Number(value);
                    if (!Number.isFinite(nextValue)) {
                      toast.error("Enter a valid number.");
                      return;
                    }
                    setSaving(true);
                    try {
                      const updated = await updateAssumption(
                        selected.id,
                        nextValue,
                        note.trim() || "Updated via admin",
                        {
                          sourceNote: selected.sourceNote || undefined,
                          effectiveDate: selected.effectiveDate || undefined,
                        },
                      );
                      const merged: Assumption = {
                        ...selected,
                        ...updated,
                        id: selected.id,
                        value: updated.value ?? nextValue,
                        label: updated.label || selected.label,
                        unit: updated.unit || selected.unit,
                      };
                      dispatch(upsertAssumption(merged));
                      dispatch(invalidateAssumptions());
                      try {
                        await dispatch(
                          ensureAssumptions({ force: true }),
                        ).unwrap();
                      } catch (err: unknown) {
                        if (!isThunkConditionError(err)) {
                          /* keep upsert */
                        }
                      }
                      dispatch(upsertAssumption(merged));
                      setSelected(merged);
                      setNote("");
                      toast.success(
                        "Assumption updated — recorded in audit & version history",
                      );
                      void loadVersions(selected.id);
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError
                          ? err.message
                          : "Unable to update assumption.",
                      );
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  {saving ? "Saving…" : "Save assumption"}
                </Button>
              </div>
            )}
          </FormSection>

          <div>
            <h3 className="mb-2 text-sm font-medium">Version history</h3>
            {versionsLoading ? (
              <LoadingBlock variant="table" />
            ) : (
              <DataTable
                columns={[
                  {
                    key: "prev",
                    header: "Previous",
                    cell: (r) => r.previousValue,
                  },
                  { key: "next", header: "New", cell: (r) => r.newValue },
                  {
                    key: "by",
                    header: "Changed by",
                    cell: (r) => r.changedBy || "—",
                  },
                  {
                    key: "at",
                    header: "When",
                    cell: (r) => formatDateTime(r.changedAt),
                  },
                  {
                    key: "note",
                    header: "Note",
                    cell: (r) => r.note || "—",
                  },
                ]}
                rows={versions}
                rowKey={(r) => r.id || `${r.changedAt}-${r.newValue}`}
                emptyTitle="No versions yet"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
