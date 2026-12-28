import { useState, useMemo, useEffect, useCallback, lazy, Suspense } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapPin, Star, Users, BedDouble, Heart, Wifi, Car, Key, Calendar, ArrowRight, Search, Filter, Sparkles, Euro, X, ArrowUpDown, TrendingUp, TrendingDown, Share2, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
const PageSeoGuide = lazy(() => import("@/components/PageSeoGuide"));
import PropertyImageCarousel from "@/components/PropertyImageCarousel";
import { PrefetchLink } from "@/components/PrefetchLink";
import { useLanguage } from "@/i18n/LanguageContext";
import { useFavorites } from "@/hooks/useFavorites";
import { usePynbookingLivePrices } from "@/hooks/usePynbookingLivePrices";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { properties as staticProperties } from "@/data/properties";
import { supabase } from "@/lib/supabaseClient";
import { getLegacyBookingPropertyId } from "@/lib/legacyBookingPropertyId";
import { DIRECT_BOOKING_NEWEST_SLUGS } from "@/lib/directBookingList";
import { toast } from "sonner";
import SEOHead from "@/components/SEOHead";
import GlobalConversionWidgets from "@/components/GlobalConversionWidgets";
import PageBreadcrumb from "@/components/PageBreadcrumb";
import BackToTop from "@/components/BackToTop";
import PageSummary from "@/components/PageSummary";
import { GUEST_SCORE_EN, GUEST_SCORE_RO } from "@/lib/businessFacts";

