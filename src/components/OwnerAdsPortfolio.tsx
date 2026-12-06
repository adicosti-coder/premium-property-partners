import { Link } from "react-router-dom";
import { ArrowUpRight, MapPin } from "lucide-react";
import { properties, getImageAlt } from "@/data/properties";
import { matchOwnerAdsProperties } from "@/lib/ownerAdsEstimate";
import { Button } from "@/components/ui/button";

export default function OwnerAdsPortfolio({ zone, english }: { zone: string; english: boolean }) {
  const examples = matchOwnerAdsProperties(zone, properties);
  return <section className="mt-8 border-t border-border pt-7" aria-labelledby="ads-portfolio-title">
    <h2 id="ads-portfolio-title" className="font-serif text-2xl">{english ? "Real apartments we manage in this area" : "Apartamente reale administrate în zona aleasă"}</h2>
    {examples.length > 0 ? <div className="mt-5 grid gap-5 sm:grid-cols-2">
      {examples.map(p => <article key={p.slug} className="overflow-hidden rounded-lg border border-border bg-card">
        <Link to={`/proprietate/${p.slug}${english ? "?lang=en" : ""}`} target="_blank" rel="noopener noreferrer" aria-label={`${english ? "View" : "Vezi"} ${p.name}`}>
          <img src={p.images[0]} alt={getImageAlt(p, 0, english ? "en" : "ro")} width={640} height={426} loading="lazy" decoding="async" className="aspect-[3/2] w-full object-cover" />
        </Link>
        <div className="p-4">
          <h3 className="font-semibold">{p.name}</h3>
          <p className="mt-2 flex items-start gap-1 text-xs text-muted-foreground"><MapPin className="h-4 w-4 shrink-0" aria-hidden />{p.location}</p>
          <p className="mt-2 text-sm text-muted-foreground">{p.size} m² · {p.capacity} {english ? "guests" : "oaspeți"}</p>
          <Button variant="outline" asChild className="mt-4 min-h-12 w-full"><Link to={`/proprietate/${p.slug}${english ? "?lang=en" : ""}`} target="_blank" rel="noopener noreferrer">{english ? "View apartment" : "Vezi apartamentul"}<ArrowUpRight className="h-4 w-4" aria-hidden /></Link></Button>
        </div>
      </article>)}
    </div> : <p className="mt-3 text-sm text-muted-foreground">{english ? "No managed apartment is listed in this area yet. We assess your apartment individually." : "Nu avem încă un apartament administrat prezentat în această zonă. Evaluăm individual apartamentul tău."}</p>}
    <p className="mt-3 text-xs text-muted-foreground">{english ? "These apartments show our managed portfolio, not a guarantee of your income." : "Exemple din portofoliul administrat, nu o garanție a venitului apartamentului tău."}</p>
  </section>;
}