// Cerere automată de recenzie Google după check-out (Adrian, 28 Dec 2026;
// limba oaspetelui, 31 Dec 2026: mesajul în engleză sau în limba țării
// oaspetelui). O singură dată per rezervare, fără stimulente/selecție.
// Limba: limba rezervării, altfel țara, altfel engleză. Textul românesc
// rămâne cel exact aprobat. Suprimarea STOP respectată înainte de trimitere.

export const GOOGLE_REVIEW_LINK = "https://g.page/r/CVGWEk_W3E9xEBI/review";

/** Textul exact aprobat de Adrian — nu se reformulează. */
export const GOOGLE_REVIEW_REQUEST_TEXT =
  "Mulțumim că ați stat la noi. Dacă aveți un minut, o recenzie pe Google ne ajută mult: https://g.page/r/CVGWEk_W3E9xEBI/review. Orice părere sinceră e binevenită.";

export const GOOGLE_REVIEW_REQUEST_SUBJECT = "Mulțumim că ați stat la noi";

/** Opoziție: răspunde STOP, adresa intră în google_review_suppression. */
export const GOOGLE_REVIEW_OPPOSITION_TEXT =
  "Primiți acest mesaj o singură dată, după sejur. Dacă nu doriți să mai primiți astfel de mesaje, răspundeți cu STOP și nu vă mai scriem.";

export type GoogleReviewLanguage =
  | "ro" | "en" | "sr" | "hr" | "hu" | "de" | "fr" | "it" | "es"
  | "bg" | "uk" | "mk" | "sl" | "cs" | "sk" | "pl" | "nl" | "tr" | "el";

