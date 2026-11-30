import { getActiveProperties } from "./properties";

export const getAccommodationProperties = () => {
  const active = getActiveProperties();
  const lastSlugs = ["green-forest-apart-hotel", "nordone-apart-hotel-premium"];
  return [
    ...active.filter((property) => !lastSlugs.includes(property.slug)),
    ...lastSlugs.flatMap((slug) => active.filter((property) => property.slug === slug)),
  ];
};