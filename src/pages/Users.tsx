import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { PageHeader } from "@/components/admin/PageHeader";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { FormSection } from "@/components/admin/FormSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatDate, formatDateTime } from "@/lib/format";
import type { InternalUser, Role } from "@/models";
import { inviteUser, updateUser } from "@/services/api";
import { roleLabel } from "@/permissions/can";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  ensureUsers,
  invalidateUsers,
  upsertUser,
} from "@/store/slices/usersSlice";
import { isThunkConditionError } from "@/store/thunkUtils";

export function UsersPage() {
  const { can } = useAuth();
  const canManage = can("manage_roles", "users");
  const dispatch = useAppDispatch();
  const usersState = useAppSelector((s) => s.users);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("agent");
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!canManage) return;
    void dispatch(ensureUsers())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(typeof err === "string" ? err : "Unable to load users.");
      });
  }, [canManage, dispatch]);

  if (!canManage) {
    return (
      <PageHeader
        title="Users & Roles"
        description="Only Super Admins can manage internal users and roles."
      />
    );
  }

  const setUserRole = async (userId: string, nextRole: Role) => {
    try {
      const updated = await updateUser(userId, { role: nextRole });
      dispatch(upsertUser(updated));
      dispatch(invalidateUsers());
      toast.success("Role updated");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to update role.");
    }
  };

  const toggleStatus = async (user: InternalUser) => {
    try {
      const updated = await updateUser(user.id, {
        status: user.status === "active" ? "inactive" : "active",
      });
      dispatch(upsertUser(updated));
      dispatch(invalidateUsers());
      toast.success(user.status === "active" ? "User deactivated" : "User activated");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to update status.");
    }
  };

  const columns: Column<InternalUser>[] = [
    {
      key: "name",
      header: "Name",
      cell: (r) => (
        <div className="min-w-0">
          <p className="font-medium">{r.name}</p>
          <p className="truncate text-xs text-muted-foreground md:hidden">{r.email}</p>
        </div>
      ),
    },
    { key: "email", header: "Email", cell: (r) => r.email, mobileHidden: true },
    { key: "role", header: "Role", cell: (r) => roleLabel(r.role) },
    { key: "status", header: "Status", cell: (r) => <StatusBadge value={r.status} /> },
    {
      key: "assigned",
      header: "Assigned investors",
      cell: (r) => r.assignedInvestorIds.length,
      mobileHidden: true,
    },
    {
      key: "login",
      header: "Last login",
      cell: (r) => formatDateTime(r.lastLoginAt),
      mobileHidden: true,
    },
    {
      key: "invite",
      header: "Invitation",
      cell: (r) =>
        r.invitationStatus ? (
          <StatusBadge value={r.invitationStatus} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "created",
      header: "Created",
      cell: (r) => (
        <>
          <span className="md:hidden">{formatDate(r.createdAt)}</span>
          <span className="hidden md:inline">{formatDateTime(r.createdAt)}</span>
        </>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="min-h-10 w-full gap-2 sm:min-h-8 sm:w-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <MoreHorizontal className="size-4" />
              Manage
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => setUserRole(r.id, "super_admin")}>
              Role: Super Admin
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setUserRole(r.id, "agent")}>
              Role: Agent
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setUserRole(r.id, "viewer")}>
              Role: Viewer
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant={r.status === "active" ? "destructive" : "default"}
              onClick={() => toggleStatus(r)}
            >
              {r.status === "active" ? "Deactivate" : "Activate"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const loading =
    (usersState.status === "loading" || usersState.status === "idle") &&
    usersState.items.length === 0;

  if (loading) return <LoadingBlock variant="table" />;

  if (usersState.status === "failed" && usersState.items.length === 0) {
    return (
      <div className="w-full space-y-4">
        <PageHeader
          title="Users & Roles"
          description="Internal staff access. Agents only see assigned investors."
        />
        <div className="rounded-md border border-error/40 bg-error/10 px-4 py-6 text-sm text-error">
          {usersState.error ?? "Unable to load users."}
          <div className="mt-3">
            <Button variant="outline" onClick={() => dispatch(ensureUsers({ force: true }))}>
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
        title="Users & Roles"
        description="Internal staff access. Agents only see assigned investors."
      />
      <FormSection title="Invite internal user">
        <div className="space-y-2">
          <Label htmlFor="invite-name">Name</Label>
          <Input
            id="invite-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-email">Email</Label>
          <Input
            id="invite-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>Role</Label>
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="super_admin">Super Admin</SelectItem>
              <SelectItem value="agent">Agent</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end">
          <Button
            className="min-h-10 w-full sm:w-auto"
            disabled={!name.trim() || !email.trim() || inviting}
            onClick={async () => {
              setInviting(true);
              try {
                const user = await inviteUser({ name: name.trim(), email: email.trim(), role });
                dispatch(upsertUser(user));
                dispatch(invalidateUsers());
                setName("");
                setEmail("");
                toast.success("Internal user invited");
              } catch (err) {
                toast.error(
                  err instanceof ApiError ? err.message : "Unable to send invite.",
                );
              } finally {
                setInviting(false);
              }
            }}
          >
            {inviting ? "Sending…" : "Send invite"}
          </Button>
        </div>
      </FormSection>
      <div className="mt-6 w-full">
        <DataTable
          columns={columns}
          rows={usersState.items}
          rowKey={(r) => r.id}
          pageSize={12}
        />
      </div>
    </div>
  );
}
