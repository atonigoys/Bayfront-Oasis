import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Ellipsis, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { useSearchParams } from "react-router";
import { toast } from "sonner";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Badge, Card, EmptyState, ErrorState, LoadingBlock, SampleBadge, Table, TD, TH, THead, TR } from "@/components/ui/display";
import { SearchInput, Select } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/menus";
import { useAuth } from "@/features/auth/AuthProvider";
import { type MenuCategory, useMenu } from "@/features/content/api";
import {
  countProductSaleLines,
  deleteCategory,
  deleteProduct,
  invalidateMenu,
  menuQueryKey,
  patchCachedProduct,
  updateProduct,
} from "@/features/menu/api";
import { CategoryDialog } from "@/features/menu/CategoryDialog";
import { ItemDialog } from "@/features/menu/ItemDialog";
import { MenuSales } from "@/features/menu/MenuSales";
import { NoticeDialog } from "@/features/menu/NoticeDialog";
import { moved, nextSortOrder, persistOrder } from "@/features/menu/order";
import { productKindLabels } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { removeUploadedImage } from "@/lib/images";
import { formatPeso } from "@/lib/money";
import { qk } from "@/lib/query";
import { cn, plural } from "@/lib/utils";
import type { Product } from "@/types/domain";

type Availability = "all" | "available" | "unavailable";
type Visibility = "all" | "shown" | "hidden";

