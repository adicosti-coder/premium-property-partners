# Data rules
- Withdrawn zone/complex addresses live only in `removedZonePaths.ts`, used by App routes and prerender redirect documents — old links never land on a 404.
- Imported Sunset/Ateneo galleries reference immutable asset pointers through `sunsetAteneoBooking.ts` — keeps image URLs and bilingual descriptions paired without remote hotlinks.
