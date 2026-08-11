import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { DataTable, type Column } from "@/components/admin/DataTable";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { LoadingBlock } from "@/components/admin/LoadingBlock";
import { FormSection } from "@/components/admin/FormSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatDateTime } from "@/lib/format";
import type { ContentBlock } from "@/models";
import { saveContent } from "@/services/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { isThunkConditionError } from "@/store/thunkUtils";
import {
  ensureContent,
  invalidateContent,
  upsertContent,
} from "@/store/slices/contentSlice";

const emptyDraft = (): ContentBlock => ({
  id: "",
  key: "",
  title: "",
  area: "general",
  body: "",
  status: "draft",
  updatedAt: new Date().toISOString(),
  updatedBy: "",
});

export function ContentPage() {
  const { can } = useAuth();
  const canPublish =
    can("manage_content", "content") || can("publish", "content");
  const dispatch = useAppDispatch();
  const contentState = useAppSelector((s) => s.content);
  const [selected, setSelected] = useState<ContentBlock | null>(null);
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [key, setKey] = useState("");
  const [area, setArea] = useState("general");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void dispatch(ensureContent())
      .unwrap()
      .catch((err: unknown) => {
        if (isThunkConditionError(err)) return;
        toast.error(typeof err === "string" ? err : "Unable to load content.");
      });
  }, [dispatch, contentState.invalidated]);

  const rows = contentState.items;

  const openEditor = (block: ContentBlock) => {
    setSelected(block);
    setTitle(block.title);
    setBody(block.body);
    setKey(block.key);
    setArea(block.area || "general");
    setPreview(false);
  };

  const persist = async (status: ContentBlock["status"]) => {
    if (!selected) return;
    const trimmedTitle = title.trim();
    const trimmedKey = key.trim();
    if (trimmedTitle.length < 2) {
      toast.error("Title is required.");
      return;
    }
    if (trimmedKey.length < 2) {
      toast.error("Key is required.");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveContent({
        id: selected.id || undefined,
        key: trimmedKey,
        title: trimmedTitle,
        area: area.trim() || "general",
        body,
        status,
      });
      dispatch(upsertContent(saved));
      dispatch(invalidateContent());
      try {
        await dispatch(ensureContent({ force: true })).unwrap();
      } catch (err: unknown) {
        if (!isThunkConditionError(err)) {
          /* list refresh failed; upsert still holds saved row */
        }
      }
      dispatch(upsertContent(saved));
      openEditor(saved);
      toast.success(status === "published" ? "Published" : "Saved as draft");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Unable to save content.",
      );
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<ContentBlock>[] = [
    { key: "title", header: "Title", cell: (r) => r.title },
    {
      key: "key",
      header: "Key",
      cell: (r) => <span className="font-mono text-xs">{r.key}</span>,
    },
    { key: "area", header: "Area", cell: (r) => r.area },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge value={r.status} />,
    },
    {
      key: "updated",
      header: "Updated",
      cell: (r) => formatDateTime(r.updatedAt),
      mobileHidden: true,
    },
  ];

  const loading =
    (contentState.status === "loading" || contentState.status === "idle") &&
    contentState.items.length === 0;

  if (loading) return <LoadingBlock variant="table" />;

  if (contentState.status === "failed" && contentState.items.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Content"
          description="Editable investor-facing copy. Save as draft and publish when ready."
        />
        <div className="rounded-md border border-error/40 bg-error/10 px-4 py-6 text-sm text-error">
          {contentState.error ?? "Unable to load content."}
          <div className="mt-3">
            <Button
              variant="outline"
              onClick={() => void dispatch(ensureContent({ force: true }))}
            >
              Retry
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const isNew = Boolean(selected && !selected.id);

  return (
    <div>
      <PageHeader
        title="Content"
        description="Editable investor-facing copy. Save as draft and publish when ready."
        actions={
          canPublish ? (
            <Button
              type="button"
              onClick={() => openEditor(emptyDraft())}
            >
              New content
            </Button>
          ) : undefined
        }
      />
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id || r.key}
        onRowClick={(r) => openEditor(r)}
        emptyTitle="No content blocks"
        emptyDescription="Create a content block to manage investor-facing copy."
      />

      {selected && (
        <div className="mt-6 space-y-4">
          <FormSection
            title={isNew ? "New content block" : "Edit content block"}
          >
            <div className="space-y-2">
              <Label htmlFor="content-key">Key</Label>
              <Input
                id="content-key"
                disabled={!canPublish || (!isNew && Boolean(selected.id))}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="home-hero"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="content-area">Area</Label>
              <Input
                id="content-area"
                disabled={!canPublish}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="marketing"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="content-title">Title</Label>
              <Input
                id="content-title"
                disabled={!canPublish}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="content-body">Body</Label>
              <Textarea
                id="content-body"
                disabled={!canPublish}
                rows={6}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </div>
            {canPublish && (
              <div className="flex flex-wrap gap-2 md:col-span-2">
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => void persist("draft")}
                >
                  {saving ? "Saving…" : "Save draft"}
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  disabled={saving}
                  onClick={() => setPreview((p) => !p)}
                >
                  {preview ? "Hide preview" : "Preview"}
                </Button>
                <Button
                  disabled={saving}
                  onClick={() => void persist("published")}
                >
                  {saving ? "Saving…" : "Publish"}
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  disabled={saving}
                  onClick={() => setSelected(null)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </FormSection>
          {preview && (
            <div className="rounded-md border border-primary/30 bg-card/50 p-5">
              <p className="label-eyebrow">Preview</p>
              <h3 className="mt-2 font-serif text-xl">{title}</h3>
              <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
                {body}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
