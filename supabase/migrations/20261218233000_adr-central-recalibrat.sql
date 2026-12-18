-- ADR central recalibrat (decizia lui Adrian, 18 decembrie 2026): 79 -> 69 EUR/noapte,
-- nivelul Fructus Plaza / City of Mara. Sursa: portofoliul RealTrust (19 cazari active,
-- mediana tarifului de baza cerut 80 EUR/noapte, preponderent premium) si indicele
-- central VDI.ro oct. 2026 (Cetatii + Iosefin: vanzare 1.807 EUR/mp, chirie 430 EUR).
-- Netul hotelier: definitia unica a lui net (impozit ilustrativ 7%), ca in seed.
-- Reversibil: valorile vechi din seed sunt 79 / 888 / 1021.
update public.timisoara_market_indices
set nightly_rate_eur = 69,
    hotel_net_min_eur_month = 763,
    hotel_net_max_eur_month = 879,
    hotel_source = 'Grila calculatorului RealTrust · 2 camere, 55 mp, finisaj standard, ocupare implicită, comision 15–25% + TVA din încasările nete (ce virează efectiv Booking/Airbnb); utilități la proprietar; cifre înainte de TVA · ADR central recalibrat 18 dec. 2026 (79 → 69 €/noapte, nivelul Fructus/City of Mara; sursa: portofoliul RealTrust, 19 cazări active, mediana tarifului de bază cerut 80 €/noapte, și indicele central VDI.ro oct. 2026)',
    updated_at = now()
where zone_key = 'central' and rooms = 0;
