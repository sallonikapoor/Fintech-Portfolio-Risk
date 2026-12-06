"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ConfirmReset({ onConfirm, pending }: { onConfirm: () => void; pending: boolean }) {
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger render={<Button variant="outline" size="sm" disabled={pending} />}>
        <RotateCcw aria-hidden />
        {pending ? "Resetting…" : "Reset to default"}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/40" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background p-5 shadow-lg">
          <AlertDialog.Title className="text-base font-semibold">Reset to the default portfolio?</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
            This discards the saved custom portfolio and any unsaved edits, and restores the original 25 seeded
            holdings. Every page recomputes for the default book.
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Close render={<Button variant="outline" size="sm" />}>Cancel</AlertDialog.Close>
            <AlertDialog.Close render={<Button variant="destructive" size="sm" />} onClick={onConfirm}>
              Reset portfolio
            </AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
