import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Pencil, Plus, Search, Trash2, Users } from "lucide-react"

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
import { Textarea } from "@workspace/ui/components/textarea"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import type { Group, UserOption } from "@/lib/types"
import { useToast } from "@/providers/toast"

export function GroupsPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [creating, setCreating] = React.useState(false)
  const [editing, setEditing] = React.useState<Group | null>(null)
  const [deleting, setDeleting] = React.useState<Group | null>(null)

  const groupsQuery = useQuery({
    queryKey: ["groups"],
    queryFn: () => apiGet<{ items: Group[] }>("/groups"),
  })
  const usersQuery = useQuery({
    queryKey: ["user-options"],
    queryFn: () => apiGet<{ items: UserOption[] }>("/users/options"),
  })

  const remove = useMutation({
    mutationFn: (group: Group) => apiDelete(`/groups/${group.id}`),
    onSuccess: () => {
      toast.success("Group deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["groups"] })
      void queryClient.invalidateQueries({ queryKey: ["group-options"] })
    },
    onError: (error) => toast.error("Could not delete group", { description: errorMessage(error) }),
  })

  const groups = groupsQuery.data?.items ?? []
  const users = usersQuery.data?.items ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Access"
        title="Groups"
        description="Group users to grant resource access to several people at once."
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            New group
          </Button>
        }
      />

      {groupsQuery.isError ? (
        <ErrorState error={groupsQuery.error} onRetry={() => void groupsQuery.refetch()} />
      ) : groupsQuery.isPending ? (
        <LoadingCards count={3} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Users className="size-5" />}
          title="No groups yet"
          description="Create a group to share dashboards and streams with a team."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <Card key={group.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-1.5">
                      {group.name}
                      <Badge variant="muted">{group.member_count}</Badge>
                    </CardTitle>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {group.member_count === 1 ? "1 member" : `${group.member_count} members`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Edit group"
                      onClick={() => setEditing(group)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Delete group"
                      onClick={() => setDeleting(group)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                  {group.description || "No description"}
                </p>
                <div className="flex flex-wrap gap-1">
                  {(group.members ?? []).slice(0, 5).map((member) => (
                    <Badge key={member.id} variant="outline">
                      {member.name}
                    </Badge>
                  ))}
                  {(group.members?.length ?? 0) > 5 ? (
                    <Badge variant="muted">+{(group.members?.length ?? 0) - 5} more</Badge>
                  ) : null}
                  {group.member_count === 0 ? (
                    <span className="text-[11px] text-muted-foreground">No members</span>
                  ) : null}
                </div>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setEditing(group)}>
                  Manage members
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <GroupDialog
        open={creating || Boolean(editing)}
        group={editing}
        users={users}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          void queryClient.invalidateQueries({ queryKey: ["groups"] })
          void queryClient.invalidateQueries({ queryKey: ["group-options"] })
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete group?"
        description={
          deleting
            ? `“${deleting.name}” will be deleted and any group grants on shared resources are revoked. Users keep their accounts.`
            : ""
        }
        confirmLabel="Delete group"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}

function GroupDialog({
  open,
  group,
  users,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  group: Group | null
  users: UserOption[]
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [memberIds, setMemberIds] = React.useState<string[]>([])
  const [search, setSearch] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setName(group?.name ?? "")
    setDescription(group?.description ?? "")
    setMemberIds(group?.member_ids ?? [])
    setSearch("")
  }, [open, group])

  const filtered = users.filter((user) => {
    if (!search.trim()) return true
    const needle = search.toLowerCase()
    return user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)
  })

  const toggle = (id: string) => {
    setMemberIds((current) =>
      current.includes(id) ? current.filter((memberId) => memberId !== id) : [...current, id]
    )
  }

  const submit = async () => {
    setSaving(true)
    try {
      if (group) {
        await apiPut(`/groups/${group.id}`, {
          name: name.trim(),
          description,
          member_ids: memberIds,
        })
        toast.success("Group updated")
      } else {
        await apiPost("/groups", { name: name.trim(), description, member_ids: memberIds })
        toast.success("Group created")
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      toast.error("Could not save group", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{group ? "Edit group" : "New group"}</DialogTitle>
          <DialogDescription>
            Members inherit every resource grant assigned to this group.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="group-name">Name</Label>
            <Input id="group-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="group-description">Description</Label>
            <Textarea
              id="group-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Members ({memberIds.length})</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search users…"
                className="pl-8"
              />
            </div>
            <div className="max-h-52 space-y-0.5 overflow-y-auto rounded-lg border border-border p-2">
              {filtered.length === 0 ? (
                <p className="px-1 py-2 text-[11px] text-muted-foreground">No users match.</p>
              ) : (
                filtered.map((user) => (
                  <label
                    key={user.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted"
                  >
                    <input
                      type="checkbox"
                      className="size-3.5 accent-primary"
                      checked={memberIds.includes(user.id)}
                      onChange={() => toggle(user.id)}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-foreground">{user.name}</span>
                      <span className="block truncate text-[10px] text-muted-foreground">
                        {user.email}
                      </span>
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving || !name.trim()}>
            {saving ? "Saving…" : group ? "Save changes" : "Create group"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
