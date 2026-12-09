# Data rules
- Withdrawn zone/complex addresses live only in `removedZonePaths.ts`, used by App routes and prerender redirect documents — old links never land on a 404.
- Imported Sunset/Ateneo galleries reference immutable asset pointers through `sunsetAteneoBooking.ts` — keeps image URLs and bilingual descriptions paired without remote hotlinks.
- Accommodation presentation order comes from `accommodationOrder.ts`, independently of property IDs and the source array — prevents reordering from changing property identity.
- Case studies: one `CaseStudyData` object per study in `src/data/caseStudies/`, rendered by `CaseStudyTemplate`; real data only with `ownerConsent: true` — keeps owner data out until written consent.
