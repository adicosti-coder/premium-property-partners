import { getActiveProperties } from "./properties";

/**
 * Accommodation list order. NordOne and GREEN FOREST (Denya) exited the
 * portfolio on 20 Dec 2026 and are inactive in the catalogue, so the list
 * is exactly the 17 active stays in catalogue order.
 */
export const getAccommodationProperties = () => getActiveProperties();
