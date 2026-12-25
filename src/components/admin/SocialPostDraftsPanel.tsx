import { useState } from "react";
import { adminDelete } from "@/lib/adminDelete";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Check, Trash2, Download, Send, Loader2, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { TODAY_ROUTES } from "@/lib/adminTodayRoutes";
import { supabase } from "@/lib/supabaseClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmActionDialog } from "./shared/ConfirmActionDialog";
import { describeSocialImage, facebookPostOptimization, instagramPostDescription, readableSocialPost } from "@/lib/socialDraftContent";
import { resolvePropertyImageUrl } from "@/utils/resolvePropertyImageUrl";

type Draft = { id: string; property_id: string; title: string | null; post_text: string | null; images: string[] | null; status: string; created_at: string };

export default function SocialPostDraftsPanel() {
  const qc = useQueryClient();
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ["social_post_drafts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("social_post_drafts")
        .select("id,property_id,title,post_text,images,status,created_at").order("created_at", { ascending: false }).limit(10);
      if (error) throw error;
      const drafts = (data ?? []) as Draft[];
      if (!drafts.length) return [];
      const ids = [...new Set(drafts.map((draft) => draft.property_id).filter(Boolean))];
      // Galeria și proprietățile sunt informații suplimentare: dacă una eșuează,
      // drafturile se afișează oricum, cu descrieri/linkuri de rezervă.
      const [galleryRes, propsRes] = await Promise.all([
        supabase.from("property_images")
          .select("property_id,image_path,original_url,caption,alt_text")
          .in("property_id", ids).eq("is_published", true).order("display_order"),
        supabase.from("properties").select("id,name,slug,description_ro").in("id", ids),
      ]);
      const gallery = galleryRes.error ? [] : galleryRes.data ?? [];
      const props = propsRes.error ? [] : propsRes.data ?? [];
      if (galleryRes.error || propsRes.error) console.warn("[SocialPostDraftsPanel] date suplimentare indisponibile");
      const propMap = new Map(props.map((p: any) => [p.id, p]));
      return drafts.map((draft) => {
        const prop: any = propMap.get(draft.property_id);
        const title = prop?.name || draft.title || "Proprietate RealTrust";
        const photos = (Array.isArray(draft.images) ? draft.images : []).filter((src): src is string => typeof src === "string" && src.length > 0).map((src, index) => ({
          src: resolvePropertyImageUrl(src) || src,
          ...describeSocialImage(src, gallery.filter((image) => image.property_id === draft.property_id), title, index),
        }));
        const listing = {
          link: prop?.slug ? `https://realtrust.ro/proprietate/${prop.slug}` : "",
          description: String(prop?.description_ro || "").replace(/[#*_>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 300),
        };
        return { ...draft, title, photos, listing, readableText: readableSocialPost(draft.post_text ?? "", photos.map((photo) => photo.caption)) };
      });
    },
  });

  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase.from("social_post_drafts").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return toast.error("Nu s-a salvat");
    qc.invalidateQueries({ queryKey: ["social_post_drafts"] });
  };
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [pendingPublish, setPendingPublish] = useState<Draft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Draft | null>(null);
  const publishNow = async (draft: Draft) => {
    setPublishingId(draft.id);
    try {
      const { data, error } = await supabase.functions.invoke("social-autopost-drain", { body: { draft_id: draft.id } });
      if (error) throw error;
      const results = (data?.results ?? []) as { platform: string; ok: boolean; error?: string }[];
      if (results.length && results.every((r) => r.ok)) {
        toast.success("Postarea a fost publicată pe Facebook și Instagram.");
      } else if (results.length) {
        toast.error(`Postare eșuată: ${results.filter((r) => !r.ok).map((r) => `${r.platform}: ${r.error}`).join(" | ")}`);
      } else {
        toast.info(data?.skipped ? `Sărit: ${data.skipped}` : "Postarea nu a putut fi trimisă.");
      }
    } catch {
      toast.error("Publicarea nu a putut fi pornită. Încearcă din nou.");
    } finally {
      setPublishingId(null);
      qc.invalidateQueries({ queryKey: ["social_post_drafts"] });
    }
  };
  const remove = async (id: string) => {
    const { error } = await adminDelete("social_post_drafts").eq("id", id);
    if (error) return toast.error("Nu s-a șters");
    qc.invalidateQueries({ queryKey: ["social_post_drafts"] });
  };
  const download = async (src: string, name: string) => {
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.open(src, "_blank", "noopener,noreferrer");
      toast.info("Imaginea s-a deschis într-un tab nou — salveaz-o de acolo.");
    }
  };
  const downloadAll = async (photos: { src: string }[], title: string) => {
    for (let i = 0; i < photos.length; i++) {
      await download(photos[i].src, `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "realtrust"}-foto-${i + 1}.jpg`);
      await new Promise((r) => setTimeout(r, 400));
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Text copiat");
    } catch {
      toast.error("Textul nu a putut fi copiat. Încearcă din nou.");
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <CardTitle>Postări Facebook / Instagram</CardTitle>
          <CardDescription>Drafturi create automat la publicarea cu acord. Copiezi textul, descarci pozele și postezi tu.</CardDescription>
        </div>
        <Button asChild size="sm" variant="outline" className="min-h-[44px] gap-1.5 sm:shrink-0">
          <Link to={TODAY_ROUTES.socialEngine}>
            <ExternalLink className="h-4 w-4 shrink-0" /> Deschide Social Engine
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? <p role="status" className="text-sm text-muted-foreground">Se încarcă…</p> : isError ? (
          <p role="alert" className="text-sm text-destructive">Postările și descrierile fotografiilor nu au putut fi încărcate.</p>
        ) : !data.length ? (
          <p className="text-sm text-muted-foreground">Încă nu există drafturi. Apar la următorul anunț publicat cu acord.</p>
        ) : data.map((d) => (
          <article key={d.id} aria-labelledby={`social-title-${d.id}`} className="min-w-0 rounded-lg border p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`social-title-${d.id}`} className="min-w-0 break-words font-medium text-foreground">{d.title}</h3>
              <Badge variant={d.status === "posted" ? "default" : "secondary"}>{d.status === "posted" ? "Postat" : d.status === "queued" ? "Programat" : d.status === "posting" ? "Se postează" : "Draft"}</Badge>
            </div>
            {d.photos.length === 0 && <p className="text-sm text-muted-foreground">Acest draft nu are imagini atașate.</p>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {d.photos.map((photo, index) => (
                <figure key={`${photo.src}-${index}`} className="min-w-0 space-y-2">
                  <a className="block min-h-12 min-w-12" href={photo.src} target="_blank" rel="noopener noreferrer" aria-label={`Deschide fotografia ${index + 1}: ${photo.alt}`}>
                    <img src={photo.src} alt={photo.alt} loading="lazy" width={400} height={400} className="aspect-square w-full rounded object-cover" />
                  </a>
                  <figcaption className="break-words text-sm text-muted-foreground">{photo.caption || photo.alt}</figcaption>
                  <Button size="sm" variant="outline" className="min-h-12 w-full whitespace-normal" aria-label={`Copiază textul alternativ pentru fotografia ${index + 1} din ${d.title}`} onClick={() => copy(photo.alt)}>
                    <Copy className="mr-2 h-4 w-4 shrink-0" />Copiază descrierea foto
                  </Button>
                  <Button size="sm" variant="outline" className="min-h-12 w-full whitespace-normal" aria-label={`Descarcă fotografia ${index + 1} din ${d.title}`} onClick={() => download(photo.src, `${d.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "realtrust"}-foto-${index + 1}.jpg`)}>
                    <Download className="mr-2 h-4 w-4 shrink-0" />Descarcă imaginea
                  </Button>
                </figure>
              ))}
            </div>
            <p className="whitespace-pre-wrap break-words rounded bg-muted/40 p-3 text-sm leading-relaxed text-foreground">{d.readableText}</p>
            {(() => {
              const fb = facebookPostOptimization(d.title, d.readableText);
              const ig = instagramPostDescription(d.readableText, fb.hashtags);
              const fields: { label: string; value: string; hint?: string }[] = [
                { label: "Titlu", value: fb.title },
                { label: "Descriere", value: d.listing.description || fb.description },
                { label: "Instagram", value: ig, hint: `${ig.length}/2.200 caractere` },
                { label: "Hashtag-uri", value: fb.hashtags },
                { label: "Link anunț", value: d.listing.link || fb.link },
              ];
              return (
                <section aria-label={`Optimizare postare Facebook și Instagram pentru ${d.title}`} className="space-y-2 rounded-lg border border-dashed p-3">
                  <h4 className="text-sm font-medium text-foreground">Optimizare Facebook &amp; Instagram</h4>
                  {fields.map((field) => (
                    <div key={field.label} className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
                      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground sm:w-24 sm:shrink-0 sm:pt-2">{field.label}</span>
                      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                        <p className="whitespace-pre-wrap break-words rounded bg-muted/40 p-2 text-sm leading-relaxed text-foreground">{field.value || "—"}</p>
                        {field.hint && <p className="mt-1 text-xs text-muted-foreground">{field.hint}</p>}
                      </div>
                      <Button size="sm" variant="outline" className="min-h-12 shrink-0 self-start" disabled={!field.value}
                        aria-label={`Copiază ${field.label.toLowerCase()} pentru ${d.title}`} onClick={() => copy(field.value)}>
                        <Copy className="mr-1 h-4 w-4" />Copiază
                      </Button>
                    </div>
                  ))}
                </section>
              );
            })()}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="min-h-12" aria-label={`Copiază postarea pentru ${d.title}`} onClick={() => copy(d.readableText)}><Copy className="h-4 w-4 mr-1" />Copiază textul</Button>
              {d.status !== "posted" && (
                <Button size="sm" className="min-h-12" disabled={publishingId === d.id || d.status === "posting"}
                  aria-label={`Publică acum pe Facebook și Instagram postarea pentru ${d.title}`} onClick={() => setPendingPublish(d)}>
                  {publishingId === d.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}Publică acum
                </Button>
              )}
              <Button size="sm" variant="outline" className="min-h-12" disabled={!d.photos.length} aria-label={`Descarcă toate fotografiile pentru ${d.title}`} onClick={() => downloadAll(d.photos, d.title)}><Download className="h-4 w-4 mr-1" />Descarcă toate pozele</Button>
              {d.status !== "posted" && <Button size="sm" variant="outline" className="min-h-12" onClick={() => setStatus(d.id, "posted")}><Check className="h-4 w-4 mr-1" />Marchează postat</Button>}
              <Button size="sm" variant="ghost" className="min-h-12" onClick={() => setPendingDelete(d)} aria-label="Șterge draftul"><Trash2 className="h-4 w-4" /></Button>
            </div>
          </article>
        ))}
      </CardContent>
      <ConfirmActionDialog
        open={!!pendingPublish}
        onOpenChange={(open) => { if (!open) setPendingPublish(null); }}
        title="Publici postarea?"
        description={`Postarea pentru „${pendingPublish?.title ?? ""}” devine publică imediat pe Facebook și Instagram, cu textul și pozele din acest draft. După publicare nu mai poate fi retrasă din Admin.`}
        confirmLabel="Publică pe Facebook și Instagram"
        onConfirm={() => { if (pendingPublish) void publishNow(pendingPublish); setPendingPublish(null); }}
      />
      <ConfirmActionDialog
        open={!!pendingDelete}
        onOpenChange={(open) => { if (!open) setPendingDelete(null); }}
        title="Ștergi draftul?"
        description={`Draftul de postare pentru „${pendingDelete?.title ?? ""}” se șterge cu audit și poate fi anulat din toast-ul de după ștergere. Nu se publică nimic.`}
        confirmLabel="Șterge draftul"
        destructive
        onConfirm={() => { if (pendingDelete) void remove(pendingDelete.id); setPendingDelete(null); }}
      />
    </Card>
  );
}
