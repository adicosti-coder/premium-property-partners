-- Articol blog: sancțiuni și fiscalitate ANAF în regim hotelier (persoane fizice, 2026), idempotent pe slug.
-- Surse text: Codul fiscal modificat prin Legea nr. 239/2025, materiale ANAF, HG nr. 1.267/2010, Codul de procedură fiscală.
INSERT INTO public.blog_articles (slug, title, excerpt, content, category, tags, author_name, meta_title, meta_description, is_published, is_premium, published_at)
VALUES (
'sanctiuni-fiscalitate-anaf-regim-hotelier',
'Sancțiuni și fiscalitate ANAF în regim hotelier: ce plătește proprietarul persoană fizică în 2026',
'Impozit 10% pe venitul net, cotă forfetară 30%, CASS pe plafoane, TVA pe comisionul platformelor și amendă de 40.000–50.000 lei fără clasificare. Ghid 2026 pentru proprietarii din Timișoara.',
$md$Dacă închiriați un apartament în regim hotelier ca persoană fizică, obligațiile nu se opresc la certificatul de clasificare despre care am scris în [articolul despre Ordinul 948/2026](https://realtrust.ro/blog/ordinul-948-2026-apartamente-regim-hotelier). Din veniturile anului 2026, fiscalitatea s-a schimbat prin Legea nr. 239/2025: norma de venit a dispărut pentru închirierea pe termen scurt, plafonul a urcat de la 5 la 7 camere, iar impozitul se calculează din încasările reale, cu o cotă forfetară de cheltuieli de 30%.

Pe scurt, pentru 1–7 camere în locuințe proprietate personală: impozit de 10% pe venitul net, adică aproximativ 7% din sumele încasate după comisionul platformei, plus CASS dacă venitul net cumulat atinge 24.300 lei. Separat, funcționarea fără certificat de clasificare sau fără autorizație provizorie se sancționează cu amendă de la 40.000 la 50.000 lei.

## 1. Regula fiscală din 2026: 1–7 camere, cotă forfetară 30%, impozit 10%

Codul fiscal numește activitatea „închiriere pe termen scurt”: închirierea neîntreruptă a unei camere aceleiași persoane pentru perioade de maximum 30 de zile într-un an calendaristic, o fracțiune de zi contând ca zi întreagă (art. 83 alin. (3)).

Pentru veniturile realizate începând cu anul 2026, tratamentul este următorul, potrivit art. 83 și 85 din Codul fiscal, modificate prin Legea nr. 239/2025, și materialelor ANAF de aplicare:

- **1–7 camere inclusiv**, situate în locuințe proprietate personală, indiferent de numărul de locuințe: venitul este din **cedarea folosinței bunurilor**, ca o chirie obișnuită, nu venit din activități independente. Nu aveți nevoie de PFA doar pentru această încadrare.
- **Venitul brut** este totalitatea sumelor încasate în cursul anului. **Comisionul reținut de platforma** care facilitează închirierea — Booking.com, Airbnb sau alt intermediar electronic — **nu se cuprinde în venitul brut**.
- **Venitul net** se determină prin deducerea unei **cote forfetare de cheltuieli de 30%** din venitul brut. Nu trebuie să justificați cheltuielile reale cu facturi pentru această deducere.
- **Impozitul este 10% din venitul net** și este final. Practic: 10% × 70% = **7% din sumele încasate după comisionul platformei**.
- Contractele de închiriere pe termen scurt **nu se înregistrează la ANAF** ca locațiunile obișnuite; obligația de înregistrare a contractelor de locațiune exclude expres acest venit.

### Exemplu simplu

Un apartament încasează în 2026, după comisionul platformelor, 60.000 lei:

| Element | Sumă |
| --- | ---: |
| Încasări după comisionul platformei | 60.000 lei |
| Cotă forfetară de cheltuieli 30% | −18.000 lei |
| Venit net | 42.000 lei |
| Impozit 10% | **4.200 lei** |

Exemplul nu include CASS, TVA-ul pe comisionul platformei și taxa de ședere (taxa de promovare turistică), tratate separat mai jos.

### Ce se întâmplă peste 7 camere

Începând cu anul fiscal în care numărul camerelor închiriate pe termen scurt depășește 7, veniturile devin **venituri din activități independente** și se impozitează potrivit art. 68^3 din Codul fiscal: tot cotă forfetară de 30% și impozit de 10% pe venitul net. Diferența importantă nu este cota de impozit, ci regimul contribuțiilor sociale și încadrarea activității. Aceeași încadrare la activități independente se aplică veniturilor din prestarea de servicii de cazare de către operatorii economici definiți de legislația turismului.

Atenție la numărătoare: legea numără **camere**, nu apartamente, cumulat pe persoană, indiferent de numărul de locuințe. Plafonul fiscal de 7 camere se întâlnește cu plafonul de clasificare pentru persoane fizice din Ordinul 948/2026 — maximum 7 camere și 14 locuri. Dacă sunteți aproape de prag sau locuința are coproprietari, cereți o confirmare scrisă de la ANAF sau de la contabil înainte să adăugați o unitate, nu după.

### Veniturile din 2025 rămân pe regula veche

Schimbarea se aplică veniturilor din 2026. Pentru veniturile din 2025, închirierea în scop turistic a 1–5 camere s-a impozitat pe baza normei anuale de venit pe cameră. Nu amestecați anii: declarația depusă în 2026 pentru veniturile din 2025 urmează regulile vechi, iar cea pentru veniturile din 2026, cu termen 25 mai 2027, urmează regulile noi.

## 2. CASS: se plătește pe plafoane, nu pe venitul real

Pentru veniturile din cedarea folosinței bunurilor nu se datorează contribuția la pensie (CAS). Se poate datora însă **CASS** — contribuția de asigurări sociale de sănătate — dacă venitul net cumulat cu celelalte venituri prevăzute de art. 155 alin. (1) lit. c)–h) din Codul fiscal (de exemplu dividende, dobânzi, venituri din investiții sau din alte surse) atinge cel puțin **6 salarii minime brute**.

