/** Planning rules the factory tunes in the admin (settings → planning) and the ETA engine reads. All "days" are working days. */
export interface PlanningSettings {
  /** real output as a percentage of the stations' nominal capacity (100 = nominal) */
  efficiencyPct: number;
  /** minutes lost per order for machine set-up / changeover */
  setupMinutesPerOrder: number;
  /** hours an order waits between steps (drying, curing …) */
  waitHours: number;
  /** share of doors that must be made again (percent) */
  reworkPct: number;
  /** delivery time of an ordinary order */
  deliveryDays: number;
  /** orders with more doors than this count as big orders */
  bigOrderDoors: number;
  /** delivery time of a big order */
  bigOrderDeliveryDays: number;
  /** no estimate is shorter than this (promise floor) */
  minLeadDays: number;
  /** supplier lead time for a material that has none of its own */
  defaultSupplierLeadDays: number;
}

export const DEFAULT_PLANNING: PlanningSettings = {
  efficiencyPct: 100, setupMinutesPerOrder: 0, waitHours: 0, reworkPct: 0, deliveryDays: 1, bigOrderDoors: 30, bigOrderDeliveryDays: 2, minLeadDays: 0, defaultSupplierLeadDays: 5,
};

/** [min, max] the server accepts for each planning field (rawaq-api docs/modules/12-planning.md R1; also bigOrderDeliveryDays ≥ deliveryDays) */
export const PLANNING_LIMITS: Record<keyof PlanningSettings, [number, number]> = {
  efficiencyPct: [50, 100], setupMinutesPerOrder: [0, 1440], waitHours: [0, 240], reworkPct: [0, 50], deliveryDays: [0, 30],
  bigOrderDoors: [1, 10000], bigOrderDeliveryDays: [0, 30], minLeadDays: [0, 120], defaultSupplierLeadDays: [0, 365],
};
