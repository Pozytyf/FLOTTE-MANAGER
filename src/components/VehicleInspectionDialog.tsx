import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Car, ClipboardCheck, Fuel, Gauge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_CHECKLIST,
  createInspectionRecord,
  type CheckItemStatus,
  type InspectionChecklist,
  type InspectionType,
  type VehicleInspection,
} from "@/lib/inspections";

export interface InspectionVehicleOption {
  id: string;
  model: string;
  plate_number: string;
  mileage: number;
}

export interface InspectionDriverOption {
  id: string;
  first_name: string;
  last_name: string;
}

interface VehicleInspectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  vehicles: InspectionVehicleOption[];
  drivers?: InspectionDriverOption[];
  defaultVehicleId?: string;
  defaultType?: InspectionType;
  defaultMileage?: number;
  shiftId?: string | null;
  lockVehicleAndType?: boolean;
  onSaved?: (inspection: VehicleInspection) => void;
}

export const VehicleInspectionDialog = ({
  open,
  onOpenChange,
  userId,
  vehicles,
  drivers = [],
  defaultVehicleId = "",
  defaultType = "check_in",
  defaultMileage,
  shiftId = null,
  lockVehicleAndType = false,
  onSaved,
}: VehicleInspectionDialogProps) => {
  const { t } = useTranslation();
  const [vehicleId, setVehicleId] = useState(defaultVehicleId);
  const [driverId, setDriverId] = useState("");
  const [type, setType] = useState<InspectionType>(defaultType);
  const [mileage, setMileage] = useState(defaultMileage !== undefined ? String(defaultMileage) : "");
  const [fuelLevel, setFuelLevel] = useState<number>(100);
  const [checklist, setChecklist] = useState<InspectionChecklist>({ ...DEFAULT_CHECKLIST });
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    const chosenVehicleId = defaultVehicleId || vehicles[0]?.id || "";
    const chosenVehicle = vehicles.find((v) => v.id === chosenVehicleId);
    setVehicleId(chosenVehicleId);
    setType(defaultType);
    setMileage(
      defaultMileage !== undefined
        ? String(defaultMileage)
        : chosenVehicle
          ? String(chosenVehicle.mileage)
          : ""
    );
    setFuelLevel(100);
    setChecklist({ ...DEFAULT_CHECKLIST });
    setNotes("");
    setDriverId("");
  }, [open, defaultVehicleId, defaultType, defaultMileage, vehicles]);

  const handleVehicleChange = (nextId: string) => {
    setVehicleId(nextId);
    const chosen = vehicles.find((v) => v.id === nextId);
    if (chosen) {
      setMileage(String(chosen.mileage));
    }
  };

  const setCheckItem = (key: keyof InspectionChecklist, status: CheckItemStatus) => {
    setChecklist((prev) => ({ ...prev, [key]: status }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId || !userId) return;
    const parsedMileage = parseInt(mileage, 10);
    const safeMileage = Number.isFinite(parsedMileage) && parsedMileage >= 0 ? parsedMileage : 0;

    const saved = createInspectionRecord(userId, {
      vehicleId,
      driverId: driverId || null,
      shiftId,
      type,
      mileage: safeMileage,
      fuelLevel,
      checklist,
      notes,
    });

    onSaved?.(saved);
    onOpenChange(false);
  };

  const checklistItems: { key: keyof InspectionChecklist; label: string }[] = [
    { key: "exterior", label: t("inspections.cleanlinessExterior") },
    { key: "interior", label: t("inspections.cleanlinessInterior") },
    { key: "tires", label: t("inspections.tires") },
    { key: "lights", label: t("inspections.lights") },
    { key: "brakesFluids", label: t("inspections.brakesFluids") },
    { key: "documents", label: t("inspections.documentsOnBoard") },
  ];

  const statusOptions: { value: CheckItemStatus; label: string; activeClass: string }[] = [
    {
      value: "ok",
      label: t("inspections.statusOk"),
      activeClass: "bg-accent text-accent-foreground border-accent",
    },
    {
      value: "attention",
      label: t("inspections.statusAttention"),
      activeClass: "bg-warning text-warning-foreground border-warning",
    },
    {
      value: "issue",
      label: t("inspections.statusIssue"),
      activeClass: "bg-destructive text-destructive-foreground border-destructive",
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-primary" />
            {t("inspections.newInspection")}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <Car className="h-3.5 w-3.5" />
                {t("common.vehicle")}
              </Label>
              <Select
                value={vehicleId}
                onValueChange={handleVehicleChange}
                disabled={lockVehicleAndType}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t("inspections.selectVehicle")} />
                </SelectTrigger>
                <SelectContent>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.model} ({v.plate_number})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t("inspections.typeLabel")}</Label>
              <Select
                value={type}
                onValueChange={(v) => setType(v as InspectionType)}
                disabled={lockVehicleAndType}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="check_in">{t("inspections.checkin")}</SelectItem>
                  <SelectItem value="check_out">{t("inspections.checkout")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5">
                <Gauge className="h-3.5 w-3.5" />
                {t("inspections.mileageLabel")}
              </Label>
              <Input
                type="number"
                min={0}
                value={mileage}
                onChange={(e) => setMileage(e.target.value)}
                required
              />
            </div>

            {drivers.length > 0 && (
              <div className="space-y-2">
                <Label>{t("inspections.driverLabel")}</Label>
                <Select
                  value={driverId || "none"}
                  onValueChange={(v) => setDriverId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t("vehicles.noDriver")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("vehicles.noDriver")}</SelectItem>
                    {drivers.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.first_name} {d.last_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Fuel className="h-3.5 w-3.5" />
                {t("inspections.fuelLevel")}
              </span>
              <span className="font-semibold text-primary">{fuelLevel}%</span>
            </Label>
            <div className="grid grid-cols-5 gap-2">
              {[0, 25, 50, 75, 100].map((level) => (
                <Button
                  key={level}
                  type="button"
                  size="sm"
                  variant={fuelLevel === level ? "default" : "outline"}
                  onClick={() => setFuelLevel(level)}
                >
                  {level}%
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <Label>{t("inspections.checklistTitle")}</Label>
            <div className="space-y-2 rounded-lg border border-border p-3 bg-muted/20">
              {checklistItems.map((item) => (
                <div
                  key={item.key}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border/60 last:border-0 last:pb-0"
                >
                  <span className="text-sm font-medium">{item.label}</span>
                  <div className="grid grid-cols-3 gap-1.5 shrink-0">
                    {statusOptions.map((opt) => {
                      const active = checklist[item.key] === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCheckItem(item.key, opt.value)}
                          className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                            active
                              ? opt.activeClass
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("common.notes")}</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t("inspections.notesPlaceholder")}
              rows={2}
              maxLength={500}
            />
          </div>

          <div className="flex gap-2">
            <Button type="submit" className="flex-1" disabled={!vehicleId}>
              {t("inspections.saveInspection")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => onOpenChange(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