interface ReviewTemplate { subject: string; text: string; opposition: string }
const L = GOOGLE_REVIEW_LINK;
export const GOOGLE_REVIEW_TEMPLATES: Record<GoogleReviewLanguage, ReviewTemplate> = {
  ro: { subject: GOOGLE_REVIEW_REQUEST_SUBJECT, text: GOOGLE_REVIEW_REQUEST_TEXT, opposition: GOOGLE_REVIEW_OPPOSITION_TEXT },
  en: { subject: "Thank you for staying with us", text: `Thank you for staying with us. If you have a minute, a Google review helps us a lot: ${L}. Any honest opinion is welcome.`, opposition: "You receive this message only once, after your stay. If you do not wish to receive such messages, reply STOP and we will not write to you again." },
  sr: { subject: "Hvala što ste boravili kod nas", text: `Hvala što ste boravili kod nas. Ako imate minut, recenzija na Google-u nam mnogo znači: ${L}. Svako iskreno mišljenje je dobrodošlo.`, opposition: "Ovu poruku primate samo jednom, posle boravka. Ako ne želite da primate ovakve poruke, odgovorite STOP i više vam nećemo pisati." },
  hr: { subject: "Hvala što ste boravili kod nas", text: `Hvala što ste boravili kod nas. Ako imate minutu, recenzija na Googleu puno nam znači: ${L}. Svako iskreno mišljenje je dobrodošlo.`, opposition: "Ovu poruku primate samo jednom, nakon boravka. Ako ne želite primati ovakve poruke, odgovorite STOP i više vam nećemo pisati." },
  hu: { subject: "Köszönjük, hogy nálunk szállt meg", text: `Köszönjük, hogy nálunk szállt meg. Ha van egy perce, egy Google-értékelés sokat segít nekünk: ${L}. Minden őszinte véleményt szívesen fogadunk.`, opposition: "Ezt az üzenetet csak egyszer, a tartózkodás után kapja. Ha nem szeretne ilyen üzeneteket kapni, válaszoljon STOP-pal, és nem írunk többé." },
  de: { subject: "Vielen Dank für Ihren Aufenthalt", text: `Vielen Dank für Ihren Aufenthalt bei uns. Wenn Sie eine Minute Zeit haben, hilft uns eine Google-Bewertung sehr: ${L}. Jede ehrliche Meinung ist willkommen.`, opposition: "Sie erhalten diese Nachricht nur einmal, nach Ihrem Aufenthalt. Wenn Sie solche Nachrichten nicht erhalten möchten, antworten Sie mit STOP und wir schreiben Ihnen nicht mehr." },
  fr: { subject: "Merci d'avoir séjourné chez nous", text: `Merci d'avoir séjourné chez nous. Si vous avez une minute, un avis Google nous aide beaucoup : ${L}. Tout avis sincère est le bienvenu.`, opposition: "Vous recevez ce message une seule fois, après votre séjour. Si vous ne souhaitez plus recevoir ce type de message, répondez STOP et nous ne vous écrirons plus." },
  it: { subject: "Grazie per aver soggiornato da noi", text: `Grazie per aver soggiornato da noi. Se ha un minuto, una recensione su Google ci aiuta molto: ${L}. Ogni opinione sincera è benvenuta.`, opposition: "Riceve questo messaggio una sola volta, dopo il soggiorno. Se non desidera ricevere messaggi di questo tipo, risponda STOP e non le scriveremo più." },
  es: { subject: "Gracias por alojarse con nosotros", text: `Gracias por alojarse con nosotros. Si tiene un minuto, una reseña en Google nos ayuda mucho: ${L}. Toda opinión sincera es bienvenida.`, opposition: "Recibe este mensaje una sola vez, después de su estancia. Si no desea recibir este tipo de mensajes, responda STOP y no le escribiremos más." },
  bg: { subject: "Благодарим ви, че отседнахте при нас", text: `Благодарим ви, че отседнахте при нас. Ако имате минута, отзив в Google ни помага много: ${L}. Всяко искрено мнение е добре дошло.`, opposition: "Получавате това съобщение само веднъж, след престоя си. Ако не желаете да получавате такива съобщения, отговорете STOP и няма да ви пишем повече." },
  uk: { subject: "Дякуємо, що зупинилися у нас", text: `Дякуємо, що зупинилися у нас. Якщо маєте хвилину, відгук у Google дуже нам допоможе: ${L}. Будь-яка щира думка вітається.`, opposition: "Ви отримуєте це повідомлення лише один раз, після перебування. Якщо не бажаєте отримувати такі повідомлення, відповідайте STOP, і ми більше не писатимемо." },
  mk: { subject: "Ви благодариме што престојувавте кај нас", text: `Ви благодариме што престојувавте кај нас. Ако имате минута, рецензија на Google многу ни помага: ${L}. Секое искрено мислење е добредојдено.`, opposition: "Оваа порака ја добивате само еднаш, по престојот. Ако не сакате да добивате вакви пораки, одговорете STOP и нема повеќе да ви пишуваме." },
  sl: { subject: "Hvala, ker ste bivali pri nas", text: `Hvala, ker ste bivali pri nas. Če imate minuto, nam ocena na Googlu zelo pomaga: ${L}. Vsako iskreno mnenje je dobrodošlo.`, opposition: "To sporočilo prejmete samo enkrat, po bivanju. Če takšnih sporočil ne želite prejemati, odgovorite STOP in vam ne bomo več pisali." },
  cs: { subject: "Děkujeme, že jste u nás bydleli", text: `Děkujeme, že jste u nás bydleli. Pokud máte minutu, recenze na Googlu nám hodně pomůže: ${L}. Každý upřímný názor je vítán.`, opposition: "Tuto zprávu dostáváte pouze jednou, po pobytu. Pokud si takové zprávy nepřejete dostávat, odpovězte STOP a už vám nebudeme psát." },
  sk: { subject: "Ďakujeme, že ste u nás bývali", text: `Ďakujeme, že ste u nás bývali. Ak máte minútu, recenzia na Googli nám veľmi pomôže: ${L}. Každý úprimný názor je vítaný.`, opposition: "Túto správu dostávate iba raz, po pobyte. Ak si takéto správy neželáte dostávať, odpovedzte STOP a už vám nebudeme písať." },
  pl: { subject: "Dziękujemy za pobyt u nas", text: `Dziękujemy za pobyt u nas. Jeśli masz minutę, opinia w Google bardzo nam pomoże: ${L}. Każda szczera opinia jest mile widziana.`, opposition: "Otrzymujesz tę wiadomość tylko raz, po pobycie. Jeśli nie chcesz otrzymywać takich wiadomości, odpowiedz STOP, a nie będziemy już pisać." },
  nl: { subject: "Bedankt voor uw verblijf bij ons", text: `Bedankt voor uw verblijf bij ons. Als u een minuut heeft, helpt een Google-review ons enorm: ${L}. Elke eerlijke mening is welkom.`, opposition: "U ontvangt dit bericht slechts één keer, na uw verblijf. Als u zulke berichten niet wilt ontvangen, antwoord dan STOP en wij schrijven u niet meer." },
  tr: { subject: "Bizde kaldığınız için teşekkür ederiz", text: `Bizde kaldığınız için teşekkür ederiz. Bir dakikanız varsa, Google yorumu bize çok yardımcı olur: ${L}. Her dürüst görüş memnuniyetle karşılanır.`, opposition: "Bu mesajı yalnızca bir kez, konaklamanızdan sonra alırsınız. Bu tür mesajlar almak istemiyorsanız STOP yazarak cevap verin, size bir daha yazmayalım." },
  el: { subject: "Ευχαριστούμε που μείνατε μαζί μας", text: `Ευχαριστούμε που μείνατε μαζί μας. Αν έχετε ένα λεπτό, μια κριτική στο Google μας βοηθά πολύ: ${L}. Κάθε ειλικρινής γνώμη είναι ευπρόσδεκτη.`, opposition: "Λαμβάνετε αυτό το μήνυμα μόνο μία φορά, μετά τη διαμονή σας. Αν δεν επιθυμείτε να λαμβάνετε τέτοια μηνύματα, απαντήστε STOP και δεν θα σας ξαναγράψουμε." },
};

