export const OWNER_PACKAGES = {
  starter: { commission: 0.15, cleaningCoordination: false, ownerCollects: true, dynamicPricing: false, premiumChannels: false, liveReports: false, smartLock: false, dedicatedManager: false },
  essential: { commission: 0.18, cleaningCoordination: true, ownerCollects: true, dynamicPricing: false, premiumChannels: false, liveReports: false, smartLock: false, dedicatedManager: false },
  standard: { commission: 0.20, cleaningCoordination: true, ownerCollects: true, dynamicPricing: true, premiumChannels: true, liveReports: true, smartLock: true, dedicatedManager: false },
  premium: { commission: 0.25, cleaningCoordination: true, ownerCollects: false, dynamicPricing: true, premiumChannels: true, liveReports: true, smartLock: true, dedicatedManager: true },
} as const;

export const GUEST_RESPONSE_MAX_MINUTES = 60;
export const GUEST_RESPONSE_START_HOUR = 8;
export const GUEST_RESPONSE_END_HOUR = 22;
export const guestServiceText = {
  ro: "Răspuns la oaspeți sub 1 oră (08:00–22:00) și escaladare/suport urgențe 24/7",
  en: "Guest response under 1 hour (08:00–22:00) and 24/7 escalation/emergency support",
} as const;

export const ownerPackageSummary = {
  ro: {
    starter: "Fără coordonarea curățeniei și lenjeriilor; încasare la proprietar, canale de bază (Booking/Airbnb), tarifare standard, raport lunar fără raportare în timp real, fără coordonare smart lock.",
    essential: "Curățenie și lenjerii coordonate, suportate de oaspete și excluse din baza comisionului; încasare la proprietar, care emite documentele oaspeților, listare standard Booking/Airbnb, fără prețuri dinamice automate, fără 10+ canale și fără rapoarte în timp real.",
    standard: "Prețuri dinamice automate, self check-in cu smart lock, listare pe 10+ canale și rapoarte în timp real pentru proprietar; curățenie și lenjerii coordonate, suportate de oaspete și excluse din baza comisionului; încasare la proprietar, fără manager dedicat.",
    premium: "Toate beneficiile Standard, plus manager dedicat și încasare în cont colector; netul se virează în 3 zile lucrătoare după decontul de pe 10.",
  },
  en: {
    starter: "No cleaning or linen coordination; owner collects, basic channels (Booking/Airbnb), standard pricing, monthly report without real-time reporting, no smart-lock coordination.",
    essential: "Cleaning and linen coordinated, guest-paid and excluded from the commission base; owner collects and issues guest documents, standard Booking/Airbnb listing, no automatic dynamic pricing, no 10+ channels and no real-time reports.",
    standard: "Automatic dynamic pricing, self check-in with a smart lock, listing on 10+ channels and real-time reports for the owner; cleaning and linen coordinated, guest-paid and excluded from the commission base; owner collects, no dedicated manager.",
    premium: "All Standard benefits, plus a dedicated manager and a collector account; net wired within 3 working days after the statement on the 10th.",
  },
} as const;
export const cleaningHolidayNote = {
  ro: "* Curățenie: dublu pentru zilele declarate sărbători legale de către Guvern.",
  en: "* Cleaning: double on days declared public holidays by the Government.",
} as const;
