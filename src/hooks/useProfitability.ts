import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { startOfMonth, subMonths, format } from "date-fns";

export interface VehicleProfitability {
  id: string;
  model: string;
  plateNumber: string;
  totalRevenue: number;
  totalExpenses: number;
  maintenanceCosts: number;
  monthlyCosts: number;
  profit: number;
  profitMargin: number;
  mileage: number;
  costPerKm: number;
  status: "profitable" | "low" | "loss";
}

export interface DriverPerformance {
  id: string;
  firstName: string;
  lastName: string;
  totalRevenue: number;
  shiftCount: number;
  avgRevenuePerShift: number;
  totalKm: number;
  performanceLevel: "excellent" | "average" | "poor";
  performancePercent: number;
}

export interface ProfitabilitySummary {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  profitMargin: number;
  bestVehicle: VehicleProfitability | null;
  worstVehicle: VehicleProfitability | null;
  vehicles: VehicleProfitability[];
  drivers: DriverPerformance[];
  todayProfit: number;
  monthProfit: number;
}

export const useProfitability = () => {
  const { user } = useAuth();
  const [data, setData] = useState<ProfitabilitySummary | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfitability = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    const today = new Date();
    const monthStart = startOfMonth(today);
    const threeMonthsAgo = subMonths(today, 3);
    const todayStr = format(today, "yyyy-MM-dd");
    const monthStartStr = format(monthStart, "yyyy-MM-dd");
    const threeMonthsAgoStr = format(threeMonthsAgo, "yyyy-MM-dd");

    const [
      { data: vehicles },
      { data: incomes },
      { data: expenses },
      { data: maintenance },
      { data: shifts },
      { data: drivers },
    ] = await Promise.all([
      supabase.from("vehicles").select("*").eq("user_id", user.id),
      supabase.from("incomes").select("*").eq("user_id", user.id).gte("date", threeMonthsAgoStr),
      supabase.from("expenses").select("*").eq("user_id", user.id).gte("date", threeMonthsAgoStr),
      supabase.from("maintenance").select("*").eq("user_id", user.id).gte("date", threeMonthsAgoStr),
      supabase.from("shifts").select("*").eq("user_id", user.id).gte("created_at", threeMonthsAgo.toISOString()),
      supabase.from("drivers").select("*").eq("user_id", user.id),
    ]);

    const vehicleProfitability: VehicleProfitability[] = (vehicles || []).map((vehicle) => {
      const vehicleShifts = (shifts || []).filter((s) => s.vehicle_id === vehicle.id);
      const shiftRevenue = vehicleShifts.reduce((sum, s) => sum + Number(s.total_revenue || 0), 0);

      // Include manual/non-shift incomes linked directly to this vehicle without double-counting shift closures
      const standaloneIncomeRevenue = (incomes || [])
        .filter((i) => i.vehicle_id === vehicle.id && !i.shift_id)
        .reduce((sum, i) => sum + Number(i.amount || 0), 0);

      const totalRevenue = shiftRevenue + standaloneIncomeRevenue;

      const vehicleMaintenance = (maintenance || [])
        .filter((m) => m.vehicle_id === vehicle.id)
        .reduce((sum, m) => sum + Number(m.cost || 0), 0);

      // Non-shift vehicle expenses excluding duplicate maintenance entries already tallied above
      const standaloneVehicleExpenses = (expenses || [])
        .filter((e) => e.vehicle_id === vehicle.id && !e.shift_id && e.category !== "maintenance")
        .reduce((sum, e) => sum + Number(e.amount || 0), 0);

      const monthlyCosts =
        (Number(vehicle.monthly_insurance_cost || 0) + Number(vehicle.monthly_lease_cost || 0)) * 3;

      const fuelCosts = vehicleShifts.reduce((sum, s) => sum + Number(s.fuel_cost || 0), 0);

      const totalExpenses = vehicleMaintenance + standaloneVehicleExpenses + monthlyCosts + fuelCosts;
      const profit = totalRevenue - totalExpenses;
      const profitMargin = totalRevenue > 0 ? (profit / totalRevenue) * 100 : 0;

      const totalKm = vehicleShifts.reduce((sum, s) => {
        const km = (s.end_mileage || 0) - (s.start_mileage || 0);
        return sum + Math.max(0, km);
      }, 0);
      const costPerKm = totalKm > 0 ? totalExpenses / totalKm : 0;

      let status: "profitable" | "low" | "loss" = "profitable";
      if (profitMargin < 0) status = "loss";
      else if (profitMargin < 15) status = "low";

      return {
        id: vehicle.id,
        model: vehicle.model,
        plateNumber: vehicle.plate_number,
        totalRevenue,
        totalExpenses,
        maintenanceCosts: vehicleMaintenance,
        monthlyCosts,
        profit,
        profitMargin,
        mileage: vehicle.mileage,
        costPerKm,
        status,
      };
    });

    const driverPerformance: DriverPerformance[] = (drivers || []).map((driver) => {
      const driverShifts = (shifts || []).filter((s) => s.driver_id === driver.id && s.status === "completed");
      const totalRevenue = driverShifts.reduce((sum, s) => sum + Number(s.total_revenue || 0), 0);
      const shiftCount = driverShifts.length;
      const avgRevenuePerShift = shiftCount > 0 ? totalRevenue / shiftCount : 0;

      const totalKm = driverShifts.reduce((sum, s) => {
        const km = (s.end_mileage || 0) - (s.start_mileage || 0);
        return sum + Math.max(0, km);
      }, 0);

      const avgTarget = 150000;
      const performancePercent = Math.min(100, (avgRevenuePerShift / avgTarget) * 100);

      let performanceLevel: "excellent" | "average" | "poor" = "average";
      if (performancePercent >= 80) performanceLevel = "excellent";
      else if (performancePercent < 50) performanceLevel = "poor";

      return {
        id: driver.id,
        firstName: driver.first_name,
        lastName: driver.last_name,
        totalRevenue,
        shiftCount,
        avgRevenuePerShift,
        totalKm,
        performanceLevel,
        performancePercent,
      };
    });

    const totalRevenue = vehicleProfitability.reduce((sum, v) => sum + v.totalRevenue, 0);
    const totalExpenses = vehicleProfitability.reduce((sum, v) => sum + v.totalExpenses, 0);
    const netProfit = totalRevenue - totalExpenses;
    const profitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    const sortedVehicles = [...vehicleProfitability].sort((a, b) => b.profit - a.profit);
    const bestVehicle = sortedVehicles[0] || null;
    const worstVehicle = sortedVehicles[sortedVehicles.length - 1] || null;

    const todayIncomes = (incomes || []).filter((i) => i.date === todayStr);
    const todayExpenses = (expenses || []).filter((e) => e.date === todayStr);
    const todayProfit =
      todayIncomes.reduce((sum, i) => sum + Number(i.amount), 0) -
      todayExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

    const monthIncomes = (incomes || []).filter((i) => i.date >= monthStartStr && i.date <= todayStr);
    const monthExpenses = (expenses || []).filter((e) => e.date >= monthStartStr && e.date <= todayStr);
    const monthProfit =
      monthIncomes.reduce((sum, i) => sum + Number(i.amount), 0) -
      monthExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

    setData({
      totalRevenue,
      totalExpenses,
      netProfit,
      profitMargin,
      bestVehicle,
      worstVehicle,
      vehicles: vehicleProfitability,
      drivers: driverPerformance,
      todayProfit,
      monthProfit,
    });
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void fetchProfitability();
  }, [fetchProfitability]);

  return { data, loading, refetch: fetchProfitability };
};