const COUNTRY_LANGUAGE: Record<string, GoogleReviewLanguage> = {
  ro: "ro", md: "ro", romania: "ro", "românia": "ro", moldova: "ro",
  rs: "sr", me: "sr", serbia: "sr", srbija: "sr", montenegro: "sr",
  hr: "hr", ba: "hr", croatia: "hr", hrvatska: "hr", "bosnia and herzegovina": "hr",
  hu: "hu", hungary: "hu",
  de: "de", at: "de", ch: "de", germany: "de", austria: "de", switzerland: "de", deutschland: "de",
  fr: "fr", be: "fr", france: "fr", belgium: "fr",
  it: "it", italy: "it", italia: "it",
  es: "es", spain: "es", "españa": "es",
  bg: "bg", bulgaria: "bg", ua: "uk", ukraine: "uk",
  mk: "mk", "north macedonia": "mk", macedonia: "mk",
  si: "sl", slovenia: "sl", slovenija: "sl",
  cz: "cs", czechia: "cs", "czech republic": "cs",
  sk: "sk", slovakia: "sk", slovensko: "sk",
  pl: "pl", poland: "pl", polska: "pl",
  nl: "nl", netherlands: "nl", nederland: "nl",
  tr: "tr", turkey: "tr", "türkiye": "tr",
  gr: "el", greece: "el",
  gb: "en", us: "en", ie: "en", ca: "en", au: "en",
};

const LANGUAGE_ALIASES: Record<string, GoogleReviewLanguage> = {
  romanian: "ro", english: "en", serbian: "sr", srpski: "sr",
  croatian: "hr", hungarian: "hu", magyar: "hu", german: "de", deutsch: "de",
  french: "fr", italian: "it", italiano: "it", spanish: "es",
  bulgarian: "bg", ukrainian: "uk", macedonian: "mk", slovenian: "sl",
  czech: "cs", slovak: "sk", polish: "pl", dutch: "nl", turkish: "tr", greek: "el",
};

/** Limba rezervării, altfel țara, altfel engleză. Nu din nume/email. */
export function googleReviewLanguage(
  language?: string | null,
  country?: string | null,
): GoogleReviewLanguage {
  const lang = (language ?? "").trim().toLowerCase().replace("_", "-");
  if (lang) {
    const base = lang.split("-")[0];
    if (base in GOOGLE_REVIEW_TEMPLATES) return base as GoogleReviewLanguage;
    if (LANGUAGE_ALIASES[lang]) return LANGUAGE_ALIASES[lang];
  }
  const c = (country ?? "").trim().toLowerCase();
  if (c && COUNTRY_LANGUAGE[c]) return COUNTRY_LANGUAGE[c];
  return "en";
}

export function googleReviewTemplate(
  language?: string | null,
  country?: string | null,
): ReviewTemplate & { language: GoogleReviewLanguage } {
  const resolved = googleReviewLanguage(language, country);
  return { language: resolved, ...GOOGLE_REVIEW_TEMPLATES[resolved] };
}

export function bucharestDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function reviewWindow(now: Date): { from: string; to: string } {
  const to = bucharestDate(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return { from: bucharestDate(yesterday), to };
}

export function isEligibleCheckOut(checkOut: string, now: Date): boolean {
  const { from, to } = reviewWindow(now);
  return checkOut >= from && checkOut <= to;
}

export function googleReviewRequestHtml(
  language?: string | null,
  country?: string | null,
): string {
  const t = googleReviewTemplate(language, country);
  const linked = t.text.replace(
    GOOGLE_REVIEW_LINK,
    `<a href="${GOOGLE_REVIEW_LINK}">${GOOGLE_REVIEW_LINK}</a>`,
  );
  return `<p>${linked}</p><p style="color:#666;font-size:12px">${t.opposition}</p>`;
}
