import { useEffect, Children, type ReactNode } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import { ensureDashboard } from "@/store/slices/dashboardSlice";

function StatCard({
  label,
  value,
  href,
}: {
  label: string;
  value: number;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="block w-full rounded-md border border-border bg-card/50 p-4 transition-colors duration-150 hover:border-primary/40 hover:bg-card"
    >
      <p className="label-eyebrow">{label}</p>
      <p className="mt-2 font-serif text-3xl tabular-nums text-foreground">
        {value}
      </p>
    </Link>
  );
}

export function DashboardPage() {
  const dispatch = useAppDispatch();
  const dashboard = useAppSelector((s) => s.dashboard);
  const stats = dashboard.data;

  useEffect(() => {
    void dispatch(ensureDashboard())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(
          typeof err === "string" ? err : "Unable to load dashboard.",
        );
      });
  }, [dispatch, dashboard.invalidated]);

  const loading =
    !stats &&
    (dashboard.status === "idle" || dashboard.status === "loading");

  if (loading) {
    return <LoadingBlock variant="dashboard" label="Loading dashboard…" />;
  }

  if (!stats) {
    return (
      <div>
        <PageHeader
          title="Dashboard"
          description="Operational overview. Every card links to a filtered admin view."
        />
        <p className="text-sm text-muted-foreground">
          {dashboard.error ?? "Unable to load dashboard."}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <PageHeader
        title="Dashboard"
        description="Operational overview. Every card links to a filtered admin view."
      />

      <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard
          label="Total investors"
          value={stats.totalInvestors}
          href="/investors"
        />
        <StatCard
          label="Invited users"
          value={stats.invitedUsers}
          href="/investors?filter=invited"
        />
        <StatCard
          label="Pending invitations"
          value={stats.pendingInvitations}
          href="/investors?filter=pending_invite"
        />
        <StatCard
          label="Active properties"
          value={stats.activeProperties}
          href="/properties"
        />
        <StatCard
          label="Open enquiries"
          value={stats.openEnquiries}
          href="/enquiries"
        />
        <StatCard
          label="Upcoming payments"
          value={stats.upcomingPayments}
          href="/payments"
        />
      </div>

      <div className="mt-8 grid w-full gap-4 xl:grid-cols-2">
        <Section title="High-priority investor signals" href="/signals">
          {stats.highPrioritySignals.map((s) => (
            <Row
              key={s.id}
              title={s.signalType}
              meta={s.triggeringActivity}
              trailing={<StatusBadge value={s.status} />}
            />
          ))}
        </Section>
        <Section title="Recent investor activity" href="/activity">
          {stats.recentActivity.map((a) => (
            <Row
              key={a.id}
              title={a.title}
              meta={a.detail}
              trailing={
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(a.timestamp)}
                </span>
              }
            />
          ))}
        </Section>
        <Section title="New enquiries" href="/enquiries">
          {stats.newEnquiries.map((e) => (
            <Row
              key={e.id}
              title={e.investorName}
              meta={e.message}
              trailing={<StatusBadge value={e.priority} />}
            />
          ))}
        </Section>
        <Section title="Recently invited users" href="/investors">
          {stats.recentInvites.map((i) => (
            <Row
              key={i.id}
              title={i.name}
              meta={i.email}
              trailing={<StatusBadge value={i.status} />}
            />
          ))}
        </Section>
        <Section title="Upcoming milestones" href="/payments">
          {stats.upcomingMilestones.map((m) => (
            <Row
              key={m.id}
              title={m.label}
              meta={`Due ${formatDate(m.dueDate)}`}
              trailing={<StatusBadge value={m.status} />}
            />
          ))}
        </Section>
        <Section title="Recent documents" href="/investors">
          {stats.recentDocuments.map((d) => (
            <Row
              key={d.id}
              title={d.name}
              meta={`${d.fileType} · ${d.size}`}
              trailing={
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(d.uploadedAt)}
                </span>
              }
            />
          ))}
        </Section>
        <Section title="Properties receiving attention" href="/properties">
          {stats.attentionProperties.map((p) => (
            <Row
              key={p.id}
              title={p.name}
              meta={p.city}
              trailing={<StatusBadge value={p.status} />}
            />
          ))}
        </Section>
      </div>
    </div>
  );
}

function Section({
  title,
  href,
  children,
  emptyMessage = "Nothing to show yet.",
}: {
  title: string;
  href: string;
  children: ReactNode;
  emptyMessage?: string;
}) {
  const hasItems = Children.count(children) > 0;

  return (
    <section className="w-full min-w-0 overflow-hidden rounded-md border border-border bg-card/30">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className="min-w-0 truncate text-sm font-medium">{title}</h2>
        <Link
          href={href}
          className="shrink-0 text-xs text-primary transition-colors hover:underline"
        >
          View all
        </Link>
      </div>
      <div className="divide-y divide-border">
        {hasItems ? (
          children
        ) : (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            {emptyMessage}
          </p>
        )}
      </div>
    </section>
  );
}

function Row({
  title,
  meta,
  trailing,
}: {
  title: string;
  meta: string;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 overflow-hidden">
        <p className="truncate text-sm text-foreground">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
      </div>
      <div className="shrink-0">{trailing}</div>
    </div>
  );
}
