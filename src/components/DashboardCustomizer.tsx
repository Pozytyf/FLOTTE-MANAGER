import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  getKpiCatalog,
  getWidgetCatalog,
  moveWidgetInOrder,
  reorderWidgetsInOrder,
  toggleKpiInLayout,
  toggleSectionInLayout,
  type DashboardLayout,
  type DashboardVariant,
} from "@/lib/dashboardWidgets";

interface DashboardCustomizerProps {
  variant: DashboardVariant;
  layout: DashboardLayout;
  onChange: (next: DashboardLayout) => void;
  onReset: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export const DashboardCustomizer = ({
  variant,
  layout,
  onChange,
  onReset,
  open: controlledOpen,
  onOpenChange,
}: DashboardCustomizerProps) => {
  const { t } = useTranslation();
  const [internalOpen, setInternalOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const catalog = getWidgetCatalog(variant);
  const kpiCatalog = getKpiCatalog(variant);
  const labelMap = new Map(catalog.map((item) => [item.id, t(item.labelKey)]));
  const hiddenSet = new Set(layout.hiddenSections);
  const hiddenKpis = new Set(layout.hiddenKpis);

  const handleMove = (id: string, direction: "up" | "down") => {
    onChange({
      ...layout,
      order: moveWidgetInOrder(layout.order, id, direction),
    });
  };

  const handleDrop = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    onChange({
      ...layout,
      order: reorderWidgetsInOrder(layout.order, dragIndex, targetIndex),
    });
    setDragIndex(null);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="whitespace-nowrap shrink-0">
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          {t("dashboard.customize")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("dashboard.customizerTitle")}</DialogTitle>
          <DialogDescription>{t("dashboard.customizerDesc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("dashboard.visibleSections")}
            </Label>
            <div className="divide-y divide-border rounded-lg border border-border bg-card">
              {layout.order.map((sectionId, idx) => {
                const visible = !hiddenSet.has(sectionId);
                return (
                  <div
                    key={sectionId}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(idx)}
                    onDragEnd={() => setDragIndex(null)}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 transition-colors ${
                      dragIndex === idx ? "bg-muted/60 opacity-75" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GripVertical
                        className="h-4 w-4 shrink-0 cursor-grab text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span
                        className={`text-sm font-medium truncate ${
                          visible ? "text-foreground" : "text-muted-foreground line-through"
                        }`}
                      >
                        {labelMap.get(sectionId) ?? sectionId}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={idx === 0}
                        aria-label={t("dashboard.moveUp")}
                        onClick={() => handleMove(sectionId, "up")}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={idx === layout.order.length - 1}
                        aria-label={t("dashboard.moveDown")}
                        onClick={() => handleMove(sectionId, "down")}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Switch
                        checked={visible}
                        onCheckedChange={() =>
                          onChange(toggleSectionInLayout(layout, sectionId))
                        }
                        aria-label={labelMap.get(sectionId) ?? sectionId}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("dashboard.visibleKpis")}
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-border p-3 bg-muted/20">
              {kpiCatalog.map((kpi) => {
                const checked = !hiddenKpis.has(kpi.id);
                const checkboxId = `kpi-toggle-${variant}-${kpi.id}`;
                return (
                  <label
                    key={kpi.id}
                    htmlFor={checkboxId}
                    className="flex items-center gap-2.5 text-sm cursor-pointer select-none py-1"
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onCheckedChange={() =>
                        onChange(toggleKpiInLayout(layout, kpi.id))
                      }
                    />
                    <span className={checked ? "text-foreground" : "text-muted-foreground"}>
                      {t(kpi.labelKey)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="whitespace-nowrap shrink-0"
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            {t("dashboard.resetLayout")}
          </Button>
          <Button
            type="button"
            onClick={() => setOpen(false)}
            className="whitespace-nowrap shrink-0"
          >
            {t("common.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
