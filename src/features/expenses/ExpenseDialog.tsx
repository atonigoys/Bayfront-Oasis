import { useMutation } from "@tanstack/react-query";
import { FileText, Paperclip, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, MoneyInput, Select, Textarea } from "@/components/ui/input";
import { fieldErrors } from "@/features/menu/forms";
import { expenseCategories, expenseCategoryLabels, paymentMethodLabels, paymentMethods } from "@/lib/constants";
import { todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/money";
import type { Expense, ExpenseCategory, PaymentMethod } from "@/types/domain";
import {
  createExpense,
  expenseSchema,
  formatFileSize,
  invalidateExpenses,
  RECEIPT_TYPES,
  receiptProblem,
  removeReceipt,
  toExpenseRow,
  updateExpense,
  uploadReceipt,
} from "./api";
import { ReceiptViewer } from "./ReceiptViewer";

interface ExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The expense to edit, or null to record a new one. */
  expense: Expense | null;
  /** Category preselected for a new expense, e.g. the one being filtered on. */
  defaultCategory?: ExpenseCategory | null;
}

/** Record or edit one expense, with an optional receipt, invoice or other supporting document. */
export function ExpenseDialog({ open, onOpenChange, expense, defaultCategory }: ExpenseDialogProps) {
  const [date, setDate] = React.useState(todayInManila());
  const [category, setCategory] = React.useState<ExpenseCategory | "">("");
  const [description, setDescription] = React.useState("");
  const [payee, setPayee] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState<PaymentMethod>("cash");
  const [referenceNo, setReferenceNo] = React.useState("");
  const [notes, setNotes] = React.useState("");
  /** A newly chosen document, uploaded when the expense is saved. */
  const [file, setFile] = React.useState<File | null>(null);
  /** The stored document should be removed on save. */
  const [removeStored, setRemoveStored] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setDate(expense?.expense_date ?? todayInManila());
    setCategory(expense?.category ?? defaultCategory ?? "");
    setDescription(expense?.description ?? "");
    setPayee(expense?.payee ?? "");
    setAmount(expense ? Number(expense.amount).toFixed(2) : "");
    setMethod(expense?.payment_method ?? "cash");
    setReferenceNo(expense?.reference_no ?? "");
    setNotes(expense?.notes ?? "");
    setFile(null);
    setRemoveStored(false);
    setFileError(null);
    setErrors({});
    setFormError(null);
    // Keyed on the id: a background refetch must not overwrite what is being typed.
  }, [open, expense?.id]);

  const storedPath = expense?.receipt_path ?? null;
  const showStored = Boolean(storedPath) && !removeStored && !file;

  const save = useMutation({
    mutationFn: async () => {
      const parsed = expenseSchema.safeParse({
        expense_date: date,
        category,
        description,
        payee,
        amount,
        payment_method: method,
        reference_no: referenceNo,
        notes,
      });
      if (!parsed.success) {
        setErrors(fieldErrors(parsed.error));
        return null;
      }
      setErrors({});
      const row = toExpenseRow(parsed.data);

      // The document is stored first; if the expense then fails to save, it is taken out again.
      const uploaded = file ? await uploadReceipt(file) : null;
      if (uploaded) {
        row.receipt_path = uploaded.path;
        row.receipt_name = uploaded.name;
      } else if (removeStored || !expense) {
        row.receipt_path = null;
        row.receipt_name = null;
      }

      let saved: Expense;
      try {
        saved = expense ? await updateExpense(expense.id, row) : await createExpense(row);
      } catch (error) {
        if (uploaded) await removeReceipt(uploaded.path).catch(() => undefined);
        throw error;
      }

      // The document this one replaced, or that was removed, is no longer referenced.
      if (storedPath && (uploaded || removeStored)) {
        await removeReceipt(storedPath).catch((error) => {
          console.warn("An old expense document could not be deleted from storage.", error);
        });
      }
      return saved;
    },
    onSuccess: async (saved) => {
      if (!saved) return;
      await invalidateExpenses();
      toast.success(
        expense ? `The ${formatPeso(saved.amount)} expense was updated.` : `${formatPeso(saved.amount)} expense recorded.`,
      );
      onOpenChange(false);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  const [viewing, setViewing] = React.useState(false);

  function chooseFile(chosen: File | undefined) {
    if (fileInput.current) fileInput.current.value = "";
    if (!chosen) return;
    const problem = receiptProblem(chosen);
    if (problem) {
      setFileError(problem);
      return;
    }
    setFileError(null);
    setFile(chosen);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    save.mutate();
  }

  const needsReference = method === "gcash" || method === "bank_transfer";

  return (
    <Dialog open={open} onOpenChange={(next) => (save.isPending ? undefined : onOpenChange(next))}>
      <DialogContent size="md">
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogHeader
            title={expense ? "Edit expense" : "Record an expense"}
            description="Money the business paid out. It is subtracted from revenue when net profit is estimated."
          />
          <DialogBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date" error={errors.expense_date}>
                {(p) => <Input {...p} type="date" value={date} max={todayInManila()} onChange={(e) => setDate(e.target.value)} />}
              </Field>
              <Field label="Amount" error={errors.amount}>
                {(p) => <MoneyInput {...p} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus={!expense} />}
              </Field>
            </div>
            <Field label="Category" error={errors.category}>
              {(p) => (
                <Select {...p} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory | "")}>
                  <option value="" disabled>
                    Choose a category
                  </option>
                  {expenseCategories.map((c) => (
                    <option key={c} value={c}>
                      {expenseCategoryLabels[c]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Description" error={errors.description} hint="What was paid for.">
              {(p) => <Input {...p} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} autoComplete="off" />}
            </Field>
            <Field label="Paid to" optional error={errors.payee} hint="The supplier, company or person.">
              {(p) => <Input {...p} value={payee} onChange={(e) => setPayee(e.target.value)} maxLength={160} autoComplete="off" />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Paid by" error={errors.payment_method}>
                {(p) => (
                  <Select {...p} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {paymentMethodLabels[m]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field
                label="Reference number"
                optional
                error={errors.reference_no}
                hint={needsReference ? "From the transfer or GCash receipt." : "Receipt or invoice number."}
              >
                {(p) => <Input {...p} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} maxLength={120} autoComplete="off" />}
              </Field>
            </div>
            <Field label="Notes" optional error={errors.notes}>
              {(p) => <Textarea {...p} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />}
            </Field>

            <div className="space-y-2 border-t border-line pt-4">
              <p className="text-[13px] font-medium text-charcoal">
                Supporting document<span className="ml-1.5 font-normal text-faint">optional</span>
              </p>
              <input
                ref={fileInput}
                type="file"
                accept={Object.keys(RECEIPT_TYPES).join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-label="Supporting document file"
                onChange={(e) => chooseFile(e.target.files?.[0])}
              />
              {file ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sm border border-line-strong bg-ivory/60 px-3 py-2.5">
                  <FileText className="size-4 shrink-0 text-muted" aria-hidden />
                  <p className="min-w-0 flex-1 text-sm text-charcoal">
                    <span className="block truncate font-medium">{file.name}</span>
                    <span className="block text-xs text-muted">
                      {formatFileSize(file.size)} · uploaded when you save{storedPath ? ", replacing the current document" : ""}
                    </span>
                  </p>
                  <Button variant="ghost" size="sm" onClick={() => setFile(null)}>
                    <Trash2 aria-hidden />
                    Remove
                  </Button>
                </div>
              ) : showStored && storedPath ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sm border border-line-strong bg-ivory/60 px-3 py-2.5">
                  <FileText className="size-4 shrink-0 text-muted" aria-hidden />
                  <p className="min-w-0 flex-1 truncate text-sm font-medium text-charcoal">{expense?.receipt_name || "Attached document"}</p>
                  <Button variant="outline" size="sm" onClick={() => setViewing(true)}>
                    View
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>
                    Replace
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setRemoveStored(true)}>
                    <Trash2 aria-hidden />
                    Remove
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                    <Paperclip aria-hidden />
                    Attach a receipt or invoice
                  </Button>
                  <span className="text-xs text-faint">Image or PDF, up to 10 MB. Only administrators can open it.</span>
                </div>
              )}
              {removeStored && storedPath && !file ? (
                <p className="text-[13px] text-muted">
                  The current document will be deleted when you save.{" "}
                  <button type="button" className="text-gold-deep underline-offset-4 hover:underline" onClick={() => setRemoveStored(false)}>
                    Keep it
                  </button>
                </p>
              ) : null}
              {fileError ? (
                <p role="alert" className="text-[13px] leading-snug text-danger">
                  {fileError}
                </p>
              ) : null}
            </div>
            <FormError message={formError} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {expense ? "Save changes" : "Record expense"}
            </Button>
          </DialogFooter>
        </form>
        <ReceiptViewer
          document={storedPath ? { path: storedPath, name: expense?.receipt_name ?? null } : null}
          open={viewing}
          onOpenChange={setViewing}
        />
      </DialogContent>
    </Dialog>
  );
}
