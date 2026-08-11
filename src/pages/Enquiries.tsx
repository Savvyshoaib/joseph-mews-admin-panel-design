import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { FilterBar } from "@/components/admin/FilterBar";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatDateTime } from "@/lib/format";
import type { Enquiry, EnquiryStatus } from "@/models";
import { updateEnquiry } from "@/services/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import {
  ensureEnquiries,
  invalidateEnquiries,
  upsertEnquiry,
} from "@/store/slices/enquiriesSlice";

const statuses: EnquiryStatus[] = [
  "new",
  "assigned",
  "contacted",
  "qualified",
  "viewing_arranged",
  "in_progress",
  "closed",
  "converted",
  "not_interested",
];

export function EnquiriesPage() {
  const { canMutate } = useAuth();
  const dispatch = useAppDispatch();
  const enquiriesState = useAppSelector((s) => s.enquiries);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    void dispatch(ensureEnquiries())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(typeof err === "string" ? err : "Unable to load enquiries.");
      });
  }, [dispatch, enquiriesState.invalidated]);

  const rows = enquiriesState.items;

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter(
      (e) =>
        !q ||
        e.investorName.toLowerCase().includes(q) ||
        e.message.toLowerCase().includes(q) ||
        e.type.toLowerCase().includes(q) ||
        e.status.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const columns: Column<Enquiry>[] = [
    { key: "investor", header: "Investor", cell: (r) => r.investorName },
    { key: "type", header: "Type", cell: (r) => r.type },
    {
      key: "message",
      header: "Message",
      cell: (r) => <span className="line-clamp-2 max-w-xs">{r.message || "—"}</span>,
    },
    {
      key: "submitted",
      header: "Submitted",
      cell: (r) => formatDateTime(r.submittedAt),
      mobileHidden: true,
    },
    {
      key: "priority",
      header: "Priority",
      cell: (r) => <StatusBadge value={r.priority} />,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge value={r.status} />,
    },
    {
      key: "latest",
      header: "Latest action",
      cell: (r) => r.latestAction || "—",
      mobileHidden: true,
    },
    {
      key: "actions",
      header: "Update",
      cell: (r) =>
        canMutate("enquiries") ? (
          <div onClick={(e) => e.stopPropagation()}>
            <Select
              value={r.status}
              disabled={updatingId === r.id}
              onValueChange={async (v) => {
                const status = v as EnquiryStatus;
                if (status === r.status) return;
                setUpdatingId(r.id);
                try {
                  const updated = await updateEnquiry(r.id, {
                    status,
                    latestAction: `Status → ${status}`,
                  });
                  dispatch(
                    upsertEnquiry({
                      ...r,
                      ...updated,
                      status: updated.status || status,
                      latestAction:
                        updated.latestAction || `Status → ${status}`,
                    }),
                  );
                  dispatch(invalidateEnquiries());
                  toast.success("Enquiry updated");
                } catch (err) {
                  toast.error(
                    err instanceof ApiError
                      ? err.message
                      : "Unable to update enquiry.",
                  );
                } finally {
                  setUpdatingId(null);
                }
              }}
            >
              <SelectTrigger className="w-full min-w-[140px] bg-background sm:w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-background">
                {statuses.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          "—"
        ),
    },
  ];

  const loading =
    (enquiriesState.status === "loading" || enquiriesState.status === "idle") &&
    enquiriesState.items.length === 0;

  if (loading) return <LoadingBlock variant="table" />;

  if (enquiriesState.status === "failed" && enquiriesState.items.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Enquiries"
          description="Agent workflow for investor interest and follow-ups."
        />
        <div className="rounded-md border border-error/40 bg-error/10 px-4 py-6 text-sm text-error">
          {enquiriesState.error ?? "Unable to load enquiries."}
          <div className="mt-3">
            <Button
              variant="outline"
              onClick={() => void dispatch(ensureEnquiries({ force: true }))}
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
        title="Enquiries"
        description="Agent workflow for investor interest and follow-ups."
        // actions={
        //   canMutate("enquiries") ? (
        //     <Button
        //       variant="outline"
        //       type="button"
        //       onClick={() => {
        //         // Intentionally no API — wired later.
        //         toast.message("Follow-up scheduling will be available soon.");
        //       }}
        //     >
        //       Set follow-up on first
        //     </Button>
        //   ) : undefined
        // }
      />
      <FilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search investor, message, type…"
      />
      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        page={page}
        onPageChange={setPage}
        emptyTitle="No enquiries"
        emptyDescription="New investor interest will appear here."
      />
    </div>
  );
}
