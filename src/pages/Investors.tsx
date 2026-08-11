import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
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
import { formatDate } from "@/lib/format";
import type { Investor } from "@/models";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import { ensureAgents } from "@/store/slices/agentsSlice";
import { ensureInvestors } from "@/store/slices/investorsSlice";

export function InvestorsPage() {
  const { user, canMutate } = useAuth();
  const dispatch = useAppDispatch();
  const searchParams = useSearch();
  const [, setLocation] = useLocation();
  const investorsState = useAppSelector((s) => s.investors);
  const agentsState = useAppSelector((s) => s.agents);
  const [search, setSearch] = useState("");
  const [agentFilter, setAgentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const urlFilter = new URLSearchParams(searchParams).get("filter");

  useEffect(() => {
    if (!user) return;
    void dispatch(ensureInvestors())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(
          typeof err === "string" ? err : "Unable to load investors.",
        );
      });
    void dispatch(ensureAgents())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(typeof err === "string" ? err : "Unable to load agents.");
      });
  }, [user, dispatch]);

  const agents = useMemo(
    () => agentsState.items.map((u) => ({ id: u.id, name: u.name })),
    [agentsState.items],
  );

  const rows = investorsState.items;

  const filtered = useMemo(() => {
    return rows.filter((inv) => {
      const q = search.toLowerCase();
      const matchesSearch =
        !q ||
        inv.name.toLowerCase().includes(q) ||
        inv.email.toLowerCase().includes(q) ||
        inv.nationality.toLowerCase().includes(q);
      const matchesAgent = agentFilter === "all" || inv.assignedAgentId === agentFilter;
      let matchesStatus = statusFilter === "all" || inv.accountStatus === statusFilter;
      if (urlFilter === "pending_invite") matchesStatus = inv.invitationStatus === "sent";
      if (urlFilter === "invited") {
        matchesStatus =
          inv.invitationStatus != null && inv.invitationStatus !== "revoked";
      }
      return matchesSearch && matchesAgent && matchesStatus;
    });
  }, [rows, search, agentFilter, statusFilter, urlFilter]);

  const columns: Column<Investor>[] = [
    { key: "name", header: "Investor", cell: (r) => <span className="font-medium">{r.name}</span> },
    { key: "email", header: "Email", cell: (r) => r.email },
    { key: "phone", header: "Phone", cell: (r) => r.phone || "—", mobileHidden: true },
    { key: "country", header: "Country", cell: (r) => r.country, mobileHidden: true },
    { key: "nationality", header: "Nationality", cell: (r) => r.nationality, mobileHidden: true },
    {
      key: "residency",
      header: "Residency",
      cell: (r) => <StatusBadge value={r.residencyStatus} />,
      mobileHidden: true,
    },
    {
      key: "agent",
      header: "Agent",
      cell: (r) => agents.find((a) => a.id === r.assignedAgentId)?.name ?? "—",
      mobileHidden: true,
    },
    { key: "account", header: "Account", cell: (r) => <StatusBadge value={r.accountStatus} /> },
    {
      key: "invite",
      header: "Invitation",
      cell: (r) => <StatusBadge value={r.invitationStatus ?? "none"} />,
    },
    {
      key: "owned",
      header: "Properties",
      cell: (r) => r.ownedPropertyCount,
      className: "tabular-nums",
    },
    {
      key: "active",
      header: "Last active",
      cell: (r) => formatDate(r.lastActiveAt),
      mobileHidden: true,
    },
    {
      key: "added",
      header: "Date added",
      cell: (r) => formatDate(r.createdAt),
      mobileHidden: true,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) =>
        canMutate("investors") ? (
          <Button
            size="sm"
            variant="outline"
            className="min-h-10 w-full sm:min-h-8 sm:w-auto"
            onClick={(e) => {
              e.stopPropagation();
              setLocation(`/investors/${r.id}?tab=portfolio`);
            }}
          >
            Add property
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  const investorsLoading =
    (investorsState.status === "loading" || investorsState.status === "idle") &&
    investorsState.items.length === 0;
  const agentsLoading =
    (agentsState.status === "loading" || agentsState.status === "idle") &&
    agentsState.items.length === 0;

  if (investorsLoading || agentsLoading) return <LoadingBlock variant="table" />;

  if (investorsState.status === "failed" && investorsState.items.length === 0) {
    return (
      <div className="w-full space-y-4">
        <PageHeader
          title="Investors"
          description="Searchable investor CRM with invitation and account visibility."
        />
        <div className="rounded-md border border-error/40 bg-error/10 px-4 py-6 text-sm text-error">
          {investorsState.error ?? "Unable to load investors."}
          <div className="mt-3">
            <Button
              variant="outline"
              onClick={() => {
                void dispatch(ensureInvestors({ force: true }));
              }}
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
        title="Investors"
        description="Searchable investor CRM with invitation and account visibility."
        actions={
          canMutate("investors") ? (
            <>
              <Button variant="outline" asChild className="w-full sm:w-auto">
                <Link href="/investors/new">Add investor</Link>
              </Button>
              <Button asChild className="w-full sm:w-auto">
                <Link href="/investors/invite">Invite investor</Link>
              </Button>
            </>
          ) : undefined
        }
      />

      <FilterBar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Search name, email, nationality…"
      >
        <Select
          value={agentFilter}
          onValueChange={(v) => {
            setAgentFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="Agent" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All agents</SelectItem>
            {agents.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-full sm:w-[160px]">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        onRowClick={(r) => setLocation(`/investors/${r.id}`)}
        page={page}
        onPageChange={setPage}
        pageSize={8}
      />
    </div>
  );
}
