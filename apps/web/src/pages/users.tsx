import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Pencil, ShieldCheck, UserPlus, UserX } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Select } from "@workspace/ui/components/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/page"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import type { GroupOption, RoleOption, UserRecord } from "@/lib/types"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

export function UsersPage() {
  const { user: me, has } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [editing, setEditing] = React.useState<UserRecord | null>(null)
  const [creating, setCreating] = React.useState(false)
  const [disabling, setDisabling] = React.useState<UserRecord | null>(null)

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: () => apiGet<{ items: UserRecord[] }>("/users"),
  })
  const rolesQuery = useQuery({
    queryKey: ["role-options"],
    queryFn: () => apiGet<{ items: RoleOption[] }>("/roles/options"),
  })
  const groupsQuery = useQuery({
    queryKey: ["group-options"],
    queryFn: () => apiGet<{ items: GroupOption[] }>("/groups/options"),
  })

  const disable = useMutation({
    mutationFn: (item: UserRecord) => apiDelete(`/users/${item.id}`),
    onSuccess: () => {
      toast.success("User disabled")
      setDisabling(null)
      void queryClient.invalidateQueries({ queryKey: ["users"] })
    },
    onError: (error) => toast.error("Could not disable user", { description: errorMessage(error) }),
  })

  const users = usersQuery.data?.items ?? []
  const roles = rolesQuery.data?.items ?? []
  const groups = groupsQuery.data?.items ?? []
  const canManage = has("users.manage")

  return (
    <div>
      <PageHeader
        eyebrow="Access"
        title="Users"
        description="Members of your workspace, their roles and group membership. Disabled users cannot sign in."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <UserPlus className="size-3.5" />
              Add user
            </Button>
          ) : null
        }
      />

      {usersQuery.isError ? (
        <ErrorState error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
      ) : usersQuery.isPending ? (
        <LoadingRows rows={6} />
      ) : users.length === 0 ? (
        <EmptyState
          title="No users yet"
          description="Invite teammates and assign a role to control what they can access."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Groups</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last login</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                        {initials(item.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                          {item.name}
                          {me?.id === item.id ? <Badge variant="muted">You</Badge> : null}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">{item.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={item.role_key === "SUPER_ADMIN" ? "info" : "outline"}>
                      {item.role_name ?? item.role_key ?? "—"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {item.group_ids.length === 0 ? (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      ) : (
                        item.group_ids.map((groupId) => (
                          <Badge key={groupId} variant="muted">
                            {groups.find((group) => group.id === groupId)?.name ?? groupId}
                          </Badge>
                        ))
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={item.status === "ACTIVE" ? "success" : "destructive"}>
                      {item.status === "ACTIVE" ? "Active" : "Disabled"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-[11px] text-muted-foreground">
                    {item.last_login_at ? formatRelative(item.last_login_at) : "Never"}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-0.5">
                      {canManage ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Edit user"
                            title="Edit"
                            onClick={() => setEditing(item)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label="Disable user"
                            title={me?.id === item.id ? "You cannot disable yourself" : "Disable"}
                            disabled={me?.id === item.id || item.status === "DISABLED"}
                            onClick={() => setDisabling(item)}
                          >
                            <UserX className="size-3.5" />
                          </Button>
                        </>
                      ) : (
                        <ShieldCheck className="size-3.5 text-muted-foreground" />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <UserDialog
        open={creating || Boolean(editing)}
        user={editing}
        roles={roles}
        groups={groups}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          void queryClient.invalidateQueries({ queryKey: ["users"] })
        }}
      />

      <ConfirmDialog
        open={Boolean(disabling)}
        onOpenChange={(open) => (!open ? setDisabling(null) : undefined)}
        title="Disable user?"
        description={
          disabling
            ? `${disabling.name} will lose access immediately. Existing sessions stop working on their next request.`
            : ""
        }
        confirmLabel="Disable user"
        destructive
        loading={disable.isPending}
        onConfirm={() => disabling && disable.mutate(disabling)}
      />
    </div>
  )
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("")
}

function UserDialog({
  open,
  user,
  roles,
  groups,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  user: UserRecord | null
  roles: RoleOption[]
  groups: GroupOption[]
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const { user: me } = useAuth()
  const [name, setName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [roleId, setRoleId] = React.useState("")
  const [status, setStatus] = React.useState<"ACTIVE" | "DISABLED">("ACTIVE")
  const [groupIds, setGroupIds] = React.useState<string[]>([])
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setName(user?.name ?? "")
    setEmail(user?.email ?? "")
    setPassword("")
    setRoleId(user?.role_id ?? roles[0]?.id ?? "")
    setStatus(user?.status ?? "ACTIVE")
    setGroupIds(user?.group_ids ?? [])
  }, [open, user, roles])

  const isSelf = Boolean(user && me?.id === user.id)

  const submit = async () => {
    setSaving(true)
    try {
      if (user) {
        await apiPut(`/users/${user.id}`, {
          name: name.trim(),
          email: email.trim(),
          role_id: roleId,
          status,
          group_ids: groupIds,
          ...(password ? { password } : {}),
        })
        toast.success("User updated")
      } else {
        await apiPost("/users", {
          name: name.trim(),
          email: email.trim(),
          password,
          role_id: roleId,
          status,
          group_ids: groupIds,
        })
        toast.success("User created")
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      toast.error("Could not save user", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  const toggleGroup = (groupId: string) => {
    setGroupIds((current) =>
      current.includes(groupId) ? current.filter((id) => id !== groupId) : [...current, groupId]
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{user ? "Edit user" : "Add user"}</DialogTitle>
          <DialogDescription>
            {user
              ? "Update profile, role and group membership."
              : "Create a workspace account. Share the password securely."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="user-name">Name</Label>
              <Input id="user-name" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-email">Email</Label>
              <Input
                id="user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-password">
              {user ? "New password (optional)" : "Password"}
            </Label>
            <Input
              id="user-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={user ? "Leave blank to keep current password" : "At least 8 characters"}
              autoComplete="new-password"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="user-role">Role</Label>
              <Select
                id="user-role"
                value={roleId}
                onChange={(event) => setRoleId(event.target.value)}
                disabled={isSelf}
              >
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-status">Status</Label>
              <Select
                id="user-status"
                value={status}
                onChange={(event) => setStatus(event.target.value as "ACTIVE" | "DISABLED")}
                disabled={isSelf}
              >
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Disabled</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Groups</Label>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
              {groups.length === 0 ? (
                <p className="px-1 py-2 text-[11px] text-muted-foreground">No groups available.</p>
              ) : (
                groups.map((group) => (
                  <label
                    key={group.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted"
                  >
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={groupIds.includes(group.id)}
                      onChange={() => toggleGroup(group.id)}
                    />
                    {group.name}
                  </label>
                ))
              )}
            </div>
          </div>
          {isSelf ? (
            <p className="text-[11px] text-muted-foreground">
              You cannot change your own role or disable your own account.
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={saving || !name.trim() || !email.trim() || !roleId || (!user && password.length < 8)}
          >
            {saving ? "Saving…" : user ? "Save changes" : "Create user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
