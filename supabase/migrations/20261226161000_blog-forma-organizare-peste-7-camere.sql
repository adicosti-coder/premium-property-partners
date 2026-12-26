-- Articol blog: forma de organizare peste 7 camere în regim hotelier (PFA / întreprindere individuală / SRL, 2026), idempotent pe slug.
-- Surse text: Codul fiscal modificat prin Legea nr. 141/2025 și Legea nr. 239/2025, materiale ANAF, Ordinul MEDAT nr. 948/2026, OUG nr. 44/2008, Legea nr. 31/1990, OUG nr. 120/2021.
INSERT INTO public.blog_articles (slug, title, excerpt, content, category, tags, author_name, meta_title, meta_description, is_published, is_premium, published_at)
VALUES (
'forma-organizare-peste-7-camere-regim-hotelier',
'Peste 7 camere în regim hotelier: PFA, întreprindere individuală sau SRL?',
'A opta cameră schimbă forma de organizare: comparație 2026 între PFA, întreprindere individuală și SRL — impozit, CAS, CASS, TVA, e-Factura și răspundere.',
$md$Până la 7 camere, lucrurile sunt relativ simple: clasificați ca persoană fizică și plătiți impozitul despre care am scris în [articolul despre sancțiuni și fiscalitate ANAF](https://realtrust.ro/blog/sanctiuni-fiscalitate-anaf-regim-hotelier). A opta cameră schimbă însă forma de organizare, nu doar calculul taxelor.

Două praguri se întâlnesc în același punct:

- **Clasificare:** potrivit Normelor aprobate prin Ordinul ANT nr. 65/2013, modificate prin Ordinul MEDAT nr. 948/2026, operatorii economici persoane fizice pot solicita clasificarea doar pentru maximum **7 camere / 14 locuri**, în apartamente și/sau camere de închiriat în locuințe familiale proprietate personală, indiferent de numărul de locuințe. Peste acest plafon aveți nevoie de o formă de operator economic: PFA, întreprindere individuală sau familială ori societate (SRL). Detalii în [articolul despre Ordinul 948/2026](https://realtrust.ro/blog/ordinul-948-2026-apartamente-regim-hotelier).
- **Fiscalitate:** din veniturile anului 2026, începând cu anul fiscal în care numărul camerelor închiriate pe termen scurt depășește 7, veniturile devin **venituri din activități independente** și se impozitează potrivit art. 68^3 din Codul fiscal (Legea nr. 239/2025).

Atenție: plafonul numără **camere și locuri, cumulat pe persoană**, nu apartamente. Patru apartamente cu câte două camere înseamnă 8 camere, deci peste plafon, chiar dacă sunt doar patru unități.

## 1. Varianta PFA / întreprindere individuală: același impozit, contribuții mai mari

La PFA și la întreprinderea individuală (II), impozitul pe venit din cazare rămâne cel din art. 68^3:

- venitul brut = sumele încasate, **fără comisionul reținut de platforma** care facilitează închirierea (Booking.com, Airbnb etc.);
- venitul net = venitul brut minus o **cotă forfetară de cheltuieli de 30%**, indiferent de cheltuielile reale;
- impozitul = **10% din venitul net**, final, adică aproximativ 7% din încasările după comision.

Diferența față de regimul de până la 7 camere apare la contribuțiile sociale, pentru că venitul este acum din activități independente:

- **CASS 10%** se calculează pe venitul net real, cu baza între **6 și 72 de salarii minime brute**. Pentru veniturile din 2026, salariul minim de referință este cel de la 1 ianuarie 2026, **4.050 lei**: baza minimă 24.300 lei (CASS 2.430 lei), baza maximă 291.600 lei (CASS cel mult 29.160 lei). Plafonul maxim a crescut de la 60 la 72 de salarii minime din 2026. Diferența până la baza minimă nu se datorează în anumite situații, de exemplu dacă aveți salarii de cel puțin 6 salarii minime în an sau venituri din pensie — dar CASS pe venitul net real rămâne datorată.
- **CAS 25%** (pensie) se datorează dacă venitul net anual din activități independente atinge cel puțin **12 salarii minime** (48.600 lei în 2026). Baza este un venit ales, cel puțin 12 salarii minime, respectiv cel puțin 24 de salarii minime (97.200 lei) dacă venitul net atinge acest nivel. CAS minimă este deci 12.150 lei, respectiv 24.300 lei. Faptul că sunteți și salariat nu vă scutește de CAS pe venitul din activitatea independentă; pensionarii sunt exceptați.

### Exemplu orientativ

Încasări după comisionul platformelor: 300.000 lei într-un an.

| Element | Sumă |
| --- | ---: |
| Venit brut | 300.000 lei |
| Cotă forfetară 30% | −90.000 lei |
| Venit net | 210.000 lei |
| Impozit 10% | 21.000 lei |
| CASS 10% din venitul net | 21.000 lei |
| CAS 25% la baza de 24 de salarii minime | 24.300 lei |
| **Total impozit + contribuții** | **66.300 lei** |

Adică aproximativ 22,1% din încasări, înainte de cheltuielile reale de operare. Comparați cu regimul de până la 7 camere, unde nu se datorează CAS, iar CASS se plătește pe plafoane, cel mult 9.720 lei pentru veniturile din 2026. Acesta este, de regulă, costul real al depășirii plafonului pe PFA.

Rețineți și că la cota forfetară de 30% cheltuielile reale — curățenie, utilități, comisioane de administrare, reparații — nu se deduc separat. Dacă ele depășesc constant 30% din încasări, regimul forfetar vă dezavantajează față de o formă în care cheltuielile reale sunt deductibile.

### Răspundere și limite la PFA / II

PFA-ul și întreprinderea individuală, reglementate de OUG nr. 44/2008, nu au personalitate juridică separată. Titularul răspunde pentru obligațiile activității cu patrimoniul de afectațiune, dacă a fost constituit, și, în completare, cu **întreg patrimoniul personal**. Nu există ecranul de protecție al unui SRL.

Limite de funcționare: PFA — cel mult **3 angajați** și 5 clase de activități CAEN; întreprindere individuală — cel mult **8 angajați** și 10 clase CAEN. Pentru cazare se folosește uzual codul CAEN 5520 (facilități de cazare pentru vacanțe și perioade de scurtă durată).

Avantajul PFA/II este simplitatea: banii încasați sunt ai titularului, fără dividende, fără contabilitate în partidă dublă și fără bilanț. Declarația rămâne Declarația unică (212), cu termen 25 mai 2027 pentru veniturile din 2026, plus registrul de evidență fiscală și fișa de ocupare a capacității de cazare (Ordinul ANAF nr. 381/2026).

## 2. Varianta SRL: răspundere limitată, dar alt regim de impozitare

SRL-ul este persoană juridică distinctă: asociații răspund, ca regulă, numai până la capitalul social subscris. Din 18 decembrie 2025, capitalul social minim pentru un SRL nou-înființat este **500 lei**, iar pentru societățile cu cifră de afaceri netă peste 400.000 lei în exercițiul precedent, minimum **5.000 lei** (Legea nr. 239/2025). Nu există plafon legal de angajați sau de coduri CAEN, iar SRL-ul poate avea asociați — relevant dacă portofoliul este deținut în familie sau cu un partener.

În schimb, SRL-ul ține contabilitate în partidă dublă, depune situații financiare anuale și banii firmei nu sunt banii asociaților: îi scoateți ca salariu, ca dividende sau prin alte forme prevăzute de lege, fiecare cu taxele ei.

### SRL microîntreprindere: 1% din venituri, cu condiții

În 2026, regimul microîntreprinderii înseamnă **1% din venituri** (art. 51 alin. (1) din Codul fiscal; cota de 3% a dispărut de la 1 ianuarie 2026), dacă sunt îndeplinite cumulativ condițiile din art. 47, printre care:

- venituri de cel mult echivalentul în lei a **100.000 de euro**, cumulate cu cele ale întreprinderilor legate (plafonul a scăzut de la 250.000 de euro în 2025);
- cel puțin **un salariat** cu normă întreagă (sau contracte cu timp parțial însumând o normă întreagă, ori contract de administrare/mandat remunerat cel puțin la nivelul salariului minim brut). Un SRL nou are 90 de zile pentru angajare;
- asociatul cu peste 25% poate avea o singură microîntreprindere desemnată.

Depășirea plafonului de 100.000 de euro în timpul anului mută firma la impozit pe profit din trimestrul depășirii. Și nu uitați costul salariatului obligatoriu: chiar dacă sunteți singurul angajat, salariul minim atrage contribuții lunare care pot depăși cu mult impozitul de 1%.

La distribuirea profitului, dividendele distribuite începând cu 1 ianuarie 2026 se impozitează cu **16%** (Legea nr. 141/2025), impozit final reținut la sursă, plus CASS pe plafoane dacă veniturile cumulate din categoriile prevăzute de lege ating pragurile. Legea nr. 239/2025 a adăugat și condiții de sănătate financiară: pierderile reportate se acoperă înainte de distribuirea dividendelor, iar dacă activul net scade sub jumătate din capitalul social, dividendele se opresc până la reîntregirea lui.

### SRL cu impozit pe profit: 16% din profit, cheltuieli reale deductibile

Dacă nu îndepliniți condițiile de microîntreprindere sau optați pentru impozitul pe profit, cota este **16% din profitul impozabil** (art. 17 din Codul fiscal): venituri minus cheltuieli deductibile. Aici, spre deosebire de cota forfetară de 30% de la PFA, cheltuielile reale ale activității — curățenie, utilități, consumabile, comisioane, chirie pentru spații, administrare — contează în calcul, în condițiile legii.

Regula practică de comparație: microîntreprinderea de 1% din venituri este mai ieftină decât impozitul pe profit cât timp profitul impozabil depășește aproximativ 6,25% din venituri; sub acest nivel, impozitul pe profit poate ieși mai mic. Dar comparația corectă include întotdeauna și costul salariatului obligatoriu la micro, impozitul pe dividende de 16% la scoaterea banilor și costul contabilității.

### Proprietățile personale în SRL: contract, nu automat

Dacă apartamentele sunt pe numele dumneavoastră, SRL-ul nu le poate opera „din oficiu”: are nevoie de un drept de folosință documentat — contract de închiriere sau de comodat între proprietar și firmă — iar certificatul de clasificare se eliberează pe operatorul economic care administrează structura. Dacă firma plătește chirie proprietarului asociat, chiria este venit impozabil pentru persoană fizică și intră în calculul CASS pe plafoane. Structura se stabilește cu contabilul înainte de înființare, nu după prima rezervare.

## 3. TVA și e-Factura: aceleași praguri, indiferent de formă

Forma de organizare nu vă scutește de regulile de TVA:

- **Plafonul de scutire** este **395.000 lei** cifră de afaceri anuală (art. 310 din Codul fiscal, majorat de la 300.000 lei de la 1 septembrie 2025). Sub plafon puteți funcționa neplătitor de TVA; la depășire, înregistrarea în scopuri de TVA se solicită cel târziu la data depășirii, iar regimul normal se aplică începând cu tranzacția care depășește plafonul.
- **Cota pentru cazare**, dacă sunteți înregistrat în scopuri de TVA, este cota redusă de **11%** pentru cazarea în sectorul hotelier sau sectoare cu funcție similară (art. 291 alin. (2) lit. m)); cota standard este 21% (Legea nr. 141/2025, de la 1 august 2025).
- **Comisionul platformelor străine** rămâne separat: neplătitorii de TVA care primesc facturi de comision de la Booking.com sau Airbnb datorează TVA de 21% pe comision, prin cod special de TVA (art. 317), cu declarațiile D301 și D390 până pe 25 ale lunii următoare, fără a deveni plătitori de TVA în regim normal.
- **RO e-Factura:** ca operator economic identificat prin cod de înregistrare fiscală (PFA, II sau SRL), facturile emise în relația B2B și cele emise în relația B2C se transmit în sistemul național RO e-Factura, în termen de 5 zile lucrătoare de la emitere, în condițiile OUG nr. 120/2021. Este o diferență practică față de persoana fizică identificată prin cod numeric personal, pentru care obligația nu se aplică în aceleași condiții. Regulile de bon fiscal și de facturare către oaspeți se confirmă cu contabilul, în funcție de modul de încasare.

Taxa de ședere (taxa de promovare turistică) rămâne datorată local, indiferent de formă: în Timișoara, 2% din tariful de cazare fără TVA, cu declarație-decont. În modelul RealTrust, ea rămâne exclusiv în sarcina proprietarului, cu fluxul scris în contract.

## 4. Cum alegeți, pe scurt

| Criteriu | PFA / II | SRL micro | SRL profit |
| --- | --- | --- | --- |
| Impozit | 10% pe venitul net forfetar (70% din încasări) | 1% din venituri, plafon 100.000 €, salariat obligatoriu | 16% din profitul impozabil |
| Cheltuieli reale | Nu se deduc peste cota forfetară de 30% | Nu contează la calculul de 1% | Deductibile, în condițiile legii |
| CAS / CASS | CAS de la 12 salarii minime; CASS 10% pe venitul net, bază 6–72 salarii | Prin salariu; dividende cu 16% + CASS pe plafoane | Prin salariu; dividende cu 16% + CASS pe plafoane |
| Răspundere | Cu întreg patrimoniul personal | Până la capitalul subscris | Până la capitalul subscris |
| Acces la bani | Direct, sunt banii titularului | Salariu / dividende | Salariu / dividende |
| Contabilitate | Simplă, Declarația unică | Partidă dublă, bilanț | Partidă dublă, bilanț |
| Asociați / angajați | Fără asociați; max. 3 (PFA) / 8 (II) angajați | Asociați posibili; fără plafon de angajați | Asociați posibili; fără plafon de angajați |

**PFA/II tinde să convină** când portofoliul depășește puțin plafonul, cheltuielile reale sunt sub 30% din încasări, lucrați singur și vreți acces direct la bani, acceptând răspunderea personală și contribuțiile CAS/CASS pe venitul net.

**SRL-ul tinde să convină** când vreți răspundere limitată, aveți asociați sau angajați, cheltuielile reale sunt mari (profit regime), ori veniturile cresc spre plafonul de TVA de 395.000 lei și vreți o structură care scalează. La micro, verificați întotdeauna dacă salariatul obligatoriu și impozitul pe dividende de 16% nu anulează avantajul cotei de 1%.

Nu există un răspuns universal: diferența se face pe cifrele dumneavoastră — încasări, cheltuieli reale, salariu existent, pensie, alte venituri care se cumulează pentru CASS și planul de creștere. Calculul se face cu contabilul, pe un an complet estimat, înainte să adăugați unitatea care depășește plafonul.

## 5. Checklist înainte de a opta cameră

1. **Numărați camerele și locurile cumulat**, pe toate locuințele: plafonul este 7 camere / 14 locuri pentru persoană fizică.
2. **Estimați un an complet**: încasări după comision, cheltuieli reale, alte venituri. Comparați PFA, SRL micro și SRL profit pe aceleași cifre, inclusiv CAS/CASS, salariatul obligatoriu și dividendele.
3. **Alegeți forma și înregistrați-vă la ONRC** (PFA/II potrivit OUG nr. 44/2008; SRL potrivit Legii nr. 31/1990, capital social minim 500 lei la înființare), cu codul CAEN de cazare autorizat.
4. **Documentați dreptul de folosință** asupra apartamentelor personale (închiriere sau comodat) și verificați efectul fiscal al chiriei plătite proprietarului.
5. **Cereți clasificarea pe noul operator** înainte de a caza peste plafon: funcționarea fără certificat de clasificare sau autorizație provizorie se sancționează cu amendă de 40.000–50.000 lei.
6. **Setați TVA și e-Factura din prima zi**: plafon de scutire 395.000 lei, cotă de 11% la cazare dacă sunteți plătitor, TVA de 21% pe comisionul platformelor prin cod special dacă nu sunteți, transmiterea facturilor în RO e-Factura.
7. **Nu uitați obligațiile locale**: taxa de ședere (taxa de promovare turistică) și, unde e cazul, impozitul pe clădiri în funcție de destinația spațiului — se verifică la direcția fiscală locală.

## Întrebări frecvente

**Pot rămâne persoană fizică dacă am 8 camere, dar le închiriez rar?**
Nu pentru clasificare: plafonul de 7 camere / 14 locuri se aplică indiferent de gradul de ocupare. Fiscal, din anul în care depășiți 7 camere, venitul devine venit din activități independente.

**Impozitul crește peste 7 camere?**
Cota rămâne 10% pe venitul net forfetar la PFA/II. Cresc contribuțiile: apare CAS de la 12 salarii minime, iar CASS se calculează pe venitul net real, cu baza între 6 și 72 de salarii minime, nu pe plafoanele de la cedarea folosinței bunurilor.

**SRL micro de 1% este întotdeauna cel mai ieftin?**
Nu. Adăugați costul salariatului obligatoriu, contabilitatea în partidă dublă și impozitul pe dividende de 16% la scoaterea profitului, plus CASS pe plafoane. La venituri mici sau fără nevoie reală de angajat, avantajul poate dispărea.

**Dacă cheltuielile reale depășesc 30% din încasări?**
La PFA/II deducerea rămâne forfetară, 30%, indiferent de cheltuielile reale. Un SRL cu impozit pe profit deduce cheltuielile reale deductibile, ceea ce poate schimba comparația în favoarea SRL-ului.

**Trebuie să trec apartamentele pe firmă?**
Nu neapărat. Firma poate opera în baza unui contract de închiriere sau de comodat cu proprietarul. Dacă plătește chirie, aceasta este venit impozabil pentru proprietarul persoană fizică și se cumulează pentru CASS. Structura se stabilește cu contabilul și, la nevoie, cu un avocat.

---

La RealTrust & ApArt Hotel administrăm în prezent **17 cazări active în Timișoara**, cu o notă de **9,7/10 din 587 de recenzii pe Booking.com**. Dacă vă apropiați de plafonul de 7 camere sau evaluați o a doua ori a treia unitate, începeți cu [calculatorul de randament](https://realtrust.ro/calculator-randament) și cu [pagina pentru proprietari](https://realtrust.ro/proprietari-timisoara), apoi faceți calculul de formă de organizare pe cifrele dumneavoastră, cu contabilul.

*Articolul are caracter informativ și nu înlocuiește consultanța fiscală sau juridică. Regulile citate sunt cele aplicabile veniturilor din 2026, verificate în sursele oficiale de mai jos la data redactării; plafoanele și cotele se pot modifica prin acte normative ulterioare.*

**Surse oficiale:**

- Codul fiscal (Legea nr. 227/2015), art. 17, 47–56, 68^3, 83, 85, 97, 135^1, 148, 155, 170, 174, 291, 310, 317, modificat prin Legea nr. 141/2025 și Legea nr. 239/2025 (Monitorul Oficial nr. 1.160 din 15 decembrie 2025).
- ANAF, materiale de aplicare 2026: [noutăți legislative de la 1 ianuarie 2026](https://static.anaf.ro/static/10/Timisoara/Timis/Webinar_Noutati_Legislative_2026.pdf), [precizări privind înregistrarea în scopuri de TVA și plafonul de 395.000 lei](https://static.anaf.ro/static/10/Galati/Vrancea/Preciz-inreg-TVA-cu-01-09-25.pdf), [modificări legislative aplicabile de la 1 ianuarie 2026, inclusiv impozitul pe dividende de 16%](https://static.anaf.ro/static/10/Ploiesti/modificari_legislative.pdf).
- Ordinul MEDAT nr. 948/2026, Monitorul Oficial nr. 559 și 559 bis din 8 iulie 2026: [textul publicat pe turism.gov.ro](https://turism.gov.ro/web/wp-content/uploads/2026/07/Monitorul-Oficial-Partea-I-nr.-559Bis.pdf).
- OUG nr. 44/2008 privind desfășurarea activităților economice de către persoanele fizice autorizate, întreprinderile individuale și întreprinderile familiale; Legea nr. 31/1990 privind societățile, cu modificările aduse de Legea nr. 239/2025 privind capitalul social minim.
- OUG nr. 120/2021 privind sistemul național RO e-Factura, cu modificările ulterioare.
$md$,
'Taxe & Legislație',
ARRAY['pfa','srl','forma-organizare','regim-hotelier','cas','cass','tva','e-factura','proprietari','timisoara'],
'Adrian Costi',
'Peste 7 camere în regim hotelier: PFA, întreprindere individuală sau SRL?',
'Peste 7 camere sau 14 locuri nu mai puteți clasifica drept persoană fizică. Comparație 2026 PFA, întreprindere individuală și SRL: impozit, CAS, CASS, TVA, e-Factura și răspundere.',
true, false, now()
)
ON CONFLICT (slug) DO UPDATE SET
 title=EXCLUDED.title, excerpt=EXCLUDED.excerpt, content=EXCLUDED.content, category=EXCLUDED.category,
 tags=EXCLUDED.tags, author_name=EXCLUDED.author_name, meta_title=EXCLUDED.meta_title,
 meta_description=EXCLUDED.meta_description, is_published=true, is_premium=false,
 published_at=COALESCE(public.blog_articles.published_at, EXCLUDED.published_at), updated_at=now();
