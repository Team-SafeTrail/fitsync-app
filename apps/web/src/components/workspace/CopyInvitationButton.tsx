"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export default function CopyInvitationButton({
  value,
  label = "Sao chép link",
  copiedLabel = "Đã sao chép",
  className = "workspace-button workspace-button-primary",
  fallbackInputId = "created-invitation",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  fallbackInputId?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      const input = document.getElementById(fallbackInputId) as HTMLInputElement | null;
      input?.focus();
      input?.select();
      if (!input || !document.execCommand("copy")) return;
      setCopied(true);
    }
    window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <button className={className} type="button" onClick={copyInvitation}>
      {copied ? <Check size={16} /> : <Copy size={16} />}
      {copied ? copiedLabel : label}
    </button>
  );
}