/** Restaurant and product management: the menu's categories and items, and (for administrators) what sold. */
export default function MenuPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const menu = useMenu();
  const [params, setParams] = useSearchParams();
  const tab = isAdmin && params.get("tab") === "sales" ? "sales" : "items";

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [availability, setAvailability] = React.useState<Availability>("all");
  const [visibility, setVisibility] = React.useState<Visibility>("all");

  const [categoryDialog, setCategoryDialog] = React.useState<{ open: boolean; category: MenuCategory | null }>({
    open: false,
    category: null,
  });
  const [itemDialog, setItemDialog] = React.useState<{ open: boolean; product: Product | null; categoryId: string | null }>({
    open: false,
    product: null,
    categoryId: null,
  });
  const [categoryToDelete, setCategoryToDelete] = React.useState<MenuCategory | null>(null);
  const [categoryInUse, setCategoryInUse] = React.useState<MenuCategory | null>(null);
  const [itemToDelete, setItemToDelete] = React.useState<Product | null>(null);
  const [itemInUse, setItemInUse] = React.useState<{ product: Product; lines: number } | null>(null);

  const categories = menu.data ?? [];
  const allItems = categories.flatMap((category) => category.products);
  const term = search.trim().toLowerCase();
  // Filters that hide items inside a category. While any is on, items cannot be reordered.
  const itemsFiltered = term !== "" || availability !== "all" || visibility !== "all";
  const filtersActive = itemsFiltered || categoryFilter !== "all";

  function matches(product: Product): boolean {
    if (term && !`${product.name} ${product.description}`.toLowerCase().includes(term)) return false;
    if (availability === "available" && !product.is_available) return false;
    if (availability === "unavailable" && product.is_available) return false;
    if (visibility === "shown" && !product.is_published) return false;
    if (visibility === "hidden" && product.is_published) return false;
    return true;
  }

  const visibleCategories = categories
    .filter((category) => categoryFilter === "all" || category.id === categoryFilter)
    .map((category) => ({ category, items: category.products.filter(matches) }))
    .filter(({ items }) => !itemsFiltered || items.length > 0);

  const matchCount = visibleCategories.reduce((total, group) => total + group.items.length, 0);

  // Visitors see an item when it is published, its category is active, and neither is sample data.
  const onWebsite = categories.reduce(
    (total, category) =>
      total +
      (category.is_active && !category.is_sample
        ? category.products.filter((product) => product.is_published && !product.is_sample).length
        : 0),
    0,
  );
  const unavailable = allItems.filter((product) => !product.is_available).length;
  const sampleCount = allItems.filter((product) => product.is_sample).length;

  function clearFilters() {
    setSearch("");
    setCategoryFilter("all");
    setAvailability("all");
    setVisibility("all");
  }

  function setTab(next: string) {
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev);
        if (next === "sales") updated.set("tab", "sales");
        else {
          updated.delete("tab");
          updated.delete("range");
          updated.delete("from");
          updated.delete("to");
        }
        return updated;
      },
      { replace: true },
    );
  }

  // --- Instant switches: update the list first, undo if the save fails ------------
  const toggleFlag = useMutation({
    mutationFn: (input: { product: Product; patch: { is_available?: boolean; is_published?: boolean } }) =>
      updateProduct(input.product.id, input.patch),
    onMutate: async ({ product, patch }) => {
      await queryClient.cancelQueries({ queryKey: qk.menu });
      const previous = queryClient.getQueryData<MenuCategory[]>(menuQueryKey);
      queryClient.setQueryData<MenuCategory[]>(menuQueryKey, (current) => patchCachedProduct(current, product.id, patch));
      return { previous };
    },
    onError: (error, { product }, context) => {
      if (context?.previous) queryClient.setQueryData(menuQueryKey, context.previous);
      toast.error(`${product.name} was not changed. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidateMenu(),
  });

  // --- Ordering --------------------------------------------------------------------
  const reorderCategories = useMutation({
    mutationFn: (rows: MenuCategory[]) => persistOrder("product_categories", rows),
    onMutate: async (rows) => {
      await queryClient.cancelQueries({ queryKey: qk.menu });
      const previous = queryClient.getQueryData<MenuCategory[]>(menuQueryKey);
      queryClient.setQueryData<MenuCategory[]>(menuQueryKey, rows.map((row, index) => ({ ...row, sort_order: index })));
      return { previous };
    },
    onError: (error, _rows, context) => {
      if (context?.previous) queryClient.setQueryData(menuQueryKey, context.previous);
      toast.error(`The order was not saved. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidateMenu(),
  });

  const reorderItems = useMutation({
    mutationFn: (input: { categoryId: string; rows: Product[] }) => persistOrder("products", input.rows),
    onMutate: async ({ categoryId, rows }) => {
      await queryClient.cancelQueries({ queryKey: qk.menu });
      const previous = queryClient.getQueryData<MenuCategory[]>(menuQueryKey);
      queryClient.setQueryData<MenuCategory[]>(menuQueryKey, (current) =>
        current?.map((category) =>
          category.id === categoryId
            ? { ...category, products: rows.map((row, index) => ({ ...row, sort_order: index })) }
            : category,
        ),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) queryClient.setQueryData(menuQueryKey, context.previous);
      toast.error(`The order was not saved. ${getErrorMessage(error)}`);
    },
    onSettled: () => invalidateMenu(),
  });

  function moveCategory(index: number, direction: -1 | 1) {
    const next = moved(categories, index, direction);
    if (next) reorderCategories.mutate(next);
  }

  function moveItem(category: MenuCategory, index: number, direction: -1 | 1) {
    const next = moved(category.products, index, direction);
    if (next) reorderItems.mutate({ categoryId: category.id, rows: next });
  }

  // --- Deleting ----------------------------------------------------------------------
  const checkItemUse = useMutation({
    mutationFn: async (product: Product) => ({ product, lines: await countProductSaleLines(product.id) }),
    onSuccess: ({ product, lines }) => {
      if (lines > 0) setItemInUse({ product, lines });
      else setItemToDelete(product);
    },
    onError: (e) => toast.error(`Past sales could not be checked. ${getErrorMessage(e)}`),
  });

  function requestDeleteCategory(category: MenuCategory) {
    if (category.products.length > 0) setCategoryInUse(category);
    else setCategoryToDelete(category);
  }

  const itemsView = menu.isPending ? (
    <LoadingBlock label="Loading the menu" className="min-h-64" />
  ) : menu.isError ? (
    <ErrorState error={menu.error} onRetry={() => void menu.refetch()} />
  ) : categories.length === 0 ? (
    <Card>
      <EmptyState
        title="The menu is empty"
        description="Start with a category, such as starters, mains or drinks, then add the dishes and drinks you serve. Nothing appears on the website until you add it here."
        action={
          <Button onClick={() => setCategoryDialog({ open: true, category: null })}>
            <Plus aria-hidden />
            Add the first category
          </Button>
        }
      />
    </Card>
  ) : (
    <>
      <FilterBar>
        <SearchInput value={search} onValueChange={setSearch} placeholder="Search items" className="w-full sm:w-64" aria-label="Search menu items" />
        <div className="w-full sm:w-48">
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Category">
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-[calc(50%-0.25rem)] sm:w-44">
          <Select value={availability} onChange={(e) => setAvailability(e.target.value as Availability)} aria-label="Availability">
            <option value="all">Any availability</option>
            <option value="available">Available today</option>
            <option value="unavailable">Not available today</option>
          </Select>
        </div>
        <div className="w-[calc(50%-0.25rem)] sm:w-44">
          <Select value={visibility} onChange={(e) => setVisibility(e.target.value as Visibility)} aria-label="Website visibility">
            <option value="all">On or off the website</option>
            <option value="shown">Shown on website</option>
            <option value="hidden">Hidden from website</option>
          </Select>
        </div>
        {filtersActive ? (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </FilterBar>

      <p className="mb-4 text-[13px] text-muted">
        <span className="tnum font-medium text-charcoal">
          {onWebsite.toLocaleString("en-PH")} of {plural(allItems.length, "item")}
        </span>{" "}
        shown on the website.{" "}
        {unavailable > 0 ? `${plural(unavailable, "item")} marked not available today. ` : ""}
        {sampleCount > 0 ? `${plural(sampleCount, "sample item")} in this list ${sampleCount === 1 ? "is" : "are"} never shown to visitors. ` : ""}
        {filtersActive ? `${plural(matchCount, "item")} ${matchCount === 1 ? "matches" : "match"} the filters.` : ""}
      </p>

      {visibleCategories.length === 0 ? (
        <Card>
          <EmptyState
            title="No items match these filters"
            description="Try a different search, or clear the filters to see the whole menu."
            action={
              <Button variant="outline" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {visibleCategories.map(({ category, items }) => {
            const categoryIndex = categories.findIndex((c) => c.id === category.id);
            return (
              <Card key={category.id} aria-label={category.name} role="region">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 pt-4 sm:px-5">
                  <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px] font-semibold text-charcoal">
                      {category.name}
                      {!category.is_active ? <Badge tone="neutral">Hidden from website</Badge> : null}
                      {category.is_sample ? <SampleBadge /> : null}
                    </h2>
                    <p className="mt-0.5 text-[13px] text-muted">
                      {productKindLabels[category.kind]} · {plural(category.products.length, "item")}
                      {category.description ? ` · ${category.description}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setItemDialog({ open: true, product: null, categoryId: category.id })}
                    >
                      <Plus aria-hidden />
                      Add item
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for the ${category.name} category`}>
                          <Ellipsis aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onSelect={() => setCategoryDialog({ open: true, category })}>
                          <Pencil aria-hidden />
                          Edit category
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={categoryIndex <= 0} onSelect={() => moveCategory(categoryIndex, -1)}>
                          <ArrowUp aria-hidden />
                          Move up
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={categoryIndex === categories.length - 1}
                          onSelect={() => moveCategory(categoryIndex, 1)}
                        >
                          <ArrowDown aria-hidden />
                          Move down
                        </DropdownMenuItem>
                        {isAdmin ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem tone="danger" onSelect={() => requestDeleteCategory(category)}>
                              <Trash2 aria-hidden />
                              Delete category
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                {items.length === 0 ? (
                  <p className="border-t border-line px-4 py-6 text-sm text-muted sm:px-5">
                    No items in this category yet.
                  </p>
                ) : (
                  <div className="border-t border-line">
                    <Table>
                      <THead>
                        <tr>
                          <TH>Item</TH>
                          <TH numeric className="w-32">
                            Price
                          </TH>
                          <TH className="w-36">Available today</TH>
                          <TH className="w-36">Show on website</TH>
                          <TH className="w-12">
                            <span className="sr-only">Actions</span>
                          </TH>
                        </tr>
                      </THead>
                      <tbody>
                        {items.map((product) => {
                          const index = category.products.findIndex((p) => p.id === product.id);
                          return (
                            <TR key={product.id}>
                              <TD>
                                <div className="flex min-w-56 items-center gap-3">
                                  {product.image_url ? (
                                    <img
                                      src={product.image_url}
                                      alt=""
                                      loading="lazy"
                                      className="size-11 shrink-0 rounded-xs border border-line object-cover"
                                    />
                                  ) : (
                                    <span className="size-11 shrink-0 rounded-xs border border-line bg-sand" aria-hidden />
                                  )}
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => setItemDialog({ open: true, product, categoryId: category.id })}
                                      className={cn(
                                        "text-left font-medium underline-offset-4 hover:underline",
                                        product.is_available ? "text-charcoal" : "text-muted",
                                      )}
                                    >
                                      {product.name}
                                    </button>
                                    {product.is_sample ? <SampleBadge className="ml-2 align-middle" /> : null}
                                    {product.description ? (
                                      <p className="line-clamp-1 max-w-xl text-[13px] text-muted">{product.description}</p>
                                    ) : null}
                                  </div>
                                </div>
                              </TD>
                              <TD numeric className="font-medium">
                                {formatPeso(product.price)}
                              </TD>
                              <TD>
                                <Switch
                                  checked={product.is_available}
                                  onCheckedChange={(checked) => toggleFlag.mutate({ product, patch: { is_available: checked } })}
                                  aria-label={`${product.name}: available today`}
                                />
                              </TD>
                              <TD>
                                <Switch
                                  checked={product.is_published}
                                  onCheckedChange={(checked) => toggleFlag.mutate({ product, patch: { is_published: checked } })}
                                  aria-label={`${product.name}: show on website`}
                                />
                              </TD>
                              <TD>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${product.name}`}>
                                      <Ellipsis aria-hidden />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent>
                                    <DropdownMenuItem onSelect={() => setItemDialog({ open: true, product, categoryId: category.id })}>
                                      <Pencil aria-hidden />
                                      Edit item
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      disabled={itemsFiltered || index <= 0}
                                      onSelect={() => moveItem(category, index, -1)}
                                    >
                                      <ArrowUp aria-hidden />
                                      Move up
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      disabled={itemsFiltered || index === category.products.length - 1}
                                      onSelect={() => moveItem(category, index, 1)}
                                    >
                                      <ArrowDown aria-hidden />
                                      Move down
                                    </DropdownMenuItem>
                                    {isAdmin ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem tone="danger" onSelect={() => checkItemUse.mutate(product)}>
                                          <Trash2 aria-hidden />
                                          Delete item
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </TD>
                            </TR>
                          );
                        })}
                      </tbody>
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
          {itemsFiltered ? (
            <p className="text-[13px] text-muted">Clear the search, availability and website filters to change the order of items.</p>
          ) : null}
        </div>
      )}
    </>
  );

  return (
    <>
      <PageHeader
        title="Menu"
        description="The dishes and drinks the restaurant serves. Items set to show on the website make up the public menu."
        actions={
          <>
            <Button asChild variant="outline">
              <a href="/dining" target="_blank" rel="noreferrer">
                View website menu
                <ExternalLink aria-hidden />
              </a>
            </Button>
            <Button variant="outline" onClick={() => setCategoryDialog({ open: true, category: null })}>
              <Plus aria-hidden />
              Add category
            </Button>
            <Button
              onClick={() => setItemDialog({ open: true, product: null, categoryId: categoryFilter !== "all" ? categoryFilter : null })}
              disabled={categories.length === 0}
            >
              <Plus aria-hidden />
              Add item
            </Button>
          </>
        }
      />

      {isAdmin ? (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="items">Menu items</TabsTrigger>
            <TabsTrigger value="sales">Best sellers and category sales</TabsTrigger>
          </TabsList>
          <TabsContent value="items">{itemsView}</TabsContent>
          <TabsContent value="sales">
            <MenuSales />
          </TabsContent>
        </Tabs>
      ) : (
        itemsView
      )}

      <CategoryDialog
        open={categoryDialog.open}
        onOpenChange={(open) => setCategoryDialog((state) => ({ ...state, open }))}
        category={categoryDialog.category}
        nextSortOrder={nextSortOrder(categories)}
      />

      <ItemDialog
        open={itemDialog.open}
        onOpenChange={(open) => setItemDialog((state) => ({ ...state, open }))}
        product={itemDialog.product}
        categories={categories}
        defaultCategoryId={itemDialog.categoryId}
        nextSortOrderFor={(categoryId) => nextSortOrder(categories.find((c) => c.id === categoryId)?.products ?? [])}
      />

      <NoticeDialog
        open={categoryInUse !== null}
        onOpenChange={(open) => (open ? undefined : setCategoryInUse(null))}
        title="This category still has items"
      >
        <p>
          <span className="font-medium text-charcoal">{categoryInUse?.name}</span> holds{" "}
          {plural(categoryInUse?.products.length ?? 0, "item")}, and a category cannot be deleted while items belong to it.
        </p>
        <p>
          Move those items to another category or delete them first. To take the whole section off the website without
          deleting anything, edit the category and turn off "Show on the website".
        </p>
      </NoticeDialog>

      <ConfirmDialog
        open={categoryToDelete !== null}
        onOpenChange={(open) => (open ? undefined : setCategoryToDelete(null))}
        title={`Delete ${categoryToDelete?.name ?? "this category"}?`}
        description="The category is empty, so nothing else is removed. This cannot be undone."
        confirmLabel="Delete category"
        tone="danger"
        onConfirm={async () => {
          if (!categoryToDelete) return;
          try {
            await deleteCategory(categoryToDelete.id);
          } catch (e) {
            if ((e as { code?: string }).code === "23503") {
              throw new Error("Items were added to this category in the meantime. Move or delete them first.");
            }
            throw e;
          }
          await invalidateMenu();
          toast.success(`${categoryToDelete.name} was deleted.`);
        }}
      />

      <NoticeDialog
        open={itemInUse !== null}
        onOpenChange={(open) => (open ? undefined : setItemInUse(null))}
        title="This item has past sales"
        action={
          itemInUse && (itemInUse.product.is_published || itemInUse.product.is_available)
            ? {
                label: "Hide it instead",
                onAction: async () => {
                  try {
                    await updateProduct(itemInUse.product.id, { is_published: false, is_available: false });
                    await invalidateMenu();
                    toast.success(`${itemInUse.product.name} is hidden from the website and marked not available.`);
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
          <span className="font-medium text-charcoal">{itemInUse?.product.name}</span> appears on{" "}
          {plural(itemInUse?.lines ?? 0, "line")} of past sales, so it is kept: deleting it would unlink those sales from
          the item and drop them from its category in the sales reports.
        </p>
        <p>
          To stop offering it, hide it from the website and mark it not available. It stays in this list, and its sales
          history stays intact.
        </p>
      </NoticeDialog>

      <ConfirmDialog
        open={itemToDelete !== null}
        onOpenChange={(open) => (open ? undefined : setItemToDelete(null))}
        title={`Delete ${itemToDelete?.name ?? "this item"}?`}
        description="It has not been used on any sale. It will be removed from the menu and from the website. This cannot be undone."
        confirmLabel="Delete item"
        tone="danger"
        onConfirm={async () => {
          if (!itemToDelete) return;
          await deleteProduct(itemToDelete.id);
          void removeUploadedImage(itemToDelete.image_url);
          await invalidateMenu();
          toast.success(`${itemToDelete.name} was deleted.`);
        }}
      />
    </>
  );
}