Pentru veniturile din 2026, salariul minim de referință este cel în vigoare la 1 ianuarie 2026, adică **4.050 lei**. Plafoanele sunt:

| Venit net anual cumulat | Baza de calcul CASS | CASS datorată (10%) |
| --- | ---: | ---: |
| Sub 24.300 lei (6 salarii) | — | 0 lei |
| 24.300 – sub 48.600 lei | 24.300 lei | **2.430 lei** |
| 48.600 – sub 97.200 lei | 48.600 lei | **4.860 lei** |
| 97.200 lei sau mai mult | 97.200 lei | **9.720 lei** |

În exemplul de mai sus, venitul net de 42.000 lei intră în prima treaptă: CASS de 2.430 lei, dacă nu aveți alte venituri care se cumulează și vă mută în treapta următoare. Faptul că sunteți salariat nu elimină CASS pe aceste venituri: contribuția din salariu acoperă venitul salarial, iar CASS pe veniturile extrasalariale se stabilește separat, prin Declarația unică.

## 3. Declarația unică, registrul de evidență fiscală și fișa de ocupare

Impozitul și, după caz, CASS pentru veniturile din 2026 se declară și se plătesc prin **Declarația unică (formularul 212)**, până la **25 mai 2027** inclusiv, potrivit art. 122 alin. (3) din Codul fiscal.

Pe lângă declarația anuală, aveți două obligații de evidență pe tot parcursul anului:

- **Registrul de evidență fiscală**, completat în partea referitoare la venituri.
- **Fișa de ocupare a capacității de cazare**, din care să rezulte perioada de ocupare a fiecărei camere și datele de identificare ale persoanelor cazate. Modelul formularului a fost aprobat prin Ordinul ANAF nr. 381/2026 și se utilizează începând cu anul 2026, atât pentru închirierea pe termen scurt a 1–7 camere, cât și pentru serviciile de cazare și pentru peste 7 camere.

Păstrați și rapoartele de plată ale platformelor, din care rezultă încasările și comisioanele reținute, plus extrasele bancare. Comisionul platformei nu intră în venitul brut, dar trebuie să puteți dovedi suma reținută.

