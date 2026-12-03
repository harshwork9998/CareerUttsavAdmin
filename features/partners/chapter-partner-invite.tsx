"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Copy, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  FieldError,
  fieldErrorClass,
} from "@/components/shared/form-field-error";
import {
  BRAND,
  INK,
  LINE,
  PAPER,
  displayClass,
} from "@/features/dashboard/dashboard-ui";
import {
  PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH,
} from "@/lib/partner-portal-temporary-password";
import { cn } from "@/lib/utils";

export function ChapterPartnerInvite(props: {
  inviteEmail: string;
  setInviteEmail: (value: string) => void;
  login: string;
  setLogin: (value: string) => void;
  temporaryPasswordDraft: string;
  setTemporaryPasswordDraft: (value: string) => void;
  savedTemporaryPassword: string;
  passwordUnsaved: boolean;
  accessEnabled: boolean;
  passwordSet: boolean;
  passwordChangeRequired: boolean;
  onGeneratePassword: () => void;
  onSavePassword: () => void;
  onSendEmail: () => void;
  onSetAccess: (enabled: boolean) => void;
  pending: boolean;
  errors: Record<string, string>;
  notice?: string;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [replaceDialogOpen, setReplaceDialogOpen] = useState(false);
  const [pendingReplaceAction, setPendingReplaceAction] = useState<
    "generate" | "save" | null
  >(null);

  const copyPassword = async () => {
    if (!props.savedTemporaryPassword) {
      toast.error("Save the password before copying");
      return;
    }
    if (props.passwordUnsaved) {
      toast.error("Save your edits before copying");
      return;
    }
    try {
      await navigator.clipboard.writeText(props.savedTemporaryPassword);
      toast.success("Temporary password copied");
    } catch {
      toast.error("Could not copy");
    }
  };

  const runWithReplaceGuard = (action: "generate" | "save", run: () => void) => {
    if (props.passwordSet) {
      setPendingReplaceAction(action);
      setReplaceDialogOpen(true);
      return;
    }
    run();
  };

  const confirmReplace = () => {
    const action = pendingReplaceAction;
    setReplaceDialogOpen(false);
    setPendingReplaceAction(null);
    if (action === "generate") props.onGeneratePassword();
    else if (action === "save") props.onSavePassword();
  };

  const handleSend = () => {
    if (props.passwordUnsaved) {
      toast.error("Save the password before sending the access email.");
      return;
    }
    if (!props.savedTemporaryPassword) {
      toast.error("Generate or save a password before sending.");
      return;
    }
    props.onSendEmail();
  };

  const canSave =
    props.temporaryPasswordDraft.trim().length >=
      PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH &&
    (props.passwordUnsaved || !props.passwordSet);

  return (
    <div className="space-y-6">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[28px] border p-6 sm:p-8"
        style={{
          borderColor: LINE.subtle,
          background: `radial-gradient(120% 90% at 0% 0%, ${BRAND[50]} 0%, ${PAPER.surface} 55%)`,
        }}
      >
        <p
          className="text-[11px] font-semibold tracking-[0.18em] uppercase"
          style={{ color: BRAND[700] }}
        >
          Partner Portal Access
        </p>
        <h3
          className={cn(displayClass, "mt-2 text-2xl font-bold sm:text-3xl")}
          style={{ color: INK.primary }}
        >
          Portal login
        </h3>
        <p className="mt-2 text-sm leading-relaxed" style={{ color: INK.secondary }}>
          Generate or enter a temporary password, save it, then send the access
          email. The saved password is visible only in this session until you
          leave the page.
        </p>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: LINE.subtle, background: PAPER.muted }}
          >
            <div className="mb-3 flex items-center gap-2">
              <KeyRound className="h-4 w-4" style={{ color: BRAND[700] }} />
              <p className="text-sm font-semibold" style={{ color: INK.primary }}>
                Login ID
              </p>
            </div>
            <div
              className="space-y-1.5"
              data-field-error={props.errors.login ? "true" : undefined}
            >
              <Label>Login ID</Label>
              <Input
                type="email"
                value={props.login}
                onChange={(event) => props.setLogin(event.target.value)}
                className={fieldErrorClass(props.errors.login, "bg-white")}
                aria-invalid={Boolean(props.errors.login)}
              />
              <FieldError message={props.errors.login} />
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt style={{ color: INK.muted }}>Access</dt>
                <dd className="font-semibold" style={{ color: INK.primary }}>
                  {props.accessEnabled ? "Active" : "Disabled"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt style={{ color: INK.muted }}>Password</dt>
                <dd className="font-semibold" style={{ color: INK.primary }}>
                  {props.passwordSet ? "Set" : "Not set"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt style={{ color: INK.muted }}>First login</dt>
                <dd className="font-semibold" style={{ color: INK.primary }}>
                  {!props.passwordSet
                    ? "—"
                    : props.passwordChangeRequired
                      ? "Password change required"
                      : "Password changed"}
                </dd>
              </div>
            </dl>
          </div>

          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: LINE.subtle, background: PAPER.muted }}
          >
            <div className="mb-3 flex items-center gap-2">
              <Mail className="h-4 w-4" style={{ color: BRAND[700] }} />
              <p className="text-sm font-semibold" style={{ color: INK.primary }}>
                Send to
              </p>
            </div>
            <div
              className="space-y-1.5"
              data-field-error={props.errors.inviteEmail ? "true" : undefined}
            >
              <Label>Email</Label>
              <Input
                type="email"
                value={props.inviteEmail}
                onChange={(event) => props.setInviteEmail(event.target.value)}
                className={fieldErrorClass(props.errors.inviteEmail, "bg-white")}
                aria-invalid={Boolean(props.errors.inviteEmail)}
              />
              <FieldError message={props.errors.inviteEmail} />
              <p className="text-xs" style={{ color: INK.muted }}>
                Where the access email is sent. This address is not a second login.
              </p>
            </div>
            <div className="mt-4 space-y-2">
              <Label>Temporary password</Label>
              <div className="flex gap-2">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={props.temporaryPasswordDraft}
                  onChange={(event) =>
                    props.setTemporaryPasswordDraft(event.target.value)
                  }
                  className="bg-white font-mono"
                  autoComplete="new-password"
                  placeholder={`At least ${PARTNER_PORTAL_TEMP_PASSWORD_MIN_LENGTH} characters`}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <FieldError message={props.errors.password} />
              {props.passwordUnsaved ? (
                <p className="text-xs font-medium" style={{ color: BRAND[700] }}>
                  Unsaved changes — save before sending the access email.
                </p>
              ) : props.savedTemporaryPassword ? (
                <p className="text-xs" style={{ color: INK.muted }}>
                  Password saved and ready to send.
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={props.pending}
            onClick={() =>
              runWithReplaceGuard("generate", props.onGeneratePassword)
            }
          >
            {props.passwordSet ? "Reset Password" : "Generate Password"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={props.pending || !canSave}
            onClick={() => runWithReplaceGuard("save", props.onSavePassword)}
          >
            Save Password
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={
              props.pending ||
              !props.savedTemporaryPassword ||
              props.passwordUnsaved
            }
            onClick={() => void copyPassword()}
          >
            <Copy className="mr-2 h-4 w-4" />
            Copy Password
          </Button>
          <Button
            type="button"
            disabled={
              props.pending ||
              !props.savedTemporaryPassword ||
              props.passwordUnsaved ||
              !props.accessEnabled
            }
            onClick={handleSend}
          >
            Send Access Email
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={props.pending || !props.accessEnabled}
            onClick={() => props.onSetAccess(false)}
          >
            Disable Access
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={props.pending || props.accessEnabled}
            onClick={() => props.onSetAccess(true)}
          >
            Enable Access
          </Button>
        </div>
        {props.notice ? (
          <p className="mt-3 text-sm" style={{ color: INK.secondary }}>
            {props.notice}
          </p>
        ) : null}
        <div
          className="mt-4 flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs"
          style={{ background: BRAND[50], color: INK.secondary }}
        >
          <ShieldCheck
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            style={{ color: BRAND[700] }}
          />
          A temporary password must be changed on first login. Replacing a
          password signs the partner out. Saving does not send email.
        </div>
      </motion.section>

      <AlertDialog open={replaceDialogOpen} onOpenChange={setReplaceDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace portal password?</AlertDialogTitle>
            <AlertDialogDescription>
              This will invalidate the previous password and end active partner
              sessions. The partner must change the password on next login.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setPendingReplaceAction(null);
              }}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmReplace}>
              Replace password
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}