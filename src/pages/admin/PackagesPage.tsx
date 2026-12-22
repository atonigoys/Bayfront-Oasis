import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Copy, Ellipsis, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, SampleBadge, Table, TD, TH, THead, TR } from "@/components/ui/display";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Switch,
} from "@/components/ui/menus";
import { useAuth } from "@/features/auth/AuthProvider";
import { useEventPackages, useEventTypes } from "@/features/content/api";
import { guestRange } from "@/features/menu/forms";
import { NoticeDialog } from "@/features/menu/NoticeDialog";
import { moved, nextSortOrder, persistOrder } from "@/features/menu/order";
import {
  countEventTypeUse,
  countPackageUse,
  deleteEventType,
  deletePackage,
  eventTypesQueryKey,
  invalidatePackages,
  packagesQueryKey,
  type RecordUse,
  updateEventType,
  updatePackage,
} from "@/features/packages/api";
import { EventTypeDialog } from "@/features/packages/EventTypeDialog";
import { PackageDialog } from "@/features/packages/PackageDialog";
import { eventStockImages, priceBasisLabels } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { removeUploadedImage } from "@/lib/images";
import { formatPeso } from "@/lib/money";
import { qk } from "@/lib/query";
import { cn, plural } from "@/lib/utils";
import type { EventPackage, EventType } from "@/types/domain";

function describeUse(use: RecordUse): string {
  const parts: string[] = [];
  if (use.reservations > 0) parts.push(plural(use.reservations, "reservation"));
  if (use.saleLines > 0) parts.push(`${plural(use.saleLines, "line")} on sales transactions`);
  return parts.join(" and ");
}

