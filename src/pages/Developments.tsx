import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { FilterBar } from "@/components/admin/FilterBar";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { Development } from "@/models";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import { ensureDevelopments } from "@/store/slices/developmentsSlice";

export function DevelopmentsPage() {
  const { can } = useAuth();
  const canEdit = can("create", "developments");
  const dispatch = useAppDispatch();
  const developmentsState = useAppSelector((s) => s.developments);
  const [, setLocation] = useLocation();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    void dispatch(ensureDevelopments())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(
          typeof err === "string" ? err : "Unable to load developments.",
        );
      });
  }, [dispatch, developmentsState.invalidated]);

  const rows = developmentsState.items;

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter(
      (d) =>
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.developer.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const columns: Column<Development>[] = [
    { key: "name", header: "Development", cell: (r) => <span className="font-medium">{r.name}</span> },
    { key: "ref", header: "Reference", cell: (r) => <span className="font-mono text-xs">{r.reference}</span> },
    { key: "developer", header: "Developer", cell: (r) => r.developer },
    { key: "city", header: "City", cell: (r) => `${r.city}, ${r.region}` },
    { key: "price", header: "From", cell: (r) => formatCurrency(r.startingPrice), className: "tabular-nums" },
    { key: "yield", header: "Yield", cell: (r) => formatPercent(r.expectedRentalYield) },
    { key: "status", header: "Status", cell: (r) => <StatusBadge value={r.status} /> },
    { key: "explore", header: "Explore", cell: (r) => (r.visibleInExplore ? "Visible" : "Hidden") },
    { key: "units", header: "Availability", cell: (r) => `${r.availableUnits}/${r.totalUnits}` },
  ];

  if (developmentsState.status === "loading" && rows.length === 0) {
    return <LoadingBlock variant="table" />;
  }

  return (
    <div>
      <PageHeader
        title="Developments"
        description="Manage developments shown in the investor Explore marketplace."
        actions={
          canEdit ? (
            <Button asChild>
              <Link href="/developments/new">Add development</Link>
            </Button>
          ) : undefined
        }
      />
      <FilterBar search={search} onSearchChange={(v) => { setSearch(v); setPage(1); }} />
      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        onRowClick={(r) => setLocation(`/developments/${r.id}`)}
        page={page}
        onPageChange={setPage}
      />
    </div>
  );
}
