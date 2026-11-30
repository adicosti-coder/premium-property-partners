import { z } from "zod";

export const GUEST_GUIDE_SLUG = "ghid-turistic-timisoara-atractii-activitati";

export const guestGuideEmailSchema = z.string().trim().email().max(255);

export const getGuestGuidePath = (language: string) =>
  `/blog/${GUEST_GUIDE_SLUG}${language === "en" ? "?lang=en" : ""}`;
