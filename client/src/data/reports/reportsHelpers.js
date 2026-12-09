/**
 * Consolidated analytics & reporting series derived from hotels, bookings, payments, and rooms.
 */

export const MONTHLY_REVENUE_SERIES = [
  { month: 'Jul', revenue: 184500, target: 175000, occupancy: 78, bookings: 92 },
  { month: 'Aug', revenue: 212400, target: 195000, occupancy: 86, bookings: 108 },
  { month: 'Sep', revenue: 196200, target: 185000, occupancy: 81, bookings: 96 },
  { month: 'Oct', revenue: 178900, target: 180000, occupancy: 76, bookings: 88 },
  { month: 'Nov', revenue: 169400, target: 165000, occupancy: 74, bookings: 84 },
  { month: 'Dec', revenue: 228600, target: 210000, occupancy: 88, bookings: 114 },
];

export const BRANCH_BASELINE_METRICS = {
  'hotel-geneva-01': { monthlyRevenue: 68400, occupancyRate: 84, adr: 985, revpar: 827 },
  'hotel-kyoto-02': { monthlyRevenue: 44200, occupancyRate: 89, adr: 1120, revpar: 997 },
  'hotel-ravello-03': { monthlyRevenue: 39800, occupancyRate: 79, adr: 940, revpar: 743 },
  'hotel-paris-04': { monthlyRevenue: 36500, occupancyRate: 86, adr: 890, revpar: 765 },
  'hotel-milan-05': { monthlyRevenue: 29400, occupancyRate: 75, adr: 780, revpar: 585 },
  'hotel-zermatt-06': { monthlyRevenue: 46100, occupancyRate: 91, adr: 1240, revpar: 1128 },
  'hotel-alula-07': { monthlyRevenue: 34900, occupancyRate: 73, adr: 1180, revpar: 861 },
  'hotel-newyork-08': { monthlyRevenue: 54800, occupancyRate: 88, adr: 1060, revpar: 933 },
  'hotel-menorca-09': { monthlyRevenue: 24500, occupancyRate: 71, adr: 720, revpar: 511 },
};

export const buildBranchMonthlySeries = (hotelId) => {
  const base = BRANCH_BASELINE_METRICS[hotelId]?.monthlyRevenue || 42000;
  const occBase = BRANCH_BASELINE_METRICS[hotelId]?.occupancyRate || 80;
  const factors = [0.84, 0.96, 0.91, 0.85, 0.82, 1.05];
  const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  return months.map((month, idx) => ({
    month,
    revenue: Math.round(base * factors[idx]),
    target: Math.round(base * 0.9),
    occupancy: Math.min(98, Math.max(55, Math.round(occBase + (idx - 3) * 2.5))),
    adr: Math.round((BRANCH_BASELINE_METRICS[hotelId]?.adr || 880) * (0.94 + idx * 0.018)),
  }));
};
