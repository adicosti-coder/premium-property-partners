import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  Plus,
  Loader2,
  Home,
  MapPin,
  Eye,
  EyeOff,
  GripVertical,
  Search,
  Filter,
  RotateCcw,
  ArrowUpDown,
} from "lucide-react";
import type { PageSize } from "@/hooks/admin/usePaginatedQuery";
import { AdminPagination } from "./shared/AdminPagination";
import { AdminPageShell } from "./shared/AdminPageShell";
import {
  useProperties,
  type PropertyRow,
  type PropertyStatusFilter,
} from "./property/hooks/useProperties";
import { PropertyTableRow } from "./property/columns/propertyColumns";
import PortfolioSeoPanel from "./property/PortfolioSeoPanel";
import CoverRotationPanel from "./CoverRotationPanel";
import { ConfirmActionDialog } from "./shared/ConfirmActionDialog";
import AdminSaleOffers from "./property/AdminSaleOffers";
import { PropertyEditor } from "./property/dialogs/PropertyEditor";
import { SortableTableHead } from "./property/SortableTableHead";
import {
  DEFAULT_PROPERTY_SORT,
  PROPERTY_SORT_OPTIONS,
  keyToSort,
  sortToKey,
  toggleColumnSort,
  type PropertySort,
  type PropertySortColumn,
} from "./property/propertySort";

