# Diagnoză pâlnie „Proprietari Timișoara” (6–13 decembrie 2026) și plan de măsurare

Nu am modificat nimic: campania, bugetul, textele, pagina și baza de date sunt neatinse. Tot ce urmează sub „Plan” se execută doar după aprobare și nu include publicarea site-ului.

## Constatări

### 1. Cererea din 6 decembrie fără corespondent salvat

- Meta a atribuit cererea reclamei „Feed – Randament”, în ziua de 6 decembrie.
- În jurnalul nostru există un singur eveniment „Lead” în acea seară: 6 decembrie, 23:33:02 (ora României), trimis de pe pagina `/calculator-randament` (nu de pe `/proprietari-timisoara`), cu identificator de clic Facebook în adresă.
- În tabelul de cereri nu există niciun rând creat între 5 și 7 decembrie, din nicio sursă.
- Pe `/calculator-randament` evenimentul „Lead” se emite numai după ce serverul confirmă salvarea și întoarce identificatorul cererii. Deci, cel mai probabil, cererea a fost salvată și ulterior ștearsă.
- Indicii în acest sens: două confirmări WhatsApp „citit” la 23:33:30 (28 de secunde după eveniment) și un e-mail de resetare a parolei către un cont de administrator la 23:35. Tiparul seamănă cu un test făcut de cineva din echipă, urmat de intrarea în Admin.
- Ce nu pot confirma: ștergerea propriu-zisă. Panoul Admin permite ștergerea unei cereri, dar ștergerile de cereri nu lasă urmă în jurnalul de audit. Jurnalele serverului pentru acea oră nu mai returnează nimic.
- Cererile Meta din 8 și 10 decembrie corespund exact celor două cereri salvate (17:58 și 16:36, ora României).

### 2. Unde se declanșează conversia către Meta

- Pe `/proprietari-timisoara`, „Lead” se emite o singură dată, după răspunsul reușit al serverului cu identificatorul cererii; nu la clic și nu la apăsarea butonului. La fel în calculatorul unificat.
- Clicul pe WhatsApp trimite „Contact”, nu „Lead”. Selectarea zonei și deschiderea formularului trimit evenimente personalizate, care nu sunt numărate drept cereri.
- Excepții în alte pagini (nu în cele ale reclamei): descărcarea raportului de randament și exportul ghidului fiscal trimit „Lead” la descărcarea fișierului, fără cerere salvată. Un vizitator venit din reclamă care ajunge acolo ar fi numărat drept cerere.
- Trimiterea din server către Meta nu funcționează: toate cele 43 de evenimente din 6–13 decembrie sunt marcate „neconfigurat” (lipsește cheia de acces Meta pentru server). Meta primește doar semnalul din browser, care pleacă numai dacă vizitatorul a acceptat toate cookie-urile. Cererile vizitatorilor care refuză cookie-urile nu ajung la Meta.
- Cele două cereri salvate nu au reținută sursa campaniei, deși vizitele au venit cu identificator de clic Facebook. Cauza nu este verificată.

### 3. Eroarea „Java object is gone”

- 18 apariții în 18 vizite (17 la momentul raportului anterior), câte una pe vizită, toate cu același text: „Error invoking postMessage: Java object is gone”.
- Toate vin din Facebook pe telefon (trimitere `m.facebook.com` sau `l.facebook.com`), 15 din România și 2 din Germania. Browserul este înregistrat doar generic, „Chrome/mobile”; versiunea exactă și modelul telefonului nu sunt păstrate. Textul erorii este specific browserului intern al aplicației Facebook pe Android.
- Moment: 8 din 17 apar la 31–36 de secunde după deschiderea paginii; restul între 2 secunde și 18 minute. În 11 din 17 vizite timpul activ pe pagină a fost sub 5 secunde, deci eroarea apare de regulă după ce vizitatorul a plecat sau a trecut aplicația în fundal.
- Doar 4 din cele 17 vizite au avut clicuri; niciuna nu a apăsat butonul de trimitere.
- Codul paginii nu apelează nicio interfață a telefonului: singurele apeluri `postMessage` din proiect sunt pentru sincronizarea autentificării în editor și pentru actualizarea aplicației instalate. Eroarea este neprinsă la nivel global și pornește din afara codului nostru (scriptul injectat de aplicația Facebook).
- Concluzie: nu există dovezi că eroarea blochează formularul. Este zgomot al browserului intern Facebook, nu cauza numărului mic de cereri.

## Plan (după aprobare, fără publicare)

1. Măsurarea pașilor pe `/proprietari-timisoara`, în funcțiile care există deja, fără nicio schimbare vizibilă sau de comportament:
   - formular deschis;
   - validare eșuată, cu numele câmpului (nume, telefon, acord, verificare de securitate, suprafață), fără valoarea introdusă;
   - trimitere pornită;
   - cerere salvată (confirmată de server);
   - salvare eșuată, cu motivul generic (conexiune, neconfirmat, verificare de securitate).
2. Starea verificării de securitate (încărcată, eșuată, expirată), ca să vedem dacă blochează trimiterea în browserul Facebook.
3. Aceleași evenimente „cerere salvată” și „salvare eșuată” în calculatorul unificat, ca cele două pagini de destinație să fie comparabile.
4. Test automat care verifică faptul că nicio proprietate a evenimentelor nu conține nume, telefon sau text liber.
5. Raport de verificare după 7 zile de trafic: câte vizite ajung la fiecare pas.

Evenimentele respectă alegerea de cookie-uri existentă (se trimit doar cu acord pentru statistici) și nu ating evenimentele Meta sau GA4 actuale. Măsurarea începe să strângă date abia după ce publici site-ul.

## Decizii pentru proprietar (nu fac parte din pașii de mai sus)

- Cheia de acces Meta pentru trimiterea din server: fără ea, o parte din cereri nu ajung la Meta. O adaugi tu în setările proiectului; codul există deja.
- Descărcările de PDF care se raportează drept „Lead”: le pot schimba într-un eveniment separat, ca „Lead” să însemne doar cerere salvată.
- Jurnal pentru ștergerea cererilor din Admin, ca un caz precum cel din 6 decembrie să poată fi dovedit.
- Ascunderea erorii „Java object is gone” din rapoartele de erori, fiind zgomot extern.
- Verificarea motivului pentru care sursa campaniei nu se salvează pe cerere.

## Detalii tehnice

- Evenimente `project.owner_ads_form_opened`, `project.owner_ads_validation_failed {field}`, `project.owner_ads_submit_started`, `project.owner_ads_lead_saved`, `project.owner_ads_save_failed {reason}`, `project.owner_ads_security_state {state}`, emise cu `window.__lovableEvents?.track?.(...)` direct în `openContact`, `submit` și `OwnerAdsSecurity`, condiționate de `hasAnalyticsConsent()`.
- Înregistrare în `.lovable/events.json` cu `additionalProperties: false`, `contains_pii: false`, valori enumerate.
- Fișiere atinse: `src/pages/ProprietariTimisoara.tsx`, `src/components/OwnerAdsSecurity.tsx`, `src/components/UnifiedCalculator.tsx`, `.lovable/events.json`, un test nou în `src/test`.
- Fără migrări, fără modificări de funcții server, fără apeluri către contul Meta.
- Dovezi folosite: `capi_delivery_log` (43 rânduri, toate `skipped_not_configured`), `leads`, `calculator_wa_receipts`, `email_send_log`, `admin_audit_log`, datele de vizită (`runtime_errors`, `page_views`, `element_clicks`, `page_engagement`) și citiri din contul Meta (seturi, reclame, rezultate zilnice).
