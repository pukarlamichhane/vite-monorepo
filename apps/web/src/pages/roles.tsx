import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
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

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import type { PermissionDefinition, Role } from "@/lib/types"
import { useToast } from "@/providers/toast"

export function RolesPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [creating, setCreating] = React.useState(false)
  const [editing, setEditing] = React.useState<Role | null>(null)
  const [deleting, setDeleting] = React.useState<Role | null>(null)

  const rolesQuery = useQuery({
    queryKey: ["roles"],
    queryFn: () => apiGet<{ items: Role[] }>("/roles"),
  })
  const catalogQuery = useQuery({
    queryKey: ["permission-catalog"],
    queryFn: () => apiGet<{ permissions: PermissionDefinition[] }>("/roles/catalog"),
  })

  const remove = useMutation({
    mutationFn: (role: Role) => apiDelete(`/roles/${role.id}`),
    onSuccess: () => {
      toast.success("Role deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["roles"] })
      void queryClient.invalidateQueries({ queryKey: ["role-options"] })
    },
    onError: (error) => toast.error("Could not delete role", { description: errorMessage(error) }),
  })

  const roles = rolesQuery.data?.items ?? []
  const catalog = catalogQuery.data?.permissions ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Access"
        title="Roles"
        description="Roles bundle platform permissions. Assign one role to each user; system roles are read-only."
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            New role
          </Button>
        }
      />

      {rolesQuery.isError ? (
        <ErrorState error={rolesQuery.error} onRetry={() => void rolesQuery.refetch()} />
      ) : rolesQuery.isPending ? (
        <LoadingCards count={4} />
      ) : roles.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="size-5" />}
          title="No roles configured"
          description="Create a role to grant access to logs, dashboards and administration."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => (
            <Card key={role.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-1.5">
                      {role.name}
                      {role.system ? <Badge variant="info">System</Badge> : null}
                    </CardTitle>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">{role.key}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Edit role"
                      title={role.system ? "View permissions" : "Edit"}
                      onClick={() => setEditing(role)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    {!role.system ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Delete role"
                        title="Delete"
                        onClick={() => setDeleting(role)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                  {role.description || "No description"}
                </p>
                <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <KeyRound className="size-3" />
                  {role.permissions.length} permission{role.permissions.length === 1 ? "" : "s"}
                </div>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setEditing(role)}>
                  {role.system ? "View permissions" : "Edit role"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <RoleDialog
        open={creating || Boolean(editing)}
        role={editing}
        catalog={catalog}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          void queryClient.invalidateQueries({ queryKey: ["roles"] })
          void queryClient.invalidateQueries({ queryKey: ["role-options"] })
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete role?"
        description={
          deleting
            ? `“${deleting.name}” will be deleted. Roles that are still assigned to users cannot be removed.`
            : ""
        }
        confirmLabel="Delete role"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}

function RoleDialog({
  open,
  role,
  catalog,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  role: Role | null
  catalog: PermissionDefinition[]
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [permissions, setPermissions] = React.useState<string[]>([])
  const [saving, setSaving] = React.useState(false)

  const readOnly = Boolean(role?.system)

  React.useEffect(() => {
    if (!open) return
    setName(role?.name ?? "")
    setDescription(role?.description ?? "")
    setPermissions(role?.permissions ?? ["logs.read"])
  }, [open, role])

  const groups = React.useMemo(() => {
    const map = new Map<string, PermissionDefinition[]>()
    for (const permission of catalog) {
      const list = map.get(permission.group) ?? []
      list.push(permission)
      map.set(permission.group, list)
    }
    return [...map.entries()]
  }, [catalog])

  const toggle = (key: string) => {
    setPermissions((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    )
  }

  const toggleGroup = (items: PermissionDefinition[], checked: boolean) => {
    const keys = items.map((item) => item.key)
    setPermissions((current) =>
      checked ? [...new Set([...current, ...keys])] : current.filter((key) => !keys.includes(key))
    )
  }

  const submit = async () => {
    setSaving(true)
    try {
      if (role) {
        await apiPut(`/roles/${role.id}`, {
          name: name.trim(),
          description,
          permissions,
        })
        toast.success("Role updated")
      } else {
        await apiPost("/roles", { name: name.trim(), description, permissions })
        toast.success("Role created")
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      toast.error("Could not save role", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{role ? role.name : "New role"}</DialogTitle>
          <DialogDescription>
            {readOnly
              ? "System roles cannot be modified. Review the permissions granted below."
              : "Pick the platform capabilities this role grants."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="role-name">Name</Label>
              <Input
                id="role-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={readOnly}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-description">Description</Label>
              <Input
                id="role-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                disabled={readOnly}
              />
            </div>
          </div>
          <div className="max-h-80 space-y-3 overflow-y-auto rounded-lg border border-border p-3">
            {groups.map(([group, items]) => {
              const allChecked = items.every((item) => permissions.includes(item.key))
              return (
                <div key={group}>
                  <div className="mb-1 flex items-center justify-between">
                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                      {group}
                    </p>
                    {!readOnly ? (
                      <button
                        type="button"
                        className="text-[10px] text-muted-foreground hover:text-foreground"
                        onClick={() => toggleGroup(items, !allChecked)}
                      >
                        {allChecked ? "Clear" : "Select all"}
                      </button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {items.map((permission) => (
                      <label
                        key={permission.key}
                        className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted"
                        title={permission.description}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-3.5 accent-primary"
                          checked={permissions.includes(permission.key)}
                          onChange={() => toggle(permission.key)}
                          disabled={readOnly}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-foreground">{permission.label}</span>
                          <span className="block truncate font-mono text-[10px] text-muted-foreground">
                            {permission.key}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {permissions.length} permission{permissions.length === 1 ? "" : "s"} selected
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {!readOnly ? (
            <Button onClick={() => void submit()} disabled={saving || !name.trim()}>
              {saving ? "Saving…" : role ? "Save changes" : "Create role"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