/** The celebrations the venue hosts and the packages offered for each. Administrators edit; staff read. */
export default function PackagesPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const typesQuery = useEventTypes();
  const packagesQuery = useEventPackages();

  const [typeDialog, setTypeDialog] = React.useState<{ open: boolean; eventType: EventType | null }>({
    open: false,
    eventType: null,
  });
  const [packageDialog, setPackageDialog] = React.useState<{
    open: boolean;
    pkg: EventPackage | null;
    copyFrom: EventPackage | null;
    eventTypeId: string | null;
  }>({ open: false, pkg: null, copyFrom: null, eventTypeId: null });
  const [typeToDelete, setTypeToDelete] = React.useState<EventType | null>(null);
  const [typeInUse, setTypeInUse] = React.useState<{ eventType: EventType; use: RecordUse } | null>(null);
  const [packageToDelete, setPackageToDelete] = React.useState<EventPackage | null>(null);
  const [packageInUse, setPackageInUse] = React.useState<{ pkg: EventPackage; use: RecordUse } | null>(null);

  const eventTypes = typesQuery.data ?? [];
  const packages = packagesQuery.data ?? [];
  const packagesFor = (eventTypeId: string) => packages.filter((pkg) => pkg.event_type_id === eventTypeId);
  const activeCount = packages.filter((pkg) => pkg.is_active).length;

  // --- Instant switches ---------------------------------------------------------------
  const togglePublished = useMutation({
    mutationFn: (input: { eventType: EventType; is_published: boolean }) =>
      updateEventType(input.eventType.id, { is_published: input.is_published }),
    onMutate: async ({ eventType, is_published }) => {
      await queryClient.cancelQueries({ queryKey: qk.eventTypes });
      const previous = queryClient.getQueryData<EventType[]>(eventTypesQueryKey);
      queryClient.setQueryData<EventType[]>(eventTypesQueryKey, (current) =>
        current?.map((type) => (type.id === eventType.id ? { ...type, is_published } : type)),
      );
      return { previous };
    },
    onError: (error, { eventType }, context) => {
      if (context?.previous) queryClient.setQueryData(eventTypesQueryKey, context.previous);
      toast.error(`${eventType.name} was not changed. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidatePackages(),
  });

  const toggleActive = useMutation({
    mutationFn: (input: { pkg: EventPackage; is_active: boolean }) => updatePackage(input.pkg.id, { is_active: input.is_active }),
    onMutate: async ({ pkg, is_active }) => {
      await queryClient.cancelQueries({ queryKey: qk.packages });
      const previous = queryClient.getQueryData<EventPackage[]>(packagesQueryKey);
      queryClient.setQueryData<EventPackage[]>(packagesQueryKey, (current) =>
        current?.map((row) => (row.id === pkg.id ? { ...row, is_active } : row)),
      );
      return { previous };
    },
    onError: (error, { pkg }, context) => {
      if (context?.previous) queryClient.setQueryData(packagesQueryKey, context.previous);
      toast.error(`${pkg.name} was not changed. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidatePackages(),
  });

  // --- Ordering -------------------------------------------------------------------------
  const reorderTypes = useMutation({
    mutationFn: (rows: EventType[]) => persistOrder("event_types", rows),
    onMutate: async (rows) => {
      await queryClient.cancelQueries({ queryKey: qk.eventTypes });
      const previous = queryClient.getQueryData<EventType[]>(eventTypesQueryKey);
      queryClient.setQueryData<EventType[]>(eventTypesQueryKey, rows.map((row, index) => ({ ...row, sort_order: index })));
      return { previous };
    },
    onError: (error, _rows, context) => {
      if (context?.previous) queryClient.setQueryData(eventTypesQueryKey, context.previous);
      toast.error(`The order was not saved. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidatePackages(),
  });

  const reorderPackages = useMutation({
    mutationFn: (input: { eventTypeId: string; rows: EventPackage[] }) => persistOrder("event_packages", input.rows),
    onMutate: async ({ eventTypeId, rows }) => {
      await queryClient.cancelQueries({ queryKey: qk.packages });
      const previous = queryClient.getQueryData<EventPackage[]>(packagesQueryKey);
      queryClient.setQueryData<EventPackage[]>(packagesQueryKey, (current) => {
        if (!current) return current;
        const others = current.filter((pkg) => pkg.event_type_id !== eventTypeId);
        return [...others, ...rows.map((row, index) => ({ ...row, sort_order: index }))];
      });
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(packagesQueryKey, context.previous);
      toast.error(`The order was not saved. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidatePackages(),
  });

  // --- Deleting: check what names the record first ----------------------------------------
  const checkTypeUse = useMutation({
    mutationFn: async (eventType: EventType) => ({
      eventType,
      use: await countEventTypeUse(
        eventType.id,
        packagesFor(eventType.id).map((pkg) => pkg.id),
      ),
    }),
    onSuccess: ({ eventType, use }) => {
      if (use.reservations > 0 || use.saleLines > 0) setTypeInUse({ eventType, use });
      else setTypeToDelete(eventType);
    },
    onError: (e) => toast.error(`Reservations could not be checked. ${getErrorMessage(e)}`),
  });

  const checkPackageUse = useMutation({
    mutationFn: async (pkg: EventPackage) => ({ pkg, use: await countPackageUse([pkg.id]) }),
    onSuccess: ({ pkg, use }) => {
      if (use.reservations > 0 || use.saleLines > 0) setPackageInUse({ pkg, use });
      else setPackageToDelete(pkg);
    },
    onError: (e) => toast.error(`Reservations could not be checked. ${getErrorMessage(e)}`),
  });

  const loading = typesQuery.isPending || packagesQuery.isPending;
  const failed = typesQuery.isError ? typesQuery.error : packagesQuery.isError ? packagesQuery.error : null;

  return (
    <>
      <PageHeader
        title="Event packages"
        description="The celebrations the venue hosts and the packages offered for each. What is entered here is what guests see on the website and what staff choose from when taking a reservation."
        actions={
          isAdmin ? (
            <>
              <Button variant="outline" onClick={() => setTypeDialog({ open: true, eventType: null })}>
                <Plus aria-hidden />
                Add event type
              </Button>
              <Button
                onClick={() => setPackageDialog({ open: true, pkg: null, copyFrom: null, eventTypeId: null })}
                disabled={eventTypes.length === 0}
              >
                <Plus aria-hidden />
                Add package
              </Button>
            </>
          ) : undefined
        }
      />

      {!isAdmin ? (
        <p className="mb-4 rounded-sm border border-line bg-white px-4 py-3 text-sm text-muted">
          Only administrators can change packages. You can read them here while taking a reservation.
        </p>
      ) : null}

      {loading ? (
        <LoadingBlock label="Loading packages" className="min-h-64" />
      ) : failed ? (
        <ErrorState
          error={failed}
          onRetry={() => {
            void typesQuery.refetch();
            void packagesQuery.refetch();
          }}
        />
      ) : eventTypes.length === 0 ? (
        <Card>
          <EmptyState
            title="No event types yet"
            description={
              isAdmin
                ? "Add the kinds of celebrations the venue hosts, then the packages offered for each."
                : "An administrator has not added any event types."
            }
            action={
              isAdmin ? (
                <Button onClick={() => setTypeDialog({ open: true, eventType: null })}>
                  <Plus aria-hidden />
                  Add an event type
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          <p className="mb-4 text-[13px] text-muted">
            <span className="tnum font-medium text-charcoal">{plural(packages.length, "package")}</span> across{" "}
            {plural(eventTypes.length, "event type")}
            {packages.length > 0 ? `, ${activeCount.toLocaleString("en-PH")} active` : ""}.
          </p>
          <div className="space-y-5">
            {eventTypes.map((eventType, typeIndex) => {
              const rows = packagesFor(eventType.id);
              const stock = eventStockImages[eventType.slug];
              const image = eventType.image_url ?? stock ?? null;
              const capacity = guestRange(eventType.min_guests, eventType.max_guests);
              return (
                <Card key={eventType.id} role="region" aria-label={eventType.name}>
                  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-4 pb-4 pt-4 sm:px-5">
                    <div className="flex min-w-0 gap-4">
                      {image ? (
                        <img
                          src={image}
                          alt=""
                          loading="lazy"
                          className="hidden h-16 w-24 shrink-0 rounded-xs border border-line object-cover sm:block"
                        />
                      ) : (
                        <span className="hidden h-16 w-24 shrink-0 rounded-xs border border-line bg-sand sm:block" aria-hidden />
                      )}
                      <div className="min-w-0">
                        <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] font-semibold text-charcoal">
                          {eventType.name}
                          {!eventType.is_published ? <Badge tone="neutral">Hidden from website</Badge> : null}
                        </h2>
                        {eventType.summary ? (
                          <p className="mt-0.5 max-w-2xl text-[13px] leading-snug text-muted">{eventType.summary}</p>
                        ) : null}
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                          <span>{capacity ?? "Guest capacity not set"}</span>
                          {!eventType.image_url && stock ? <span>Placeholder stock photo</span> : null}
                          {!eventType.image_url && !stock ? <span>No photo</span> : null}
                          {eventType.is_published ? (
                            <a
                              href={`/events/${eventType.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-gold-deep underline-offset-4 hover:underline"
                            >
                              View on website
                              <ExternalLink className="size-3.5" aria-hidden />
                            </a>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    {isAdmin ? (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <label className="flex items-center gap-2 text-[13px] text-muted">
                          On website
                          <Switch
                            checked={eventType.is_published}
                            onCheckedChange={(checked) => togglePublished.mutate({ eventType, is_published: checked })}
                            aria-label={`${eventType.name}: show on website`}
                          />
                        </label>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setPackageDialog({ open: true, pkg: null, copyFrom: null, eventTypeId: eventType.id })}
                        >
                          <Plus aria-hidden />
                          Add package
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${eventType.name}`}>
                              <Ellipsis aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent>
                            <DropdownMenuItem onSelect={() => setTypeDialog({ open: true, eventType })}>
                              <Pencil aria-hidden />
                              Edit details and photo
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={typeIndex === 0}
                              onSelect={() => {
                                const next = moved(eventTypes, typeIndex, -1);
                                if (next) reorderTypes.mutate(next);
                              }}
                            >
                              <ArrowUp aria-hidden />
                              Move up
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={typeIndex === eventTypes.length - 1}
                              onSelect={() => {
                                const next = moved(eventTypes, typeIndex, 1);
                                if (next) reorderTypes.mutate(next);
                              }}
                            >
                              <ArrowDown aria-hidden />
                              Move down
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem tone="danger" onSelect={() => checkTypeUse.mutate(eventType)}>
                              <Trash2 aria-hidden />
                              Delete event type
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    ) : null}
                  </div>

                  {rows.length === 0 ? (
                    <p className="border-t border-line px-4 py-6 text-sm text-muted sm:px-5">
                      No packages have been added for {eventType.name.toLowerCase()}.
                      {isAdmin ? " Guests can still send an inquiry; add a package when the offer is decided." : ""}
                    </p>
                  ) : (
                    <div className="border-t border-line">
                      <Table>
                        <THead>
                          <tr>
                            <TH>Package</TH>
                            <TH numeric className="w-44">
                              Price
                            </TH>
                            <TH className="w-44">Guests</TH>
                            <TH className="w-28">{isAdmin ? "Active" : "Status"}</TH>
                            {isAdmin ? (
                              <TH className="w-12">
                                <span className="sr-only">Actions</span>
                              </TH>
                            ) : null}
                          </tr>
                        </THead>
                        <tbody>
                          {rows.map((pkg, index) => (
                            <TR key={pkg.id}>
                              <TD className="align-top">
                                <div className="min-w-56 max-w-2xl">
                                  {isAdmin ? (
                                    <button
                                      type="button"
                                      onClick={() => setPackageDialog({ open: true, pkg, copyFrom: null, eventTypeId: pkg.event_type_id })}
                                      className={cn(
                                        "text-left font-medium underline-offset-4 hover:underline",
                                        pkg.is_active ? "text-charcoal" : "text-muted",
                                      )}
                                    >
                                      {pkg.name}
                                    </button>
                                  ) : (
                                    <span className={cn("font-medium", pkg.is_active ? "text-charcoal" : "text-muted")}>{pkg.name}</span>
                                  )}
                                  {pkg.is_sample ? <SampleBadge className="ml-2 align-middle" /> : null}
                                  {pkg.description ? (
                                    <p className="mt-0.5 text-[13px] leading-snug text-muted">{pkg.description}</p>
                                  ) : null}
                                  {pkg.inclusions.length > 0 ? (
                                    <details className="mt-1.5">
                                      <summary className="cursor-pointer text-[13px] text-gold-deep underline-offset-4 hover:underline">
                                        {plural(pkg.inclusions.length, "inclusion")}
                                      </summary>
                                      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px] leading-snug text-charcoal">
                                        {pkg.inclusions.map((line, i) => (
                                          <li key={i}>{line}</li>
                                        ))}
                                      </ul>
                                    </details>
                                  ) : (
                                    <p className="mt-1.5 text-[13px] text-faint">No inclusions listed</p>
                                  )}
                                </div>
                              </TD>
                              <TD numeric className="align-top">
                                {pkg.price === null ? (
                                  <span className="text-muted">Price on request</span>
                                ) : (
                                  <>
                                    <span className="font-medium">{formatPeso(pkg.price)}</span>
                                    <span className="block text-xs text-muted">{priceBasisLabels[pkg.price_basis]}</span>
                                  </>
                                )}
                              </TD>
                              <TD className="align-top">
                                {guestRange(pkg.min_guests, pkg.max_guests) ?? <span className="text-faint">Not set</span>}
                              </TD>
                              <TD className="align-top">
                                {isAdmin ? (
                                  <Switch
                                    checked={pkg.is_active}
                                    onCheckedChange={(checked) => toggleActive.mutate({ pkg, is_active: checked })}
                                    aria-label={`${pkg.name}: active`}
                                  />
                                ) : pkg.is_active ? (
                                  <Badge tone="success">Active</Badge>
                                ) : (
                                  <Badge tone="neutral">Inactive</Badge>
                                )}
                              </TD>
                              {isAdmin ? (
                                <TD className="align-top">
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${pkg.name}`}>
                                        <Ellipsis aria-hidden />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent>
                                      <DropdownMenuItem
                                        onSelect={() => setPackageDialog({ open: true, pkg, copyFrom: null, eventTypeId: pkg.event_type_id })}
                                      >
                                        <Pencil aria-hidden />
                                        Edit package
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() => setPackageDialog({ open: true, pkg: null, copyFrom: pkg, eventTypeId: pkg.event_type_id })}
                                      >
                                        <Copy aria-hidden />
                                        Duplicate
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        disabled={index === 0}
                                        onSelect={() => {
                                          const next = moved(rows, index, -1);
                                          if (next) reorderPackages.mutate({ eventTypeId: eventType.id, rows: next });
                                        }}
                                      >
                                        <ArrowUp aria-hidden />
                                        Move up
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        disabled={index === rows.length - 1}
                                        onSelect={() => {
                                          const next = moved(rows, index, 1);
                                          if (next) reorderPackages.mutate({ eventTypeId: eventType.id, rows: next });
                                        }}
                                      >
                                        <ArrowDown aria-hidden />
                                        Move down
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem tone="danger" onSelect={() => checkPackageUse.mutate(pkg)}>
                                        <Trash2 aria-hidden />
                                        Delete package
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </TD>
                              ) : null}
                            </TR>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </>
      )}

      {isAdmin ? (
        <>
          <EventTypeDialog
            open={typeDialog.open}
            onOpenChange={(open) => setTypeDialog((state) => ({ ...state, open }))}
            eventType={typeDialog.eventType}
            nextSortOrder={nextSortOrder(eventTypes)}
          />

          <PackageDialog
            open={packageDialog.open}
            onOpenChange={(open) => setPackageDialog((state) => ({ ...state, open }))}
            pkg={packageDialog.pkg}
            copyFrom={packageDialog.copyFrom}
            eventTypes={eventTypes}
            defaultEventTypeId={packageDialog.eventTypeId}
            nextSortOrderFor={(eventTypeId) => nextSortOrder(packagesFor(eventTypeId))}
          />

          <NoticeDialog
            open={typeInUse !== null}
            onOpenChange={(open) => (open ? undefined : setTypeInUse(null))}
            title="This event type is in use"
            action={
              typeInUse?.eventType.is_published
                ? {
                    label: "Hide from website",
                    onAction: async () => {
                      try {
                        await updateEventType(typeInUse.eventType.id, { is_published: false });
                        await invalidatePackages();
                        toast.success(`${typeInUse.eventType.name} is hidden from the website.`);
                      } catch (e) {
                        toast.error(getErrorMessage(e));
                        throw e;
                      }
                    },
                  }
                : undefined
            }
          >
            <p>
              <span className="font-medium text-charcoal">{typeInUse?.eventType.name}</span> or its packages are named on{" "}
              {typeInUse ? describeUse(typeInUse.use) : ""}, so it is kept. Deleting it would also delete its packages and
              strip them from those records.
            </p>
            <p>To stop offering it, hide it from the website. Existing reservations and sales keep their details.</p>
          </NoticeDialog>

          <ConfirmDialog
            open={typeToDelete !== null}
            onOpenChange={(open) => (open ? undefined : setTypeToDelete(null))}
            title={`Delete ${typeToDelete?.name ?? "this event type"}?`}
            description={
              typeToDelete
                ? packagesFor(typeToDelete.id).length > 0
                  ? `No reservation or sale uses it. Its ${plural(packagesFor(typeToDelete.id).length, "package")} will be deleted with it, and its page will be removed from the website. This cannot be undone.`
                  : "No reservation or sale uses it. Its page will be removed from the website. This cannot be undone."
                : null
            }
            confirmLabel="Delete event type"
            tone="danger"
            onConfirm={async () => {
              if (!typeToDelete) return;
              await deleteEventType(typeToDelete.id);
              void removeUploadedImage(typeToDelete.image_url);
              await invalidatePackages();
              toast.success(`${typeToDelete.name} was deleted.`);
            }}
          />

          <NoticeDialog
            open={packageInUse !== null}
            onOpenChange={(open) => (open ? undefined : setPackageInUse(null))}
            title="This package is in use"
            action={
              packageInUse?.pkg.is_active
                ? {
                    label: "Deactivate instead",
                    onAction: async () => {
                      try {
                        await updatePackage(packageInUse.pkg.id, { is_active: false });
                        await invalidatePackages();
                        toast.success(`${packageInUse.pkg.name} is no longer active.`);
                      } catch (e) {
                        toast.error(getErrorMessage(e));
                        throw e;
                      }
                    },
                  }
                : undefined
            }
          >
            <p>
              <span className="font-medium text-charcoal">{packageInUse?.pkg.name}</span> is named on{" "}
              {packageInUse ? describeUse(packageInUse.use) : ""}, so it is kept. Deleting it would remove the package from
              those records.
            </p>
            <p>
              To stop offering it, deactivate it. It is then hidden from guests, and the reservations and sales that
              already use it keep it.
            </p>
          </NoticeDialog>

          <ConfirmDialog
            open={packageToDelete !== null}
            onOpenChange={(open) => (open ? undefined : setPackageToDelete(null))}
            title={`Delete ${packageToDelete?.name ?? "this package"}?`}
            description="No reservation or sale uses it. It will be removed from this list and from the website. This cannot be undone."
            confirmLabel="Delete package"
            tone="danger"
            onConfirm={async () => {
              if (!packageToDelete) return;
              await deletePackage(packageToDelete.id);
              await invalidatePackages();
              toast.success(`${packageToDelete.name} was deleted.`);
            }}
          />
        </>
      ) : null}
    </>
  );
}
