import type { ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/admin/EmptyState";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  /** Hide this column in the mobile card meta list (still shown in desktop table). */
  mobileHidden?: boolean;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyTitle = "No results",
  emptyDescription = "Try adjusting filters or create a new record.",
  page = 1,
  pageSize = 10,
  onPageChange,
}: DataTableProps<T>) {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const slice = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const primaryCol = columns.find((c) => c.key !== "actions") ?? columns[0];
  const actionCol = columns.find((c) => c.key === "actions");
  const metaCols = columns.filter(
    (c) => c.key !== primaryCol?.key && c.key !== "actions" && !c.mobileHidden,
  );

  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="w-full min-w-0 space-y-3">
      {/* Mobile: card list */}
      <div className="space-y-3 md:hidden">
        {slice.map((row) => (
          <div
            key={rowKey(row)}
            role={onRowClick ? "button" : undefined}
            tabIndex={onRowClick ? 0 : undefined}
            onClick={() => onRowClick?.(row)}
            onKeyDown={(e) => {
              if (!onRowClick) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onRowClick(row);
              }
            }}
            className={cn(
              "w-full min-w-0 rounded-md border border-border bg-card/40 p-4 text-left transition-colors duration-150",
              onRowClick && "cursor-pointer hover:border-primary/40 hover:bg-card",
            )}
          >
            {primaryCol && (
              <div className="min-w-0 text-sm font-medium text-foreground">
                {primaryCol.cell(row)}
              </div>
            )}
            {metaCols.length > 0 && (
              <dl className="mt-3 space-y-2">
                {metaCols.map((col) => (
                  <div
                    key={col.key}
                    className="flex items-start justify-between gap-3 text-xs"
                  >
                    <dt className="shrink-0 text-muted-foreground">{col.header}</dt>
                    <dd className={cn("min-w-0 text-right text-foreground", col.className)}>
                      {col.cell(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {actionCol && (
              <div
                className="mt-3 border-t border-border pt-3"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                {actionCol.cell(row)}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop: table — overflow on an inner scroller so portaled menus aren't clipped */}
      <div className="hidden w-full rounded-md border border-border bg-card/40 md:block">
        <div className="w-full overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {columns.map((col) => (
                  <TableHead key={col.key} className={col.className}>
                    {col.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {slice.map((row) => (
                <TableRow
                  key={rowKey(row)}
                  className={onRowClick ? "cursor-pointer" : undefined}
                  onClick={() => onRowClick?.(row)}
                >
                  {columns.map((col) => (
                    <TableCell
                      key={col.key}
                      className={cn(col.className, col.key === "actions" && "relative z-10")}
                      onClick={
                        col.key === "actions"
                          ? (e) => e.stopPropagation()
                          : undefined
                      }
                    >
                      {col.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      {onPageChange && rows.length > pageSize && (
        <div className="flex w-full flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>
            Page {safePage} of {totalPages} · {rows.length} total
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              className="min-h-10 flex-1 sm:min-h-8 sm:flex-none"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="min-h-10 flex-1 sm:min-h-8 sm:flex-none"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