## 4. TVA pe comisionul Booking.com și Airbnb: obligația uitată cel mai des

Impozitul pe venit nu este singura obligație fiscală. Comisionul facturat de o platformă din alt stat membru UE — Booking.com din Olanda, Airbnb din Irlanda — este o achiziție intracomunitară de servicii, pentru care TVA-ul se datorează în România de către beneficiar, chiar dacă sunteți persoană fizică neînregistrată ca plătitor de TVA în regim normal și sub plafonul general de înregistrare.

Mecanismul, potrivit Codului fiscal și materialelor ANAF:

1. **Înregistrare specială în scopuri de TVA**, potrivit art. 317 alin. (1) lit. c), înainte de primirea serviciului. Codul special obținut se comunică platformei, care facturează comisionul fără TVA.
2. **Decontul special de TVA (formularul 301)**: se depune și TVA-ul se plătește până la data de 25 a lunii următoare celei în care TVA devine exigibilă, doar pentru lunile în care ați primit facturi de comision.
3. **Declarația recapitulativă (formularul 390 VIES)**: se depune până la același termen, pentru serviciile primite de la platforma din UE.
4. Cota aplicabilă este cota standard de TVA din România, **21%** din valoarea comisionului.

Codul special de TVA nu vă transformă în plătitor de TVA în regim normal și nu adăugați TVA la prețul cazării. Este un cod folosit exclusiv pentru aceste operațiuni intracomunitare. Dacă apartamentul este administrat de o firmă care contractează ea platforma, obligațiile se așază în funcție de contract; verificați cine primește factura de comision, pentru că acolo se naște obligația.

## 5. Taxa de ședere (taxa de promovare turistică) în Timișoara

În Timișoara, taxa specială pentru promovarea turistică este de **2% din tariful de cazare fără TVA, pentru fiecare zi de sejur**, datorată de persoana cazată și reținută, încasată și virată la bugetul local de unitatea de cazare, cu declarație-decont, potrivit regulamentului aprobat prin Hotărârea Consiliului Local nr. 719/2025 pentru anul 2026.

Două precizări practice:

- Taxa nu este impozitul dumneavoastră pe venit și nu se declară în Declarația unică. Este o sumă colectată pentru bugetul local, cu propriul decont și propriul termen.
- Dacă lucrați cu un administrator, contractul trebuie să spună clar cine colectează taxa de la oaspete, cine depune decontul și cine o virează. În modelul RealTrust, taxa de ședere (taxa de promovare turistică) rămâne exclusiv în sarcina proprietarului; tocmai de aceea fluxul ei trebuie scris în contract, nu presupus.

## 6. Sancțiunile pentru lipsa clasificării

Partea cea mai scumpă nu este fiscală, ci administrativă. Hotărârea Guvernului nr. 1.267/2010 interzice funcționarea structurilor de primire turistice fără autorizație provizorie de funcționare, fără certificat de clasificare, cu certificat expirat sau cu altă structură a spațiilor decât cea din anexa certificatului (art. 7). Contravențiile și amenzile sunt la art. 15 și 16:

| Fapta | Amendă |
| --- | ---: |
| Desfășurarea activității în structură neclasificată sau neautorizată provizoriu | **40.000 – 50.000 lei** |
| Activitate cu certificat expirat sau cu altă structură a spațiilor decât cea din certificat | 20.000 – 40.000 lei |
| Continuarea activității după retragerea certificatului sau după încetarea autorizației provizorii; încasarea de venituri după retragere/expirare | 30.000 – 50.000 lei |
| Informații nereale în materiale de promovare, oferte sau pe pagina proprie despre denumire, tip, categorie sau servicii | 8.000 – 12.000 lei |
| Neafișarea certificatului în copie și a numărului de telefon de control, sau nepăstrarea originalului în structură | 1.000 – 5.000 lei |

Contravenientul poate achita jumătate din minimul amenzii în cel mult 48 de ore de la încheierea sau comunicarea procesului-verbal (art. 16 alin. (2)). Constatarea și sancționarea se fac de personalul cu atribuții de control din instituția responsabilă în domeniul turismului.

