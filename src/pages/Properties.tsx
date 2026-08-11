import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { PageHeader } from "@/components/admin/PageHeader";
import { FilterBar } from "@/components/admin/FilterBar";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatCurrency } from "@/lib/format";
import type { PropertyUnit } from "@/models";
import {
  archiveProperty,
  duplicateProperty,
  publishProperty,
  unarchiveProperty,
  unpublishProperty,
} from "@/services/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import {
  ensureProperties,
  invalidateProperties,
  upsertProperty,
} from "@/store/slices/propertiesSlice";
import { ensureDevelopments } from "@/store/slices/developmentsSlice";

export function PropertiesPage() {
  const { can } = useAuth();
  const canPublish = can("publish", "properties");
  const dispatch = useAppDispatch();
  const [, setLocation] = useLocation();
  const propertiesState = useAppSelector((s) => s.properties);
  const developmentsState = useAppSelector((s) => s.developments);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const applyPropertyUpdate = async (saved: PropertyUnit) => {
    dispatch(upsertProperty(saved));
    dispatch(invalidateProperties());
    try {
      await dispatch(ensureProperties({ force: true })).unwrap();
    } catch (err: unknown) {
      if (!isThunkConditionError(err)) {
        /* list refresh failed; upsert still holds the action result */
      }
    }
    dispatch(upsertProperty(saved));
  };

  useEffect(() => {
    void dispatch(ensureProperties({ force: propertiesState.invalidated }))
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(typeof err === "string" ? err : "Unable to load properties.");
      });
    void dispatch(ensureDevelopments())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
      });
  }, [dispatch, propertiesState.invalidated]);

  const rows = propertiesState.items;
  const devs = developmentsState.items;
  const devsLoading =
    developmentsState.status === "loading" && developmentsState.items.length === 0;

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const columns: Column<PropertyUnit>[] = [
    { key: "name", header: "Property", cell: (r) => <span className="font-medium">{r.name}</span> },
    {
      key: "ref",
      header: "Reference",
      cell: (r) => <span className="font-mono text-xs">{r.reference}</span>,
      mobileHidden: true,
    },
    {
      key: "dev",
      header: "Development",
      cell: (r) => devs.find((d) => d.id === r.developmentId)?.name ?? "—",
      mobileHidden: true,
    },
    { key: "type", header: "Type", cell: (r) => r.propertyType, mobileHidden: true },
    {
      key: "price",
      header: "Purchase",
      cell: (r) => formatCurrency(r.purchasePrice),
      className: "tabular-nums",
    },
    { key: "status", header: "Status", cell: (r) => <StatusBadge value={r.status} /> },
    {
      key: "visibility",
      header: "Explore",
      cell: (r) => (r.visibleInExplore ? "Visible" : "Hidden"),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) =>
        canPublish ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="outline"
                className="min-h-10 w-full gap-2 sm:min-h-8 sm:w-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="size-4" />
                Actions
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              side="bottom"
              sideOffset={6}
              className="w-44 bg-background"
            >
              {r.visibleInExplore ? (
                <DropdownMenuItem
                  disabled={actionBusyId === r.id}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setActionBusyId(r.id);
                    try {
                      const saved = await unpublishProperty(r.id);
                      await applyPropertyUpdate(saved);
                      toast.success("Unpublished from Explore");
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError
                          ? err.message
                          : "Unable to unpublish property.",
                      );
                    } finally {
                      setActionBusyId(null);
                    }
                  }}
                >
                  Unpublish
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  disabled={actionBusyId === r.id}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setActionBusyId(r.id);
                    try {
                      const saved = await publishProperty(r.id);
                      await applyPropertyUpdate(saved);
                      toast.success("Published to Explore");
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError
                          ? err.message
                          : "Unable to publish property.",
                      );
                    } finally {
                      setActionBusyId(null);
                    }
                  }}
                >
                  Publish
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                disabled={actionBusyId === r.id}
                onClick={async (e) => {
                  e.stopPropagation();
                  setActionBusyId(r.id);
                  try {
                    const copy = await duplicateProperty(r.id);
                    await applyPropertyUpdate(copy);
                    toast.success("Property duplicated");
                    setLocation(`/properties/${copy.id}`);
                  } catch (err) {
                    toast.error(
                      err instanceof ApiError ? err.message : "Unable to duplicate property.",
                    );
                  } finally {
                    setActionBusyId(null);
                  }
                }}
              >
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {r.status === "archived" ? (
                <DropdownMenuItem
                  disabled={actionBusyId === r.id}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setActionBusyId(r.id);
                    try {
                      const saved = await unarchiveProperty(r.id);
                      await applyPropertyUpdate(saved);
                      toast.success("Property unarchived");
                    } catch (err) {
                      toast.error(
                        err instanceof ApiError ? err.message : "Unable to unarchive.",
                      );
                    } finally {
                      setActionBusyId(null);
                    }
                  }}
                >
                  Unarchive
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  variant="destructive"
                  disabled={actionBusyId === r.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setArchiveId(r.id);
                  }}
                >
                  Archive
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          "—"
        ),
    },
  ];

  const loading =
    ((propertiesState.status === "loading" || propertiesState.status === "idle") &&
      propertiesState.items.length === 0) ||
    devsLoading;

  if (loading) return <LoadingBlock variant="table" />;

  if (propertiesState.status === "failed" && propertiesState.items.length === 0) {
    return (
      <div className="w-full space-y-4">
        <PageHeader title="Properties" description="Inventory units across developments." />
        <div className="rounded-md border border-error/40 bg-error/10 px-4 py-6 text-sm text-error">
          {propertiesState.error ?? "Unable to load properties."}
          <div className="mt-3">
            <Button
              variant="outline"
              onClick={() => void dispatch(ensureProperties({ force: true }))}
            >
              Retry
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <PageHeader
        title="Properties"
        description="Inventory units across developments."
        actions={
          can("create", "properties") ? (
            <Button asChild className="w-full sm:w-auto">
              <Link href="/properties/new">Add property</Link>
            </Button>
          ) : undefined
        }
      />

      <FilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search name, reference, city…"
      />

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        onRowClick={(r) => setLocation(`/properties/${r.id}`)}
        page={page}
        onPageChange={setPage}
        pageSize={10}
      />

      <ConfirmDialog
        open={archiveId != null}
        onOpenChange={(open) => {
          if (!open) setArchiveId(null);
        }}
        title="Archive property?"
        description="Archived properties are hidden from Explore. You can restore later by editing status."
        confirmLabel="Archive"
        onConfirm={async () => {
          if (!archiveId) return;
          const id = archiveId;
          setActionBusyId(id);
          try {
            const saved = await archiveProperty(id);
            await applyPropertyUpdate(saved);
            toast.success("Property archived");
          } catch (err) {
            toast.error(err instanceof ApiError ? err.message : "Unable to archive.");
          } finally {
            setActionBusyId(null);
            setArchiveId(null);
          }
        }}
      />
    </div>
  );
}
