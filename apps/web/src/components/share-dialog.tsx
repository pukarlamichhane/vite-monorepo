import * as React from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Lock, Trash2, Users } from "lucide-react"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Label } from "@workspace/ui/components/label"
import { Select } from "@workspace/ui/components/select"
import { Separator } from "@workspace/ui/components/separator"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"

import { apiGet, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import type {
  GrantDetail,
  GroupOption,
  ResourcePermission,
  ResourcePermissionsResponse,
  UserOption,
  Visibility,
} from "@/lib/types"
import { useToast } from "@/providers/toast"

export type ShareResourceType = "DASHBOARD" | "VISUALIZATION" | "SAVED_SEARCH" | "STREAM"

const API_PATHS: Record<ShareResourceType, string> = {
  DASHBOARD: "dashboards",
  VISUALIZATION: "visualizations",
  SAVED_SEARCH: "saved-searches",
  STREAM: "streams",
}

const PERMISSIONS: ResourcePermission[] = ["VIEW", "EDIT", "DELETE", "SHARE", "MANAGE_ACCESS"]

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  resourceType: ShareResourceType
  resourceId: string
  resourceName: string
}

export function ShareDialog({
  open,
  onOpenChange,
  resourceType,
  resourceId,
  resourceName,
}: ShareDialogProps) {
  const path = API_PATHS[resourceType]
  const toast = useToast()
  const [visibility, setVisibility] = React.useState<Visibility>("PRIVATE")
  const [grants, setGrants] = React.useState<GrantDetail[]>([])
  const [subject, setSubject] = React.useState("")
  const [newPermissions, setNewPermissions] = React.useState<ResourcePermission[]>(["VIEW"])

  const permissionsQuery = useQuery({
    queryKey: ["permissions", resourceType, resourceId],
    queryFn: () => apiGet<ResourcePermissionsResponse>(`/${path}/${resourceId}/permissions`),
    enabled: open,
    retry: false,
  })

  const optionsQuery = useQuery({
    queryKey: ["share-options"],
    queryFn: async () => {
      const [users, groups] = await Promise.all([
        apiGet<{ items: UserOption[] }>("/users/options"),
        apiGet<{ items: GroupOption[] }>("/groups/options"),
      ])
      return { users: users.items, groups: groups.items }
    },
    enabled: open,
  })

  React.useEffect(() => {
    if (!permissionsQuery.data) return
    setVisibility(permissionsQuery.data.visibility)
    setGrants(permissionsQuery.data.grants)
  }, [permissionsQuery.data])

  const save = useMutation({
    mutationFn: () =>
      apiPut<ResourcePermissionsResponse>(`/${path}/${resourceId}/permissions`, {
        visibility,
        grants: grants.map((grant) => ({
          subject_type: grant.subject_type,
          subject_id: grant.subject_id,
          permissions: grant.permissions,
        })),
      }),
    onSuccess: () => {
      toast.success("Access updated", { description: resourceName })
      onOpenChange(false)
    },
    onError: (error) => toast.error("Could not update access", { description: errorMessage(error) }),
  })

  const addGrant = () => {
    if (!subject) return
    const [subjectType, subjectId] = subject.split(":") as ["USER" | "GROUP", string]
    const resolved =
      subjectType === "USER"
        ? optionsQuery.data?.users.find((user) => user.id === subjectId)
        : optionsQuery.data?.groups.find((group) => group.id === subjectId)
    if (!resolved) return
    setGrants((current) => {
      const existing = current.find(
        (grant) => grant.subject_type === subjectType && grant.subject_id === subjectId
      )
      if (existing) {
        return current.map((grant) =>
          grant === existing
            ? {
                ...grant,
                permissions: [...new Set([...grant.permissions, ...newPermissions])],
              }
            : grant
        )
      }
      return [
        ...current,
        {
          subject_type: subjectType,
          subject_id: subjectId,
          subject_name: resolved.name,
          permissions: [...newPermissions],
        },
      ]
    })
    setSubject("")
    setNewPermissions(["VIEW"])
  }

  const togglePermission = (grant: GrantDetail, permission: ResourcePermission) => {
    setGrants((current) =>
      current
        .map((item) => {
          if (item !== grant) return item
          const has = item.permissions.includes(permission)
          return {
            ...item,
            permissions: has
              ? item.permissions.filter((value) => value !== permission)
              : [...item.permissions, permission],
          }
        })
        .filter((item) => item.permissions.length > 0)
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-4" />
            Share “{resourceName}”
          </DialogTitle>
          <DialogDescription>
            Grant people or groups access to this {resourceType.toLowerCase().replace("_", " ")}.
          </DialogDescription>
        </DialogHeader>

        {permissionsQuery.isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : permissionsQuery.isError ? (
          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-xs text-destructive">
            {errorMessage(permissionsQuery.error)}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="share-visibility">General access</Label>
                <Select
                  id="share-visibility"
                  value={visibility}
                  onChange={(event) => setVisibility(event.target.value as Visibility)}
                >
                  <option value="PRIVATE">Private — only owner and grantee</option>
                  <option value="TENANT">Tenant — everyone in the organization can view</option>
                </Select>
              </div>
              <div className="flex items-center gap-1.5 pb-1.5 text-[11px] text-muted-foreground">
                <Lock className="size-3" />
                Owner: {permissionsQuery.data.owner_name ?? "Unknown"}
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">People and groups</p>
              {grants.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                  No direct grants yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {grants.map((grant) => (
                    <div
                      key={`${grant.subject_type}:${grant.subject_id}`}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2"
                    >
                      <span className="mr-auto flex items-center gap-1.5 text-sm text-foreground">
                        <span className="flex size-5 items-center justify-center rounded bg-muted text-[10px] font-medium text-muted-foreground">
                          {grant.subject_type === "USER" ? "U" : "G"}
                        </span>
                        {grant.subject_name}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {PERMISSIONS.map((permission) => {
                          const active = grant.permissions.includes(permission)
                          return (
                            <button
                              key={permission}
                              type="button"
                              onClick={() => togglePermission(grant, permission)}
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-[10px] font-medium tracking-wide transition-colors",
                                active
                                  ? "border-primary/25 bg-primary/10 text-foreground"
                                  : "border-border text-muted-foreground hover:bg-muted"
                              )}
                            >
                              {permission.replace("_", " ")}
                            </button>
                          )
                        })}
                      </div>
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${grant.subject_name}`}
                        onClick={() =>
                          setGrants((current) =>
                            current.filter(
                              (item) =>
                                !(
                                  item.subject_type === grant.subject_type &&
                                  item.subject_id === grant.subject_id
                                )
                            )
                          )
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg bg-muted/50 p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <div className="space-y-1">
                  <Label htmlFor="share-subject">Add a person or group</Label>
                  <Select
                    id="share-subject"
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                  >
                    <option value="">Select…</option>
                    <optgroup label="Users">
                      {(optionsQuery.data?.users ?? []).map((user) => (
                        <option key={user.id} value={`USER:${user.id}`}>
                          {user.name} · {user.email}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Groups">
                      {(optionsQuery.data?.groups ?? []).map((group) => (
                        <option key={group.id} value={`GROUP:${group.id}`}>
                          {group.name}
                        </option>
                      ))}
                    </optgroup>
                  </Select>
                </div>
                <div className="flex items-end">
                  <Button variant="outline" size="sm" onClick={addGrant} disabled={!subject}>
                    Add access
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PERMISSIONS.map((permission) => {
                  const active = newPermissions.includes(permission)
                  return (
                    <button
                      key={permission}
                      type="button"
                      onClick={() =>
                        setNewPermissions((current) =>
                          current.includes(permission)
                            ? current.filter((item) => item !== permission)
                            : [...current, permission]
                        )
                      }
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[10px] font-medium tracking-wide transition-colors",
                        active
                          ? "border-primary/25 bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {permission.replace("_", " ")}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={save.isPending || permissionsQuery.isPending || permissionsQuery.isError}
          >
            {save.isPending ? "Saving…" : "Save access"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