const formatBookingDate = (date: string) => {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;

  return new Intl.DateTimeFormat("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
};

const buildDirectBookingUrl = (bookingUrl: string, checkIn?: string, checkOut?: string) => {
  if (!checkIn || !checkOut) return bookingUrl;

  const url = new URL(bookingUrl);
  url.searchParams.set("arrivalDate", checkIn);
  url.searchParams.set("departureDate", checkOut);
  return url.toString();
};

const getFeatureIcon = (feature: string) => {
  switch (feature.toLowerCase()) {
    case "wifi":
      return <Wifi className="w-4 h-4" />;
    case "parcare":
      return <Car className="w-4 h-4" />;
    case "auto check-in":
      return <Key className="w-4 h-4" />;
    default:
      return null;
  }
};

const normalizeSearchValue = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const getLocationSearchTerms = (value: string) => {
  const normalizedValue = normalizeSearchValue(value);

  const locationAliases: Record<string, string[]> = {
    timisoara: ["timisoara", "timis", "tm"],
    ultracentral: ["ultracentral", "central", "centru", "centrul vechi", "unirii", "victoriei"],
    circumvalatiunii: ["circumvalatiunii", "circumvalatiunii", "iulius", "iulius mall", "city of mara"],
  };

  return locationAliases[normalizedValue] || [normalizedValue];
};

const getRatingOptions = (ratings: number[]) => {
  if (ratings.length === 0) {
    return ["9.5", "9.0", "8.5", "8.0"];
  }

  const uniqueRatings = Array.from(
    new Set(
      ratings
        .filter((rating) => Number.isFinite(rating) && rating > 0)
        .map((rating) => Math.floor(rating * 10) / 10)
    )
  )
    .sort((a, b) => b - a)
    .slice(0, 4);

  return uniqueRatings.map((rating) => rating.toFixed(1));
};

const Guests = () => {
  const { t, language } = useLanguage();
  const { toggleFavorite, isFavorite } = useFavorites();
  const [searchParams, setSearchParams] = useSearchParams();
  const checkInParam = searchParams.get("checkIn") || "";
  const checkOutParam = searchParams.get("checkOut") || "";
  const requestedGuests = useMemo(() => {
    const guests = searchParams.get("guests");
    if (!guests) return null;

    const parsedGuests = Number.parseInt(guests, 10);
    return Number.isFinite(parsedGuests) && parsedGuests > 0 ? parsedGuests : null;
  }, [searchParams]);
  const [dbOverrides, setDbOverrides] = useState<Record<string, Partial<{
    rating: number; reviews: number; images: string[];
    pricePerNight: number; capacity: number; bedrooms: number; bathrooms: number; size: number;
    description: string; descriptionEn: string; features: string[];
    bookingUrl: string; isActive: boolean;
  }>>>({});
  const [propertyDbIdsBySlug, setPropertyDbIdsBySlug] = useState<Record<string, string>>({});
  const [unavailablePropertySlugs, setUnavailablePropertySlugs] = useState<Set<string>>(new Set());
  // Preț + disponibilitate live din API-ul Pynbooking pentru perioada
  // aleasă; fără perioadă/eroare/slug nemapat rămâne prețul din catalog.
  const livePrices = usePynbookingLivePrices(
    useMemo(() => staticProperties.filter((p) => p.isActive !== false).map((p) => p.slug), []),
    checkInParam,
    checkOutParam,
    language,
  );
  // Valid=0 din API nu e dovedit ca „ocupat real” (documentația nu-l
  // definește; la audit 15–17 ian 2027, 10 din 16 erau unavailable),
  // deci lista NU mai filtrează pe unavailable din prețuri live.
  // Rămâne verificarea de disponibilitate existentă (unavailablePropertySlugs).
  const [isCheckingLiveAvailability, setIsCheckingLiveAvailability] = useState(false);

  // Fetch live data from DB to overlay on static properties
  useEffect(() => {
    const fetchDbData = async () => {
      // Fetch from properties table (admin overrides)
      const [{ data: propData }, { data: liveData }] = await Promise.all([
        supabase
          .from("properties")
          .select("id, slug, booking_rating, booking_review_count, images, image_path, base_price_per_night, capacity, bedrooms, bathrooms, size, description_ro, description_en, features, booking_url, is_active")
          .eq("listing_type", "cazare"),
        supabase
          .from("property_live_data")
          .select("property_slug, price_per_night, rating, reviews_count"),
      ]);

      const overrides: typeof dbOverrides = {};
      const dbIdsBySlug: Record<string, string> = {};

      // Apply admin property overrides first
      if (propData) {
        propData.forEach((row: any) => {
          if (row.slug) {
            if (row.id) {
              dbIdsBySlug[row.slug] = row.id;
            }
            overrides[row.slug] = {
              rating: row.booking_rating ?? undefined,
              reviews: row.booking_review_count ?? undefined,
              images: row.images?.length > 0 ? row.images : undefined,
              pricePerNight: row.base_price_per_night ?? undefined,
              capacity: row.capacity ?? undefined,
              bedrooms: row.bedrooms ?? undefined,
              bathrooms: row.bathrooms ?? undefined,
              size: row.size ?? undefined,
              description: row.description_ro ?? undefined,
              descriptionEn: row.description_en ?? undefined,
              features: row.features?.length > 0 ? row.features : undefined,
              bookingUrl: row.booking_url ?? undefined,
              isActive: row.is_active,
            };
          }
        });
      }

      // Apply scraped live data (prices & ratings from Pynbooking/Booking.com)
      if (liveData) {
        liveData.forEach((row: any) => {
          if (row.property_slug) {
            const existing = overrides[row.property_slug] || {};
            overrides[row.property_slug] = {
              ...existing,
              // Live scraped data takes priority over static, but admin overrides win
              pricePerNight: existing.pricePerNight ?? row.price_per_night ?? undefined,
              rating: existing.rating ?? row.rating ?? undefined,
              reviews: existing.reviews ?? row.reviews_count ?? undefined,
            };
          }
        });
      }

      setDbOverrides(overrides);
      setPropertyDbIdsBySlug(dbIdsBySlug);
    };
    fetchDbData();
  }, []);

  useEffect(() => {
    let isMounted = true;

    const fetchUnavailablePropertyIds = async () => {
      if (!checkInParam || !checkOutParam) {
        setUnavailablePropertySlugs(new Set());
        return;
      }

      setIsCheckingLiveAvailability(true);

      const propertyPayload = staticProperties.map((property) => ({
        slug: property.slug,
        bookingUrl: dbOverrides[property.slug]?.bookingUrl ?? property.bookingUrl,
      }));

      const { data: liveAvailability, error: liveAvailabilityError } = await supabase.functions.invoke("live-property-availability", {
        body: {
          checkIn: checkInParam,
          checkOut: checkOutParam,
          properties: propertyPayload,
        },
      });

      if (!liveAvailabilityError && liveAvailability?.unavailableSlugs && isMounted) {
        setUnavailablePropertySlugs(new Set(liveAvailability.unavailableSlugs));
        setIsCheckingLiveAvailability(false);
        return;
      }

      const { data, error } = await supabase
        .from("bookings")
        .select("property_id")
        .not("status", "eq", "cancelled")
        .lt("check_in", checkOutParam)
        .gt("check_out", checkInParam);

      if (error) {
        console.error("Error fetching booking availability:", error);
        if (isMounted) {
          setUnavailablePropertySlugs(new Set());
          setIsCheckingLiveAvailability(false);
        }
        return;
      }

      if (!isMounted) return;

      const unavailableDbIds = new Set(
        (data || [])
          .map((row) => String(row.property_id))
          .filter(Boolean)
      );

      const matchedSlugs = Object.entries(propertyDbIdsBySlug)
        .filter(([, dbId]) => {
          const legacyBookingId = getLegacyBookingPropertyId(dbId);

          return (
            unavailableDbIds.has(String(dbId)) ||
            (legacyBookingId !== null && unavailableDbIds.has(String(legacyBookingId)))
          );
        })
        .map(([slug]) => slug);

      setUnavailablePropertySlugs(new Set(matchedSlugs));
      setIsCheckingLiveAvailability(false);
    };

    fetchUnavailablePropertyIds();

    return () => {
      isMounted = false;
    };
  }, [checkInParam, checkOutParam, propertyDbIdsBySlug, dbOverrides]);

  // Merge static data with DB overrides
  const properties = useMemo(() => {
    return staticProperties.map(p => {
      const o = dbOverrides[p.slug];
      const live = livePrices[p.slug];
      // Prețul live e în lei; pricePerNight rămâne tariful din catalog
      // în euro (filtru/sortare), badge-ul arată lei etichetați clar.
      const liveLeiPerNight = live?.status === "priced" && live.mediumPrice ? Math.round(live.mediumPrice) : undefined;
      if (!o) return { ...p, liveLeiPerNight };
      return {
        ...p,
        liveLeiPerNight,
        rating: o.rating ?? p.rating,
        reviews: o.reviews ?? p.reviews,
        pricePerNight: o.pricePerNight ?? p.pricePerNight,
        capacity: o.capacity ?? p.capacity,
        bedrooms: o.bedrooms ?? p.bedrooms,
        bathrooms: o.bathrooms ?? p.bathrooms,
        size: o.size ?? p.size,
        description: o.description ?? p.description,
        descriptionEn: o.descriptionEn ?? p.descriptionEn,
        features: o.features ?? p.features,
        bookingUrl: o.bookingUrl ?? p.bookingUrl,
        // A catalogue-exited unit (isActive: false) is never reactivated by a DB override.
        isActive: p.isActive === false ? false : o.isActive ?? p.isActive,
        // Only override images if DB has non-empty array with http URLs
        images: o.images && o.images.some((img: string) => img.startsWith("http"))
          ? o.images
          : p.images,
      };
    });
  }, [dbOverrides, livePrices]);
  // Initialize state from URL params
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") || "");
  const [selectedLocation, setSelectedLocation] = useState(() => searchParams.get("location") || "all");
  const [selectedCapacity, setSelectedCapacity] = useState(() => searchParams.get("capacity") || "all");
  
  // Price filter - only consider active properties
  const priceRange = useMemo(() => {
    const activeProperties = properties.filter(p => p.isActive !== false);
    const prices = activeProperties.map(p => p.pricePerNight);
    return { min: Math.min(...prices), max: Math.max(...prices) };
  }, [properties]);
  
  const [priceFilter, setPriceFilter] = useState<[number, number]>(() => {
    const minPrice = searchParams.get("minPrice");
    const maxPrice = searchParams.get("maxPrice");
    return [
      minPrice ? parseInt(minPrice) : priceRange.min,
      maxPrice ? parseInt(maxPrice) : priceRange.max
    ];
  });
  const isPriceFiltered = priceFilter[0] !== priceRange.min || priceFilter[1] !== priceRange.max;
  
  // Sort
  const [sortBy, setSortBy] = useState<"default" | "price-asc" | "price-desc" | "rating-desc">(() => {
    const sort = searchParams.get("sort");
    return (sort as typeof sortBy) || "default";
  });
  
  // Rating filter
  const [minRating, setMinRating] = useState<string>(() => searchParams.get("rating") || "all");

  // Sync state to URL
  const updateURL = useCallback(() => {
    const params = new URLSearchParams();
    
    if (searchQuery) params.set("q", searchQuery);
    if (checkInParam) params.set("checkIn", checkInParam);
    if (checkOutParam) params.set("checkOut", checkOutParam);
    if (requestedGuests) params.set("guests", requestedGuests.toString());
    if (selectedLocation !== "all") params.set("location", selectedLocation);
    if (selectedCapacity !== "all") params.set("capacity", selectedCapacity);
    if (priceFilter[0] !== priceRange.min) params.set("minPrice", priceFilter[0].toString());
    if (priceFilter[1] !== priceRange.max) params.set("maxPrice", priceFilter[1].toString());
    if (sortBy !== "default") params.set("sort", sortBy);
    if (minRating !== "all") params.set("rating", minRating);
    
    setSearchParams(params, { replace: true });
  }, [searchQuery, checkInParam, checkOutParam, requestedGuests, selectedLocation, selectedCapacity, priceFilter, sortBy, minRating, priceRange, setSearchParams]);

  // Update URL when filters change
  useEffect(() => {
    updateURL();
  }, [updateURL]);

  // Share URL function
  const shareFilters = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success(language === 'ro' ? 'Link copiat!' : 'Link copied!', {
        description: language === 'ro' ? 'Poți partaja acest link pentru a arăta căutarea ta.' : 'You can share this link to show your search.'
      });
    } catch {
      toast.error(language === 'ro' ? 'Eroare la copiere' : 'Failed to copy');
    }
  };

  // Scroll animations
  const { ref: heroRef, isVisible: heroVisible } = useScrollAnimation({ threshold: 0.1 });
  const { ref: filtersRef, isVisible: filtersVisible } = useScrollAnimation({ threshold: 0.1 });
  const { ref: gridRef, isVisible: gridVisible } = useScrollAnimation({ threshold: 0.02 });
  const { ref: ctaRef, isVisible: ctaVisible } = useScrollAnimation({ threshold: 0.2 });

  const locations = useMemo(() => {
    const activeProperties = properties.filter(p => p.isActive !== false);
    const locs = [...new Set(activeProperties.map(p => p.location))];
    return locs.sort();
  }, []);

  const filteredProperties = useMemo(() => {
    let result = properties.filter((property) => {
      // Filter out inactive properties first
      if (property.isActive === false) return false;

        if (checkInParam && checkOutParam && unavailablePropertySlugs.has(property.slug)) {
        return false;
      }

      if (requestedGuests && property.capacity < requestedGuests) {
        return false;
      }
      
      if (searchQuery) {
        const query = normalizeSearchValue(searchQuery);
        const searchableContent = normalizeSearchValue([
          property.name,
          property.location,
          property.description,
          property.descriptionEn,
          ...(property.features || []),
          ...(property.amenities || []),
        ].join(" "));

        if (!searchableContent.includes(query)) return false;
      }
      
      if (selectedLocation !== "all") {
        const locationTerms = getLocationSearchTerms(selectedLocation);
        const searchableLocation = normalizeSearchValue([
          property.location,
          property.name,
          property.description,
          ...(property.features || []),
          ...(property.amenities || []),
        ].join(" "));

        if (!locationTerms.some((term) => searchableLocation.includes(term))) {
          return false;
        }
      }
      
      if (selectedCapacity !== "all") {
        const capacity = property.capacity;
        if (selectedCapacity === "1-2" && capacity > 2) return false;
        if (selectedCapacity === "3-4" && (capacity < 3 || capacity > 4)) return false;
        if (selectedCapacity === "5+" && capacity < 5) return false;
      }
      
      // Price filter
      if (property.pricePerNight < priceFilter[0] || property.pricePerNight > priceFilter[1]) {
        return false;
      }
      
      // Rating filter
      if (minRating !== "all" && property.rating < parseFloat(minRating)) {
        return false;
      }
      
      return true;
    });

    // Sort. Default puts the newest apartments first (Adrian, 20 Dec 2026),
    // the same order as the direct-booking list, so they cannot look missing
    // at the end of the catalogue.
    if (sortBy === "default") {
      const newestRank = (slug: string) => {
        const rank = (DIRECT_BOOKING_NEWEST_SLUGS as readonly string[]).indexOf(slug);
        return rank === -1 ? DIRECT_BOOKING_NEWEST_SLUGS.length : rank;
      };
      result = [...result].sort((a, b) => newestRank(a.slug) - newestRank(b.slug));
    } else {
      result = [...result].sort((a, b) => {
        switch (sortBy) {
          case "price-asc":
            return a.pricePerNight - b.pricePerNight;
          case "price-desc":
            return b.pricePerNight - a.pricePerNight;
          case "rating-desc":
            return b.rating - a.rating;
          default:
            return 0;
        }
      });
    }

    return result;
  }, [properties, checkInParam, checkOutParam, unavailablePropertySlugs, requestedGuests, searchQuery, selectedLocation, selectedCapacity, priceFilter, sortBy, minRating]);

  const propertiesWithBookingUrl = useMemo(() => {
    return filteredProperties.map((property) => ({
      ...property,
      bookingUrl: buildDirectBookingUrl(property.bookingUrl, checkInParam, checkOutParam),
    }));
  }, [filteredProperties, checkInParam, checkOutParam]);

  const ratingOptions = useMemo(() => {
    return getRatingOptions(
      properties
        .map((property) => Number(property.rating))
        .filter((rating) => Number.isFinite(rating))
    );
  }, [properties]);