Cu alte cuvinte: plata corectă a impozitului nu legalizează o cazare neclasificată, iar certificatul de clasificare nu vă scutește de impozit. Sunt două obligații separate, verificate de două instituții diferite.

## 7. Sancțiunile fiscale: declarație întârziată, plată întârziată, venit nedeclarat

Pentru partea fiscală, Codul de procedură fiscală (Legea nr. 207/2015) prevede:

- **Nedepunerea la termen a Declarației unice** de către o persoană fizică este contravenție și se sancționează cu amendă de la **50 la 500 lei** (art. 336 alin. (3)).
- **Plata întârziată** a impozitului sau a CASS atrage, pentru fiecare zi de întârziere, **dobândă de 0,02%** (art. 174) și **penalitate de întârziere de 0,01%** (art. 176), calculate de la scadență până la plată.
- Dacă ANAF stabilește sumele prin decizie pentru că nu ați declarat, se aplică **penalitatea de nedeclarare de 0,08% pe zi** (art. 181), în locul penalității de întârziere.
- ANAF poate stabili obligațiile din oficiu dacă, după notificare, declarația tot nu este depusă (art. 107).

Și un fapt practic: platformele digitale raportează anual către ANAF activitatea economică relevantă a gazdelor, prin mecanismul european DAC7, transpus în Codul de procedură fiscală prin OG nr. 16/2023. Veniturile din Booking.com și Airbnb nu sunt invizibile pentru fisc; diferența dintre ce raportează platforma și ce declarați dumneavoastră este exact ce caută un control.

## Checklist pentru proprietarul din Timișoara

1. **Numărați camerele, cumulat.** Până la 7 camere și 14 locuri puteți rămâne persoană fizică și la clasificare, și fiscal. Peste 7 camere, regimul fiscal trece la activități independente.
2. **Clasificați înainte să cazați.** Fără certificat sau autorizație provizorie, amenda este de 40.000–50.000 lei.
3. **Țineți evidența din prima zi.** Registru de evidență fiscală, fișă de ocupare a capacității de cazare, rapoarte de plată ale platformelor, extrase bancare.
4. **Rezolvați TVA-ul pe comision.** Cod special de TVA, apoi D301 și D390 până pe 25 ale lunii următoare facturii de comision, cu 21% din comision.
5. **Colectați și virați taxa de ședere.** În Timișoara, 2% din tariful de cazare fără TVA, cu declarație-decont la bugetul local.
6. **Declarați și plătiți până la 25 mai 2027.** Impozit 10% pe venitul net după cota forfetară de 30%, plus CASS dacă venitul net cumulat atinge 24.300 lei.

Administrarea profesională ordonează partea operațională — evidența ocupării, rapoartele de încasări, paginile web ale unităților, răspunsul rapid la oaspeți — dar obligațiile fiscale ale proprietarului rămân ale proprietarului. La RealTrust & ApArt Hotel administrăm 17 cazări active în Timișoara, cu nota 9,7/10 din 587 de recenzii pe Booking.com, și lucrăm cu proprietari care vor cifrele clare de la început, inclusiv cele fiscale.

Dacă vreți să estimați venitul net al apartamentului dumneavoastră, puteți folosi [calculatorul de randament RealTrust](https://realtrust.ro/calculator-randament). Iar dacă vreți să discutăm administrarea în regim hotelier, porniți de la pagina pentru [proprietari din Timișoara](https://realtrust.ro/proprietari-timisoara).

## Întrebări frecvente

### Cât este impozitul pentru un apartament în regim hotelier în 2026?

Pentru 1–7 camere în locuințe proprietate personală, impozitul este 10% din venitul net, venitul net fiind încasările după comisionul platformei minus cota forfetară de cheltuieli de 30%. Practic, aproximativ 7% din sumele încasate după comision.

### Mai există norma de venit pentru închirierea în scop turistic?

Nu pentru veniturile din 2026. Norma anuală de venit pe cameră s-a aplicat veniturilor până în 2025 inclusiv, pentru 1–5 camere. Din 2026 se aplică cota forfetară de 30%, iar plafonul este de 7 camere.

### Plătesc CASS dacă sunt salariat?

Da, dacă venitul net cumulat din categoriile prevăzute de lege atinge 24.300 lei pentru veniturile din 2026. CASS se datorează pe plafoane fixe — 2.430, 4.860 sau 9.720 lei — și se declară prin Declarația unică, separat de contribuția din salariu.

### Ce amendă risc dacă închiriez fără certificat de clasificare?

Desfășurarea activității într-o structură neclasificată sau neautorizată provizoriu se sancționează cu amendă de la 40.000 la 50.000 lei, potrivit art. 15 lit. a) și art. 16 alin. (1) lit. a) din HG nr. 1.267/2010.