export default function PropertyManager() {
  const { t } = useLanguage();

  // Filters (server-side) — preluate din URL când se navighează din cardurile de metrici
  const [searchParams] = useSearchParams();
  const urlType = searchParams.get("type");
  const urlStatus = searchParams.get("status");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterListingType, setFilterListingType] = useState<string>(urlType || "all");
  const [filterStatus, setFilterStatus] = useState<PropertyStatusFilter>(
    urlStatus === "active" || urlStatus === "inactive" ? urlStatus : "all",
  );
  const [showFilters, setShowFilters] = useState(true);

  // Sortare (server-side)
  const [sort, setSort] = useState<PropertySort>(DEFAULT_PROPERTY_SORT);
  const handleColumnSort = useCallback((column: PropertySortColumn) => {
    setSort((current) => toggleColumnSort(current, column));
    setPage(0);
  }, []);

  // Pagination
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<PageSize>(25);

  // Social Engine status per proprietate
  const [socialStatus, setSocialStatus] = useState<Record<string, string>>({});

  // Editor dialog
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<"add" | "edit">("add");
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [pendingToggle, setPendingToggle] = useState<PropertyRow | null>(null);

  const {
    rows,
    total,
    pageCount,
    isLoading,
    isFetching,
    stats,
    refetch,
    deleteProperty,
    isDeletingId,
    toggleActive,
  } = useProperties({
    page,
    pageSize,
    search: searchTerm,
    listingType: filterListingType,
    status: filterStatus,
    sort,
  });

  const isDefaultSort =
    sort.column === DEFAULT_PROPERTY_SORT.column && sort.ascending === DEFAULT_PROPERTY_SORT.ascending;
  const hasActiveFilters =
    Boolean(searchTerm) || filterListingType !== "all" || filterStatus !== "all" || !isDefaultSort;

  const resetFilters = useCallback(() => {
    setSearchTerm("");
    setFilterListingType("all");
    setFilterStatus("all");
    setSort(DEFAULT_PROPERTY_SORT);
    setPage(0);
  }, []);

  const openAdd = () => {
    setEditorMode("add");
    setEditingId(undefined);
    setEditorOpen(true);
  };

  const openEdit = (p: PropertyRow) => {
    setEditorMode("edit");
    setEditingId(p.id);
    setEditorOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteProperty(id);
      toast({ title: t.admin.properties?.deleteSuccess || "Property deleted!" });
    } catch (err) {
      console.error("Error deleting property:", err);
      toast({
        title: t.admin.error,
        description: t.admin.properties?.deleteError || "Could not delete property",
        variant: "destructive",
      });
    }
  };

  const handleToggleActive = async (p: PropertyRow) => {
    try {
      await toggleActive({ id: p.id, is_active: p.is_active });
      toast({
        title: p.is_active
          ? t.admin.properties?.deactivated || "Property deactivated"
          : t.admin.properties?.activated || "Property activated",
      });
    } catch (err) {
      console.error("Error toggling property:", err);
      toast({
        title: t.admin.error,
        description: t.admin.properties?.toggleError || "Could not update property",
        variant: "destructive",
      });
    }
  };

  const rowLabels = {
    active: t.admin.properties?.active || "Active",
    inactive: t.admin.properties?.inactive || "Inactive",
    deleteTitle: t.admin.properties?.deleteProperty || "Delete property?",
    deleteDescription: t.admin.properties?.deleteDescription || "The deletion is audited and can be undone from the toast after deletion.",
    cancel: t.admin.cancel,
    delete: t.admin.delete,
  };

  const statsBlock = (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="bg-card p-4 rounded-xl border border-border">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Home className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-xl font-semibold text-foreground">{stats.total}</p>
            <p className="text-sm text-muted-foreground">
              {t.admin.properties?.totalProperties || "Total Properties"}
            </p>
          </div>
        </div>
      </div>
      <div className="bg-card p-4 rounded-xl border border-border">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-green-500/10">
            <Eye className="w-4 h-4 text-green-500" />
          </div>
          <div>
            <p className="text-xl font-semibold text-foreground">{stats.active}</p>
            <p className="text-sm text-muted-foreground">
              {t.admin.properties?.activeProperties || "Active"}
            </p>
          </div>
        </div>
      </div>
      <div className="bg-card p-4 rounded-xl border border-border">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-gray-500/10">
            <EyeOff className="w-4 h-4 text-gray-500" />
          </div>
          <div>
            <p className="text-xl font-semibold text-foreground">{stats.inactive}</p>
            <p className="text-sm text-muted-foreground">
              {t.admin.properties?.inactiveProperties || "Inactive"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  const filtersBlock = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(0);
            }}
            placeholder="Caută după nume, locație, etichetă, sursă..."
            className="pl-9"
          />
        </div>
        <div className="w-full sm:w-auto sm:min-w-[260px]">
          <Label htmlFor="property-sort" className="sr-only">
            Sortează după
          </Label>
          <Select
            value={sortToKey(sort)}
            onValueChange={(key) => {
              setSort(keyToSort(key));
              setPage(0);
            }}
          >
            <SelectTrigger id="property-sort" className="h-12 sm:h-10 gap-2" aria-label="Sortează după">
              <ArrowUpDown className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="text-muted-foreground shrink-0">Sortează după:</span>
              <span className="flex-1 truncate text-left">
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {PROPERTY_SORT_OPTIONS.map((o) => (
                <SelectItem key={o.key} value={o.key} className="min-h-11">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          className="gap-2"
        >
          <Filter className="w-4 h-4" /> {showFilters ? "Ascunde filtre" : "Arată filtre"}
        </Button>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={resetFilters} className="gap-2">
            <RotateCcw className="w-4 h-4" /> Resetează
          </Button>
        )}
      </div>

      {showFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-muted/50 rounded-lg border border-border">
          <div>
            <Label className="text-xs mb-1">Tip listing</Label>
            <Select
              value={filterListingType}
              onValueChange={(v) => {
                setFilterListingType(v);
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate</SelectItem>
                <SelectItem value="vanzare">🏠 Vânzare</SelectItem>
                <SelectItem value="inchiriere">📋 Închiriere</SelectItem>
                <SelectItem value="investitie">📈 Investiție</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs mb-1">Status</Label>
            <Select
              value={filterStatus}
              onValueChange={(v) => {
                setFilterStatus(v as PropertyStatusFilter);
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toate</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );

  useEffect(() => {
    const ids = rows.map((r) => r.id);
    if (!ids.length) return;
    supabase.from("social_posts").select("property_id,status").in("property_id", ids).then(({ data }) => {
      const rank: Record<string, number> = { draft: 1, scheduled: 2, posted: 3 };
      const m: Record<string, string> = {};
      for (const r of data ?? []) {
        if (!r.property_id) continue;
        if ((rank[r.status] ?? 0) > (rank[m[r.property_id]] ?? 0)) m[r.property_id] = r.status;
      }
      setSocialStatus(m);
    });
  }, [rows]);

  return (
    <>
      <AdminPageShell
        icon={Home}
        title={t.admin.properties?.title || "Properties Management"}
        actions={
          <Button onClick={openAdd}>
            <Plus className="w-4 h-4 mr-2" />
            {t.admin.properties?.addProperty || "Add Property"}
          </Button>
        }
        stats={statsBlock}
        filters={filtersBlock}
      >
        <AdminSaleOffers properties={rows} />
        <PortfolioSeoPanel />
        <details className="bg-card rounded-xl border border-border mb-6 p-4">
          <summary className="font-semibold text-foreground cursor-pointer min-h-12 flex items-center">Coperțile anunțurilor publicate (A/B rapid)</summary>
          <div className="mt-4"><CoverRotationPanel compact /></div>
        </details>
        {/* Table */}
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Home className="w-16 h-16 text-muted-foreground/30 mb-4" />
              <h3 className="text-xl font-semibold text-foreground mb-2">
                {t.admin.properties?.noProperties || "No properties yet"}
              </h3>
              <p className="text-muted-foreground mb-4">
                {t.admin.properties?.noPropertiesDescription ||
                  "Add your first property to get started"}
              </p>
              <Button onClick={openAdd}>
                <Plus className="w-4 h-4 mr-2" />
                {t.admin.properties?.addProperty || "Add Property"}
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead
                      column="display_order"
                      label="ordinea afișării"
                      sort={sort}
                      onSort={handleColumnSort}
                      className="w-[70px]"
                    >
                      <GripVertical className="w-4 h-4" aria-hidden="true" />
                    </SortableTableHead>
                    <SortableTableHead column="name" label="nume" sort={sort} onSort={handleColumnSort}>
                      <Home className="w-4 h-4" aria-hidden="true" />
                      {t.admin.properties?.name || "Name"}
                    </SortableTableHead>
                    <TableHead>
                      <MapPin className="w-4 h-4 inline mr-1" />
                      {t.admin.properties?.location || "Location"}
                    </TableHead>
                    <SortableTableHead
                      column="base_price_per_night"
                      label="preț pe noapte"
                      sort={sort}
                      onSort={handleColumnSort}
                    >
                      Preț/n
                    </SortableTableHead>
                    <TableHead>Cap.</TableHead>
                    <TableHead>Dorm.</TableHead>
                    <SortableTableHead
                      column="capital_necesar"
                      label="capital / preț vânzare"
                      sort={sort}
                      onSort={handleColumnSort}
                    >
                      Capital
                    </SortableTableHead>
                    <TableHead>ROI</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Sursă</TableHead>
                    <TableHead>{t.admin.properties?.tag || "Tag"}</TableHead>
                    <TableHead>{t.admin.properties?.status || "Status"}</TableHead>
                    <TableHead className="w-[120px]">{t.admin.tableHeaders.actions}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((property) => (
                    <PropertyTableRow
                      key={property.id}
                      property={property}
                      socialStatus={socialStatus[property.id]}
                      labels={rowLabels}
                      isDeleting={isDeletingId === property.id}
                      onEdit={openEdit}
                      onDelete={handleDelete}
                      onToggleActive={setPendingToggle}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <div className="border-t border-border">
            <AdminPagination
              page={page}
              pageCount={pageCount}
              total={total}
              pageSize={pageSize}
              onPage={setPage}
              onPageSize={(s) => {
                setPageSize(s);
                setPage(0);
              }}
              isFetching={isFetching}
            />
          </div>
        </div>
      </AdminPageShell>

      <PropertyEditor
        open={editorOpen}
        mode={editorMode}
        propertyId={editingId}
        onOpenChange={setEditorOpen}
        onSaved={refetch}
      />
      <ConfirmActionDialog
        open={!!pendingToggle}
        onOpenChange={(open) => { if (!open) setPendingToggle(null); }}
        title={pendingToggle?.is_active ? "Depublici proprietatea?" : "Publici proprietatea?"}
        description={pendingToggle?.is_active
          ? `„${pendingToggle.name}” dispare imediat din paginile publice de pe realtrust.ro.`
          : `„${pendingToggle?.name ?? ""}” devine vizibilă public pe realtrust.ro. Confirmă doar dacă acordul proprietarului pentru publicare este înregistrat.`}
        confirmLabel={pendingToggle?.is_active ? "Depublică proprietatea" : "Publică proprietatea"}
        onConfirm={() => { if (pendingToggle) void handleToggleActive(pendingToggle); setPendingToggle(null); }}
      />
    </>
  );
}
