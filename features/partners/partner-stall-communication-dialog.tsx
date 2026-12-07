"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BRAND, INK, LINE, PAPER } from "@/features/dashboard/dashboard-ui";

type DraftResponse = {
  subject: string;
  html: string;
  text: string;
  defaultRecipients: string[];
  allocationFingerprint: string;
  partnerUpdatedAt: string;
  error?: string;
};

function execOnFrame(iframe: HTMLIFrameElement | null, command: string, value?: string) {
  const doc = iframe?.contentDocument;
  if (!doc) return;
  doc.execCommand(command, false, value);
  iframe.contentWindow?.focus();
}

export function PartnerStallCommunicationDialog({
  partnerId,
  open,
  onOpenChange,
  onSent,
}: {
  partnerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [recipients, setRecipients] = useState("");
  const [allocationFingerprint, setAllocationFingerprint] = useState("");
  const [partnerUpdatedAt, setPartnerUpdatedAt] = useState("");
  const [sendIdempotencyKey, setSendIdempotencyKey] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSendIdempotencyKey(crypto.randomUUID());
    void fetch(`/api/partners/${partnerId}/stall-communication`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as DraftResponse | null;
        if (!response.ok) {
          throw new Error(body?.error || "Could not load stall communication draft.");
        }
        return body as DraftResponse;
      })
      .then((body) => {
        if (cancelled) return;
        setSubject(body.subject);
        setRecipients(body.defaultRecipients.join(", "));
        setAllocationFingerprint(body.allocationFingerprint);
        setPartnerUpdatedAt(body.partnerUpdatedAt);
        const iframe = iframeRef.current;
        if (iframe) {
          iframe.srcdoc = body.html;
        }
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(
          loadError instanceof Error ? loadError.message : "Could not load draft."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, partnerId]);

  const send = async () => {
    const iframe = iframeRef.current;
    const html = iframe?.contentDocument?.documentElement?.outerHTML ?? "";
    if (!html.trim()) {
      toast.error("Email content is missing.");
      return;
    }
    setSending(true);
    try {
      const response = await fetch(`/api/partners/${partnerId}/stall-communication`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject,
          recipients,
          html,
          allocationFingerprint,
          partnerUpdatedAt,
          sendIdempotencyKey,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        warning?: string;
        deduplicated?: boolean;
      } | null;
      if (!response.ok) {
        toast.error("Stall communication not sent", {
          description: body?.error || "The email could not be sent.",
        });
        return;
      }
      if (body?.warning) {
        toast.warning("Email sent — history not saved", { description: body.warning });
      } else {
        toast.success(
          body?.deduplicated ? "Stall communication already sent" : "Stall communication sent",
          { description: recipients }
        );
      }
      onOpenChange(false);
      onSent?.();
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4" style={{ borderColor: LINE.subtle }}>
          <DialogTitle style={{ color: INK.primary }}>
            Send stall communication
          </DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-6 py-4">
          {error ? (
            <p className="text-sm font-medium text-red-600">{error}</p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="stall-email-recipients">Recipients</Label>
              <Textarea
                id="stall-email-recipients"
                rows={2}
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
                placeholder="partner@example.com"
                disabled={loading || sending}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="stall-email-subject">Subject</Label>
              <Input
                id="stall-email-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                disabled={loading || sending}
              />
            </div>
          </div>
          <div
            className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2"
            style={{ borderColor: LINE.subtle, background: PAPER.muted }}
          >
            <span className="text-xs font-semibold" style={{ color: INK.muted }}>
              Formatting
            </span>
            {(
              [
                ["bold", "Bold"],
                ["italic", "Italic"],
                ["underline", "Underline"],
                ["insertUnorderedList", "List"],
                ["createLink", "Link"],
              ] as const
            ).map(([cmd, label]) => (
              <Button
                key={cmd}
                type="button"
                size="sm"
                variant="outline"
                className="h-8"
                disabled={loading || sending}
                onClick={() => {
                  if (cmd === "createLink") {
                    const url = window.prompt("Link URL (https://…)");
                    if (url?.trim()) execOnFrame(iframeRef.current, cmd, url.trim());
                    return;
                  }
                  execOnFrame(iframeRef.current, cmd);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="min-h-[360px] flex-1 overflow-hidden rounded-xl border" style={{ borderColor: LINE.subtle }}>
            {loading ? (
              <div className="flex h-[360px] items-center justify-center gap-2 text-sm" style={{ color: INK.muted }}>
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading draft…
              </div>
            ) : (
              <iframe
                ref={iframeRef}
                title="Stall allocation email preview"
                className="h-[min(58vh,640px)] w-full bg-white"
                sandbox="allow-same-origin"
                onLoad={() => {
                  const doc = iframeRef.current?.contentDocument;
                  if (!doc?.body) return;
                  doc.body.contentEditable = "true";
                }}
              />
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t px-6 py-4" style={{ borderColor: LINE.subtle }}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={loading || sending || Boolean(error)}
            className="text-white hover:opacity-90"
            style={{ backgroundColor: BRAND[700] }}
            onClick={() => void send()}
          >
            {sending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Sending…
              </>
            ) : (
              "Send email"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}