### Trebuie să plătesc TVA pe comisionul Booking.com sau Airbnb ca persoană fizică?

Da. Comisionul facturat de platforma din alt stat membru UE este o achiziție intracomunitară de servicii: vă înregistrați special în scopuri de TVA potrivit art. 317 din Codul fiscal, depuneți D301 și D390 până pe 25 ale lunii următoare și plătiți TVA de 21% din comision în România.

### Până când depun Declarația unică pentru veniturile din 2026?

Până la 25 mai 2027 inclusiv. Tot până atunci se plătesc impozitul și, după caz, CASS.

---

*Articol informativ, actualizat la 26 decembrie 2026. Nu înlocuiește textele oficiale și nici consultanța fiscală sau juridică pentru situația dumneavoastră concretă; încadrarea poate diferi dacă activitatea este prestare de servicii de cazare ca operator economic, dacă depășiți 7 camere sau dacă platforma este contractată de un administrator. Surse: Codul fiscal (Legea nr. 227/2015), art. 68^3, 83, 85, 122, 155, 170, 278, 291, 307, 317, 324, 325, modificat prin Legea nr. 239/2025 (Monitorul Oficial nr. 1.160 din 15 decembrie 2025); material ANAF DGRFP Ploiești privind modificările aplicabile veniturilor din 2026 (https://static.anaf.ro/static/3/Ploiesti/20260126082726_comunicat%20ajfp%20arges%20-%20impozit%20venit%20si%20contrib.%20sociale%20site.pdf); material ANAF Timișoara privind impozitarea veniturilor din cedarea folosinței bunurilor (https://static.anaf.ro/static/10/Timisoara/Timis/Material%20chirii%202026%20aprilie.pdf); Ordinul ANAF nr. 381/2026 privind fișa de ocupare a capacității de cazare (https://static.anaf.ro/static/10/Anaf/legislatie/OPANAF_381_2026.pdf); HG nr. 1.267/2010, art. 7, 15–17 (https://legislatie.just.ro/Public/DetaliiDocument/146584); Codul de procedură fiscală (Legea nr. 207/2015), art. 107, 174, 176, 181, 336, și raportarea DAC7 introdusă prin OG nr. 16/2023 (https://static.anaf.ro/static/3/Anaf/20240920102814_854comghiddac7.pdf); HCL Timișoara nr. 719/2025 privind impozitele și taxele locale pentru 2026 (https://www.primariatm.ro/hcl/2025/719).*
$md$,
'Taxe & Legislație',
ARRAY['sanctiuni','fiscalitate-anaf','regim-hotelier','declaratia-unica','cass','tva-comision','proprietari','timisoara'],
'Adrian Costi',
'Sancțiuni și fiscalitate ANAF în regim hotelier: ce plătește proprietarul persoană fizică în 2026',
'Impozit 10% pe venitul net, cotă forfetară 30%, CASS pe plafoane, TVA pe comisionul platformelor și amendă de 40.000–50.000 lei fără clasificare. Ghid 2026 pentru proprietarii din Timișoara.',
true, false, now()
)
ON CONFLICT (slug) DO UPDATE SET
 title=EXCLUDED.title, excerpt=EXCLUDED.excerpt, content=EXCLUDED.content, category=EXCLUDED.category,
 tags=EXCLUDED.tags, author_name=EXCLUDED.author_name, meta_title=EXCLUDED.meta_title,
 meta_description=EXCLUDED.meta_description, is_published=true, is_premium=false,
 published_at=COALESCE(public.blog_articles.published_at, EXCLUDED.published_at), updated_at=now();