const hasActiveFilters = searchQuery || checkInParam || checkOutParam || requestedGuests || selectedLocation !== "all" || selectedCapacity !== "all" || isPriceFiltered || sortBy !== "default" || minRating !== "all";

  const clearAllFilters = () => {
    setSearchQuery("");
    setSelectedLocation("all");
    setSelectedCapacity("all");
    setPriceFilter([priceRange.min, priceRange.max]);
    setSortBy("default");
    setMinRating("all");
    setSearchParams({}, { replace: true });
  };

  const handleToggleFavorite = (propertyId: string, propertyName: string) => {
    const wasFavorite = isFavorite(propertyId);
    toggleFavorite(propertyId);
    toast(wasFavorite ? t.portfolio.favorites.removed : t.portfolio.favorites.added, {
      description: propertyName,
    });
  };

  const seoContent = {
    ro: {
      title: "Cazare Regim Hotelier Timișoara | ApArt Hotel — de la 250 RON",
      description: `Apartamente regim hotelier în Timișoara — Cetate, Iosefin, Fabric, Dumbrăvița. Check-in digital 24/7, Wi-Fi, parcare. ${GUEST_SCORE_RO}/10 Booking. Rezervă direct.`
    },
    en: {
      title: "Short-Term Accommodation Timișoara | ApArt Hotel — from 250 RON",
      description: `Hotel-style apartments in Timișoara — Cetate, Iosefin, Fabric, Dumbrăvița. Self check-in 24/7, Wi-Fi, parking. ${GUEST_SCORE_EN}/10 Booking. Book direct.`
    }
  };

  const seo = seoContent[language as keyof typeof seoContent] || seoContent.ro;

  const breadcrumbItems = [
    { label: language === "ro" ? "Apartamente" : "Apartments" }
  ];

  // Generate ItemList JSON-LD schema for properties
  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "name": language === 'ro' ? "Apartamente de închiriat în Timișoara" : "Apartments for rent in Timișoara",
    "description": seo.description,
    "numberOfItems": filteredProperties.length,
    "itemListElement": filteredProperties.slice(0, 10).map((property, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "item": {
        "@type": "Apartment",
        "name": property.name,
        "description": language === 'ro' ? property.description : property.descriptionEn,
        "url": `https://realtrust.ro/proprietate/${property.slug}`,
        "image": property.images?.[0] || "/placeholder.svg",
        "address": {
          "@type": "PostalAddress",
          "addressLocality": property.location,
          "addressRegion": "Timiș",
          "addressCountry": "RO"
        },
        "numberOfRooms": property.bedrooms,
        "occupancy": {
          "@type": "QuantitativeValue",
          "value": property.capacity
        }
      }
    }))
  };

  return (
    <div className="min-h-screen bg-background">
      <SEOHead 
        title={seo.title}
        description={seo.description}
        url="https://realtrust.ro/oaspeti"
        noIndex={true}
        jsonLd={itemListSchema}
        breadcrumbItems={[
          { name: language === "ro" ? "Acasă" : "Home", url: "https://realtrust.ro" },
          { name: language === "ro" ? "Apartamente" : "Apartments", url: "https://realtrust.ro/oaspeti" },
        ]}
      />
      <Header />
      <PageSummary
        summaryRo="Toate apartamentele RealTrust disponibile pentru închiriere pe termen scurt în Timișoara. Filtrează după preț, locație și dotări. Rezervare directă cu cel mai bun preț."
        summaryEn="All RealTrust apartments available for short-term rental in Timișoara. Filter by price, location and amenities. Direct booking with the best price."
      />
      
      {/* Breadcrumb */}
      <div className="container mx-auto px-6 pt-24">
        <PageBreadcrumb items={breadcrumbItems} />
      </div>
      
      {/* Hero Section - Guest White/Grey Minimalist Theme */}
      <section className="relative pt-32 pb-20 bg-gradient-to-b from-slate-100/50 dark:from-slate-800/30 to-background overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,hsl(0_0%_90%/0.3),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,hsl(0_0%_20%/0.2),transparent_70%)]" />
        {/* Floating decorations - subtle grey tones */}
        <div className="absolute top-40 left-[10%] w-20 h-20 bg-slate-300/20 dark:bg-slate-700/20 rounded-full blur-2xl animate-pulse" />
        <div className="absolute top-60 right-[10%] w-32 h-32 bg-slate-200/20 dark:bg-slate-600/15 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
        <div className="absolute bottom-20 left-1/4 w-24 h-24 bg-slate-300/20 dark:bg-slate-700/20 rounded-full blur-2xl animate-pulse" style={{ animationDelay: '2s' }} />
        
        <div 
          ref={heroRef}
          className={`container mx-auto px-6 relative z-10 transition-all duration-1000 ${
            heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'
          }`}
        >
          <div className="text-center max-w-3xl mx-auto">
            <div 
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-200/50 dark:bg-slate-700/50 border border-slate-300/50 dark:border-slate-600/50 mb-6 transition-all duration-700 ${
                heroVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
              }`}
              style={{ transitionDelay: '200ms' }}
            >
              <Sparkles className="w-4 h-4 text-slate-600 dark:text-slate-300 animate-pulse" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                ApArt Hotel
              </span>
            </div>
            <h1 
              className={`text-4xl md:text-5xl lg:text-6xl font-serif font-bold text-foreground mb-6 transition-all duration-700 ${
                heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
              }`}
              style={{ transitionDelay: '300ms' }}
            >
              {language === 'ro' ? (
                <>Cazare Regim Hotelier <span className="text-slate-700 dark:text-slate-200">Timișoara</span> — Apartamente ApArt Hotel</>
              ) : (
                <>Short-Term <span className="text-slate-700 dark:text-slate-200">Stays in Timișoara</span> — ApArt Hotel Apartments</>
              )}
            </h1>
            <p 
              className={`text-lg text-muted-foreground mb-8 transition-all duration-700 ${
                heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
              }`}
              style={{ transitionDelay: '400ms' }}
            >
              {language === 'ro' 
                ? 'Descoperă colecția noastră de apartamente premium în cele mai căutate zone din Timișoara. Rezervare directă, fără comisioane ascunse.'
                : 'Discover our collection of premium apartments in Timișoara\'s most sought-after locations. Direct booking, no hidden fees.'}
            </p>
          </div>
        </div>
      </section>

      {/* Filters Section */}
      <section 
        ref={filtersRef}
        className={`py-8 border-b border-border bg-card/50 transition-all duration-700 ${
          filtersVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
        }`}
      >
        <div className="container mx-auto px-6">
          <div 
            className={`flex flex-col md:flex-row gap-4 items-center justify-center transition-all duration-500 ${
              filtersVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
            }`}
            style={{ transitionDelay: '150ms' }}
          >
            <div className="relative flex-1 max-w-md w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={language === 'ro' ? 'Caută apartamente...' : 'Search apartments...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 transition-shadow duration-300 focus:shadow-lg focus:shadow-primary/10"
              />
            </div>
            
            <Select value={selectedLocation} onValueChange={setSelectedLocation}>
              <SelectTrigger className="w-full md:w-[180px] transition-shadow duration-300 hover:shadow-md">
                <MapPin className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder={language === 'ro' ? 'Locație' : 'Location'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{language === 'ro' ? 'Toate locațiile' : 'All locations'}</SelectItem>
                {locations.map((loc) => (
                  <SelectItem key={loc} value={loc}>{loc}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={selectedCapacity} onValueChange={setSelectedCapacity}>
              <SelectTrigger className="w-full md:w-[180px] transition-shadow duration-300 hover:shadow-md">
                <Users className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder={language === 'ro' ? 'Capacitate' : 'Capacity'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{language === 'ro' ? 'Orice capacitate' : 'Any capacity'}</SelectItem>
                <SelectItem value="1-2">1-2 {language === 'ro' ? 'oaspeți' : 'guests'}</SelectItem>
                <SelectItem value="3-4">3-4 {language === 'ro' ? 'oaspeți' : 'guests'}</SelectItem>
                <SelectItem value="5+">5+ {language === 'ro' ? 'oaspeți' : 'guests'}</SelectItem>
              </SelectContent>
            </Select>

            {/* Rating Filter */}
            <Select value={minRating} onValueChange={setMinRating}>
              <SelectTrigger className={`w-full md:w-[160px] transition-shadow duration-300 hover:shadow-md ${
                minRating !== "all" ? 'border-primary text-primary' : ''
              }`}>
                <Star className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder="Rating" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{language === 'ro' ? 'Orice rating' : 'Any rating'}</SelectItem>
                {ratingOptions.map((rating) => (
                  <SelectItem key={rating} value={rating}>
                    <span className="flex items-center gap-1">
                      <Star className="w-3 h-3 fill-primary text-primary" /> {rating}+
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Price Filter */}
            <Popover>
              <PopoverTrigger asChild>
                <Button 
                  variant="outline" 
                  className={`w-full md:w-[180px] justify-start transition-shadow duration-300 hover:shadow-md ${
                    isPriceFiltered ? 'border-primary text-primary' : ''
                  }`}
                >
                  <Euro className="w-4 h-4 mr-2 text-muted-foreground" />
                  {isPriceFiltered 
                    ? `€${priceFilter[0]} - €${priceFilter[1]}`
                    : (language === 'ro' ? 'Preț' : 'Price')
                  }
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-4 bg-popover border border-border" align="start">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium text-sm text-foreground">
                      {language === 'ro' ? 'Interval de preț' : 'Price range'}
                    </h4>
                    {isPriceFiltered && (
                      <Button 
                        variant="ghost" 
                        size="sm" 
                        onClick={() => setPriceFilter([priceRange.min, priceRange.max])}
                        className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {language === 'ro' ? 'Resetează' : 'Reset'}
                      </Button>
                    )}
                  </div>
                  
                  <div className="px-2">
                    <Slider
                      value={priceFilter}
                      onValueChange={(value) => setPriceFilter(value as [number, number])}
                      min={priceRange.min}
                      max={priceRange.max}
                      step={5}
                      className="w-full"
                    />
                  </div>
                  
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex-1">
                      <label className="text-xs text-muted-foreground mb-1 block">Min</label>
                      <div className="flex items-center gap-1 px-3 py-2 rounded-md border border-input bg-background">
                        <Euro className="w-3 h-3 text-muted-foreground" />
                        <span className="text-sm font-medium">{priceFilter[0]}</span>
                      </div>
                    </div>
                    <div className="text-muted-foreground mt-4">—</div>
                    <div className="flex-1">
                      <label className="text-xs text-muted-foreground mb-1 block">Max</label>
                      <div className="flex items-center gap-1 px-3 py-2 rounded-md border border-input bg-background">
                        <Euro className="w-3 h-3 text-muted-foreground" />
                        <span className="text-sm font-medium">{priceFilter[1]}</span>
                      </div>
                    </div>
                  </div>
                  
                  <p className="text-xs text-muted-foreground text-center">
                    {language === 'ro' ? 'per noapte' : 'per night'}
                  </p>
                </div>
              </PopoverContent>
            </Popover>

            {/* Sort */}
            <Select value={sortBy} onValueChange={(value) => setSortBy(value as typeof sortBy)}>
              <SelectTrigger className={`w-full md:w-[180px] transition-shadow duration-300 hover:shadow-md ${
                sortBy !== "default" ? 'border-primary text-primary' : ''
              }`}>
                <ArrowUpDown className="w-4 h-4 mr-2 text-muted-foreground" />
                <SelectValue placeholder={language === 'ro' ? 'Sortare' : 'Sort'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">
                  {language === 'ro' ? 'Implicit' : 'Default'}
                </SelectItem>
                <SelectItem value="price-asc">
                  <span className="flex items-center gap-2">
                    <TrendingUp className="w-3 h-3" />
                    {language === 'ro' ? 'Preț crescător' : 'Price: Low to High'}
                  </span>
                </SelectItem>
                <SelectItem value="price-desc">
                  <span className="flex items-center gap-2">
                    <TrendingDown className="w-3 h-3" />
                    {language === 'ro' ? 'Preț descrescător' : 'Price: High to Low'}
                  </span>
                </SelectItem>
                <SelectItem value="rating-desc">
                  <span className="flex items-center gap-2">
                    <Star className="w-3 h-3" />
                    {language === 'ro' ? 'Rating' : 'Top Rated'}
                  </span>
                </SelectItem>
              </SelectContent>
            </Select>

            {/* Share search */}
            {hasActiveFilters && (
              <Button 
                variant="outline" 
                size="sm"
                onClick={shareFilters}
                className="text-muted-foreground hover:text-foreground"
              >
                <Share2 className="w-4 h-4 mr-1" />
                {language === 'ro' ? 'Partajează' : 'Share'}
              </Button>
            )}

            {/* Clear all filters */}
            {hasActiveFilters && (
              <Button 
                variant="ghost" 
                size="sm"
                onClick={clearAllFilters}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4 mr-1" />
                {language === 'ro' ? 'Șterge' : 'Clear'}
              </Button>
            )}
          </div>
          
          <div 
            className={`text-center mt-4 transition-all duration-500 ${
              filtersVisible ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ transitionDelay: '300ms' }}
          >
            {(checkInParam || checkOutParam || requestedGuests) && (
              <div className="mb-3 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
                {checkInParam && checkOutParam && (
                    <span className="rounded-full bg-muted px-3 py-1 font-medium text-foreground">
                      {language === 'ro' ? 'Perioadă:' : 'Period:'} {formatBookingDate(checkInParam)} → {formatBookingDate(checkOutParam)}
                  </span>
                )}
                {requestedGuests && (
                    <span className="rounded-full bg-muted px-3 py-1 font-medium text-foreground">
                      {language === 'ro' ? 'Oaspeți:' : 'Guests:'} {requestedGuests}
                  </span>
                )}
                  {minRating !== "all" && (
                    <span className="rounded-full bg-muted px-3 py-1 font-medium text-foreground">
                      {language === 'ro' ? 'Rating minim:' : 'Minimum rating:'} {minRating}+
                    </span>
                  )}
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              {language === 'ro' 
                ? `${propertiesWithBookingUrl.length} apartamente disponibile`
                : `${propertiesWithBookingUrl.length} apartments available`}
            </p>
            {isCheckingLiveAvailability && (
              <p className="mt-2 text-xs text-muted-foreground">
                {language === 'ro' ? 'Verific disponibilitatea live…' : 'Checking live availability…'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Properties Grid */}
      <section className="py-16 relative overflow-hidden">
        {/* Background decorations - offset to prevent edge overflow */}
        <div className="absolute top-20 -right-36 w-72 h-72 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute bottom-20 -left-36 w-72 h-72 bg-primary/5 rounded-full blur-3xl" />
        
        <div ref={gridRef} className="container mx-auto px-6 relative z-10">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {propertiesWithBookingUrl.map((property, index) => (
              <article 
                key={property.id}
                role="link"
                tabIndex={0}
                aria-label={`${language === 'ro' ? 'Rezervă direct' : 'Book direct'} — ${property.name}`}
                onClick={() => window.open(property.bookingUrl, '_blank', 'noopener,noreferrer')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    window.open(property.bookingUrl, '_blank', 'noopener,noreferrer');
                  }
                }}
                className={`group cursor-pointer bg-card rounded-2xl overflow-hidden border border-border hover:border-primary/30 transition-all duration-500 hover:shadow-elegant hover:-translate-y-2 ${
                  gridVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'
                }`}
                style={{ transitionDelay: gridVisible ? `${index * 100}ms` : '0ms' }}
              >
                {/* Image Carousel */}
                <div className="relative">
                  <PropertyImageCarousel 
                    images={property.images} 
                    propertyName={property.name}
                    property={property}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/60 via-transparent to-transparent pointer-events-none" />
                  
                  {/* Location badge */}
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(property.location)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute top-4 left-4 max-w-[60%] px-3 py-1.5 rounded-full bg-background/90 backdrop-blur-sm border border-border flex items-center gap-1.5 z-20 hover:bg-primary/10 hover:border-primary/40 transition-colors cursor-pointer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <MapPin className="w-3.5 h-3.5 text-primary" />
                    <span className="text-xs font-medium text-foreground truncate">{property.location}</span>
                  </a>

                  {/* Rating badge — hidden until the property has its own reviews */}
                  {property.rating > 0 && property.reviews > 0 && (
                    <div className="absolute top-4 right-14 px-2.5 py-1.5 rounded-lg bg-primary/90 backdrop-blur-sm flex items-center gap-1 z-20">
                      <Star className="w-3.5 h-3.5 fill-primary-foreground text-primary-foreground" />
                      <span className="text-xs font-bold text-primary-foreground">{property.rating}</span>
                    </div>
                  )}

                  {/* Favorite button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFavorite(String(property.id), property.name);
                      }}
                    className={`absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 z-20 ${
                      isFavorite(String(property.id))
                        ? "bg-red-500 text-white"
                        : "bg-background/90 backdrop-blur-sm border border-border text-muted-foreground hover:text-red-500"
                    }`}
                    aria-label={isFavorite(String(property.id)) ? 'Remove from favorites' : 'Add to favorites'}
                  >
                    <Heart className={`w-4 h-4 ${isFavorite(String(property.id)) ? "fill-current" : ""}`} />
                  </button>

                  {/* Price badge */}
                  <div className="absolute bottom-4 left-4 px-3 py-1.5 rounded-lg bg-background/90 backdrop-blur-sm border border-border z-20">
                    {(property as { liveLeiPerNight?: number }).liveLeiPerNight ? (
                      <>
                        <span className="text-lg font-bold text-primary">{(property as { liveLeiPerNight?: number }).liveLeiPerNight} lei</span>
                        <span className="text-xs text-muted-foreground ml-1">/{language === 'ro' ? 'noapte, preț live' : 'night, live price'}</span>
                      </>
                    ) : (
                      <>
                        <span className="text-lg font-bold text-primary">€{property.pricePerNight}</span>
                        <span className="text-xs text-muted-foreground ml-1">/{language === 'ro' ? 'noapte' : 'night'}</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Content */}
                <div className="p-5">
                  <h3 className="text-xl font-serif font-semibold text-foreground mb-2 group-hover:text-primary transition-colors">
                    {property.name}
                  </h3>

                  {/* Description */}
                  <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                    {language === 'en' ? property.descriptionEn : property.description}
                  </p>

                  {/* Features */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs text-muted-foreground">
                      <Users className="w-3.5 h-3.5" />
                      {property.capacity} {language === 'ro' ? 'oaspeți' : 'guests'}
                    </div>
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs text-muted-foreground">
                      <BedDouble className="w-3.5 h-3.5" />
                      {property.bedrooms} {property.bedrooms === 1 ? (language === 'ro' ? 'dormitor' : 'bedroom') : (language === 'ro' ? 'dormitoare' : 'bedrooms')}
                    </div>
                    {property.features.slice(0, 2).map((feature) => (
                      <div key={feature} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted text-xs text-muted-foreground">
                        {getFeatureIcon(feature)}
                        {feature}
                      </div>
                    ))}
                  </div>

                  {/* Reviews */}
                  <p className="text-xs text-muted-foreground mb-4">
                    {property.reviews > 0
                      ? `${property.reviews} ${language === 'ro' ? 'recenzii' : 'reviews'}`
                      : (language === 'ro' ? 'Proprietate nouă' : 'New property')}
                  </p>

                  {/* CTA Buttons */}
                  <div className="flex gap-2">
                    <Button
                      variant="default"
                      size="sm"
                      className="flex-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.open(property.bookingUrl, '_blank', 'noopener,noreferrer');
                      }}
                    >
                      <Calendar className="w-4 h-4 mr-1" />
                      {language === 'ro' ? 'Rezervă Direct' : 'Book Direct'}
                    </Button>
                    <PrefetchLink to={`/proprietate/${property.slug}`} propertyId={String(property.id)} onClick={(e) => e.stopPropagation()}>
                      <Button variant="outline" size="sm">
                        {language === 'ro' ? 'Detalii' : 'Details'}
                      </Button>
                    </PrefetchLink>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {propertiesWithBookingUrl.length === 0 && (
            <div className="text-center py-16">
              <Filter className="w-16 h-16 text-muted-foreground/50 mx-auto mb-4" />
              <h3 className="text-xl font-serif font-semibold text-foreground mb-2">
                {language === 'ro' ? 'Niciun rezultat găsit' : 'No results found'}
              </h3>
              <p className="text-muted-foreground mb-6">
                {language === 'ro' ? 'Încearcă să modifici filtrele' : 'Try adjusting your filters'}
              </p>
              <Button 
                variant="outline" 
                onClick={() => {
                  setSearchQuery("");
                  setSelectedLocation("all");
                  setSelectedCapacity("all");
                }}
              >
                {language === 'ro' ? 'Resetează filtrele' : 'Reset filters'}
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* CTA Section */}
      <section 
        ref={ctaRef}
        className="py-20 bg-gradient-to-r from-primary/10 to-primary/5 relative overflow-hidden"
      >
        {/* Animated background */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,hsl(var(--primary)/0.15),transparent_70%)]" />
        <div className="absolute top-10 left-1/4 w-40 h-40 bg-primary/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute bottom-10 right-1/4 w-32 h-32 bg-primary/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
        
        <div 
          className={`container mx-auto px-6 text-center relative z-10 transition-all duration-1000 ${
            ctaVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-12'
          }`}
        >
          <h2 
            className={`text-3xl md:text-4xl font-serif font-bold text-foreground mb-4 transition-all duration-700 ${
              ctaVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
            }`}
            style={{ transitionDelay: '150ms' }}
          >
            {language === 'ro' ? 'Ai nevoie de ajutor?' : 'Need help?'}
          </h2>
          <p 
            className={`text-muted-foreground mb-8 max-w-xl mx-auto transition-all duration-700 ${
              ctaVisible ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ transitionDelay: '300ms' }}
          >
            {language === 'ro' 
              ? 'Contactează-ne pentru recomandări personalizate sau întrebări despre disponibilitate.'
              : 'Contact us for personalized recommendations or availability questions.'}
          </p>
          <a 
            href={`https://wa.me/40799069256?text=${encodeURIComponent(language === 'ro' ? 'Bună ziua! Sunt interesat de serviciile RealTrust & ApArt Hotel.' : 'Hello! I\'m interested in RealTrust & ApArt Hotel services.')}`}
            target="_blank" 
            rel="noopener noreferrer"
            className={`inline-block transition-all duration-700 ${
              ctaVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
            }`}
            style={{ transitionDelay: '450ms' }}
          >
            <Button variant="hero" size="lg" className="group/cta hover:shadow-glow transition-shadow duration-300">
              {language === 'ro' ? 'Contactează-ne pe WhatsApp' : 'Contact us on WhatsApp'}
              <ArrowRight className="w-5 h-5 ml-2 group-hover/cta:translate-x-1 transition-transform" />
            </Button>
          </a>
        </div>
      </section>

      <Suspense fallback={null}><PageSeoGuide path="/oaspeti" /></Suspense>
      <Footer />
      <GlobalConversionWidgets />
      <BackToTop />
    </div>
  );
};

export default Guests;