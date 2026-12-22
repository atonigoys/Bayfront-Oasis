import { Check, Plus } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Badge, EmptyState, ErrorState, LoadingBlock, SampleBadge } from "@/components/ui/display";
import { SearchInput } from "@/components/ui/input";
import { useEventPackages, useEventTypes, useMenu } from "@/features/content/api";
import { priceBasisLabels } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import type { EventPackage, Product } from "@/types/domain";

interface MenuPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Adds one of the product to the transaction. The dialog stays open for the next item. */
  onAdd: (product: Product) => void;
  /** Quantity of each product already on the transaction, by product id. */
  quantities: Record<string, number>;
}

/** Pick items from the menu, by search or by category. Each click adds one. */
export function MenuPickerDialog({ open, onOpenChange, onAdd, quantities }: MenuPickerDialogProps) {
  const menu = useMenu();
  const [term, setTerm] = React.useState("");

  React.useEffect(() => {
    if (open) setTerm("");
  }, [open]);

  const needle = term.trim().toLowerCase();
  const groups = React.useMemo(() => {
    const categories = menu.data ?? [];
    return categories
      .map((category) => ({
        category,
        products: needle
          ? category.products.filter(
              (p) =>
                p.name.toLowerCase().includes(needle) ||
                p.description.toLowerCase().includes(needle) ||
                category.name.toLowerCase().includes(needle),
            )
          : category.products,
      }))
      .filter((group) => group.products.length > 0);
  }, [menu.data, needle]);

  const productCount = (menu.data ?? []).reduce((sum, c) => sum + c.products.length, 0);
  const onTransaction = Object.values(quantities).reduce((sum, n) => sum + n, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader title="Add from the menu" description="Select an item to add one. Select it again to add another." />
        <div className="shrink-0 border-b border-line px-5 py-3 sm:px-6">
          <SearchInput
            value={term}
            onValueChange={setTerm}
            placeholder="Search the menu"
            aria-label="Search the menu"
            autoFocus
          />
        </div>
        <DialogBody className="px-2 py-2 sm:px-3">
          {menu.isPending ? (
            <LoadingBlock label="Loading the menu" />
          ) : menu.isError ? (
            <ErrorState error={menu.error} onRetry={() => void menu.refetch()} title="The menu could not be loaded" />
          ) : productCount === 0 ? (
            <EmptyState
              title="The menu has no items yet"
              description="Add menu items first, or close this and add a custom line instead."
              action={
                <Button asChild variant="outline">
                  <Link to="/admin/menu">Go to Menu</Link>
                </Button>
              }
            />
          ) : groups.length === 0 ? (
            <EmptyState title={`Nothing on the menu matches "${term.trim()}"`} className="py-10" />
          ) : (
            groups.map(({ category, products }) => (
              <section key={category.id} className="mb-2" aria-label={category.name}>
                <h3 className="px-3 pb-1 pt-3 text-xs font-medium text-muted">{category.name}</h3>
                <ul>
                  {products.map((product) => {
                    const quantity = quantities[product.id] ?? 0;
                    return (
                      <li key={product.id}>
                        <button
                          type="button"
                          onClick={() => onAdd(product)}
                          className="flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left transition-colors hover:bg-ivory focus-visible:bg-ivory"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-sm font-medium text-charcoal">{product.name}</span>
                              {!product.is_available ? <Badge tone="warning">Not available today</Badge> : null}
                              {product.is_sample ? <SampleBadge /> : null}
                            </span>
                            {product.description ? (
                              <span className="mt-0.5 block truncate text-xs text-muted">{product.description}</span>
                            ) : null}
                          </span>
                          <span className="tnum shrink-0 text-sm text-charcoal">{formatPeso(product.price)}</span>
                          <span
                            className={cn(
                              "tnum inline-flex w-14 shrink-0 items-center justify-end gap-1 text-xs",
                              quantity > 0 ? "font-medium text-success" : "text-faint",
                            )}
                          >
                            {quantity > 0 ? (
                              <>
                                <Check className="size-3.5" aria-hidden />
                                <span>× {quantity}</span>
                                <span className="sr-only">on this transaction</span>
                              </>
                            ) : (
                              <>
                                <Plus className="size-3.5" aria-hidden />
                                <span>Add</span>
                              </>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </DialogBody>
        <DialogFooter className="sm:justify-between">
          <p className="text-[13px] text-muted" aria-live="polite">
            {onTransaction > 0
              ? `${plural(onTransaction, "menu item")} on this transaction`
              : "No menu items on this transaction yet"}
          </p>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface PackagePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Adds the package as a line and closes the dialog. */
  onAdd: (pkg: EventPackage, eventTypeName: string | null) => void;
}

/** Pick an event package. A package with no set price is added with the price left for the user to enter. */
export function PackagePickerDialog({ open, onOpenChange, onAdd }: PackagePickerDialogProps) {
  const packages = useEventPackages({ activeOnly: true });
  const eventTypes = useEventTypes();

  const groups = React.useMemo(() => {
    const names = new Map((eventTypes.data ?? []).map((t) => [t.id, t]));
    const byType = new Map<string, EventPackage[]>();
    for (const pkg of packages.data ?? []) {
      const list = byType.get(pkg.event_type_id) ?? [];
      list.push(pkg);
      byType.set(pkg.event_type_id, list);
    }
    return [...byType.entries()]
      .map(([typeId, list]) => ({ typeId, type: names.get(typeId) ?? null, packages: list }))
      .sort((a, b) => (a.type?.sort_order ?? 9999) - (b.type?.sort_order ?? 9999));
  }, [packages.data, eventTypes.data]);

  const pending = packages.isPending || eventTypes.isPending;
  const error = packages.error ?? eventTypes.error;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader
          title="Add an event package"
          description="The package is added as one line. You can change its description, quantity and price afterwards."
        />
        <DialogBody className="px-2 py-2 sm:px-3">
          {pending ? (
            <LoadingBlock label="Loading packages" />
          ) : error ? (
            <ErrorState
              error={error}
              onRetry={() => {
                void packages.refetch();
                void eventTypes.refetch();
              }}
              title="The packages could not be loaded"
            />
          ) : groups.length === 0 ? (
            <EmptyState
              title="No event packages have been set up"
              description="Create packages first, or close this and add a custom line with the agreed price."
              action={
                <Button asChild variant="outline">
                  <Link to="/admin/packages">Go to Event packages</Link>
                </Button>
              }
            />
          ) : (
            groups.map((group) => (
              <section key={group.typeId} className="mb-2" aria-label={group.type?.name ?? "Other packages"}>
                <h3 className="px-3 pb-1 pt-3 text-xs font-medium text-muted">{group.type?.name ?? "Other packages"}</h3>
                <ul>
                  {group.packages.map((pkg) => {
                    const guests =
                      pkg.min_guests && pkg.max_guests
                        ? `${pkg.min_guests}–${pkg.max_guests} guests`
                        : pkg.max_guests
                          ? `Up to ${pkg.max_guests} guests`
                          : pkg.min_guests
                            ? `From ${pkg.min_guests} guests`
                            : null;
                    return (
                      <li key={pkg.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onAdd(pkg, group.type?.name ?? null);
                            onOpenChange(false);
                          }}
                          className="flex w-full items-start gap-3 rounded-sm px-3 py-2.5 text-left transition-colors hover:bg-ivory focus-visible:bg-ivory"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-sm font-medium text-charcoal">{pkg.name}</span>
                              {pkg.is_sample ? <SampleBadge /> : null}
                            </span>
                            {guests ? <span className="mt-0.5 block text-xs text-muted">{guests}</span> : null}
                          </span>
                          <span className="shrink-0 text-right text-sm">
                            {pkg.price === null ? (
                              <span className="text-muted">Price on request</span>
                            ) : (
                              <>
                                <span className="tnum text-charcoal">{formatPeso(pkg.price)}</span>
                                <span className="block text-xs text-muted">{priceBasisLabels[pkg.price_basis]}</span>
                              </>
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
