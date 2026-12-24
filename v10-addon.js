/* MAGLABARI V10 — pages dédiées, données vérifiées, classements et annonces.
   Les données non fournies par les sources ne sont jamais inventées. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const ANILIST = "https://graphql.anilist.co";
  const TENRAI = "https://api.tenrai.org/v1";
  const TYPE = params.get("worktype") === "manga" ? "MANGA" : "ANIME";
  const WORK_ID = Number(params.get("workid") || 0) || null;
  const WORK_TITLE = (params.get("worktitle") || "").trim();
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const safeHttp = (value) => /^https?:\/\//i.test(String(value || "")) ? String(value) : "";
  const imageUrl = (value) => safeHttp(value) || "no-image.svg";
  const dateText = (date) => date?.year ? `${String(date.day || 1).padStart(2,"0")}/${String(date.month || 1).padStart(2,"0")}/${date.year}` : "Date non communiquée";
  const titleOf = (media) => media?.title?.english || media?.title?.romaji || media?.title?.native || WORK_TITLE || "Œuvre";
  const frenchSeason = (season) => ({ WINTER:"Hiver", SPRING:"Printemps", SUMMER:"Été", FALL:"Automne" }[season] || "Saison non précisée");
  const frenchFormat = (format) => ({ TV:"Série TV", TV_SHORT:"Série courte", MOVIE:"Film", OVA:"OAV", ONA:"Animation en ligne", SPECIAL:"Spécial", MANGA:"Manga", ONE_SHOT:"One-shot", NOVEL:"Roman" }[format] || format || "Format non précisé");
  const frenchStatus = (status) => ({ FINISHED:"Terminé", RELEASING:"En cours", NOT_YET_RELEASED:"À venir", CANCELLED:"Annulé", HIATUS:"En pause" }[status] || "Statut non renseigné");
  const monthName = (n) => ["","janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"][Number(n)] || "mois non précisé";

  async function gql(query, variables = {}) {
    const response = await fetch(ANILIST, { method:"POST", headers:{ "Content-Type":"application/json", Accept:"application/json" }, body:JSON.stringify({ query, variables }) });
    if (!response.ok) throw new Error(`AniList HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.errors?.length) throw new Error(payload.errors.map((e) => e.message).join(" · "));
    return payload.data;
  }
  async function tenrai(path) {
    const response = await fetch(`${TENRAI}${path}`, { headers:{ Accept:"application/json" } });
    if (!response.ok) throw new Error(`Tenrai HTTP ${response.status}`);
    return response.json();
  }
  const MEDIA_QUERY = `query($id:Int,$search:String,$type:MediaType){
    Media(id:$id,search:$search,type:$type,isAdult:false){
      id idMal type title{english romaji native} description(asHtml:false)
      coverImage{extraLarge large} bannerImage format status episodes chapters volumes
      season seasonYear startDate{year month day} endDate{year month day} averageScore siteUrl genres
      relations{edges{relationType node{id idMal type title{english romaji native} coverImage{extraLarge large} format status episodes chapters volumes season seasonYear startDate{year month day} endDate{year month day} averageScore siteUrl}}}
      characters(page:1,perPage:30,sort:[ROLE,RELEVANCE]){edges{role node{id name{full} image{large medium} siteUrl}}}
      staff(page:1,perPage:30,sort:[RELEVANCE]){edges{role node{id name{full native} image{large medium} description(asHtml:false) dateOfBirth{year month day} dateOfDeath{year month day} primaryOccupations homeTown yearsActive siteUrl}}}
      studios(isMain:true){edges{isMain node{id name siteUrl isAnimationStudio favourites}}}
    }
  }`;
  const STAFF_QUERY = `query($id:Int!){Staff(id:$id){id name{full native} image{large medium} description(asHtml:false) dateOfBirth{year month day} dateOfDeath{year month day} primaryOccupations homeTown yearsActive siteUrl staffMedia(page:1,perPage:20,sort:POPULARITY_DESC){edges{staffRole node{id type title{english romaji} coverImage{large} siteUrl}}}}}`;
  const STUDIO_QUERY = `query($id:Int!){Studio(id:$id){id name isAnimationStudio siteUrl favourites media(page:1,perPage:20,sort:POPULARITY_DESC){nodes{id type title{english romaji} coverImage{large} siteUrl format startDate{year month}}}}}`;
  async function getWork() {
    if (!WORK_ID && !WORK_TITLE) throw new Error("Cette page doit être ouverte depuis la fiche d'un anime ou d'un manga.");
    const data = await gql(MEDIA_QUERY, { id:WORK_ID, search:WORK_ID ? null : WORK_TITLE, type:TYPE });
    if (!data?.Media) throw new Error("Aucune fiche correspondante n'a été trouvée dans AniList.");
    return data.Media;
  }
  async function translateFrench(text) {
    const source = String(text || "").trim();
    if (!source || source.length < 12) return source;
    const key = `mg_v10_fr_${source.slice(0,120)}_${source.length}`;
    try {
      const cached = localStorage.getItem(key);
      if (cached) return cached;
    } catch (_) {}
    try {
      const endpoint = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(source.slice(0,450))}&langpair=en|fr`;
      const response = await fetch(endpoint);
      if (!response.ok) return source;
      const payload = await response.json();
      const translated = payload?.responseData?.translatedText;
      if (typeof translated === "string" && translated.trim() && payload?.responseStatus !== 403) {
        const clean = translated.replace(/&quot;/g,'"').replace(/&#39;/g,"'");
        try { localStorage.setItem(key, clean); } catch (_) {}
        return clean;
      }
    } catch (_) {}
    return source;
  }
  window.maglabariTranslateFr = translateFrench;
  async function wikidataLookup(query, kind) {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}&language=en&uselang=en&format=json&origin=*`;
    const searchResponse = await fetch(searchUrl);
    if (!searchResponse.ok) throw new Error(`Wikidata HTTP ${searchResponse.status}`);
    const searchData = await searchResponse.json();
    const candidates = Array.isArray(searchData.search) ? searchData.search : [];
    const expected = kind === "studio" ? /animation studio|film studio|television studio|production company|animation company|studio/i : /manga artist|comic artist|writer|author|illustrator|animator|screenwriter|artist/i;
    const wanted = normalizedName(query);
    const candidate = candidates.find(item => normalizedName(item.label) === wanted)
      || candidates.find(item => expected.test(item.description || "") && wanted.split(" ").filter(word=>word.length>2).every(word=>normalizedName(item.label).includes(word)));
    if (!candidate?.id) return null;
    const entityResponse = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(candidate.id)}&props=labels|descriptions|claims|sitelinks&languages=fr|en&format=json&origin=*`);
    if (!entityResponse.ok) return null;
    const entityPayload = await entityResponse.json();
    const entity = entityPayload.entities?.[candidate.id];
    if (!entity) return null;
    const claim = (property) => entity.claims?.[property]?.find(item => item.mainsnak?.datavalue?.value)?.mainsnak?.datavalue?.value || null;
    const year = (property) => { const time = claim(property)?.time; const match = typeof time === "string" ? /[+-](\d{4})-/.exec(time) : null; return match ? Number(match[1]) : null; };
    const entityId = (property) => { const id = claim(property)?.id; return typeof id === "string" ? id : null; };
    const links = [entityId("P112"), entityId("P159"), entityId("P17"), entityId("P19"), entityId("P27"), entityId("P106"), entityId("P452")].filter(Boolean);
    let labels = {};
    if (links.length) {
      try { const labelPayload = await (await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent([...new Set(links)].join("|"))}&props=labels&languages=fr|en&format=json&origin=*`)).json(); labels = labelPayload.entities || {}; } catch (_) {}
    }
    const labelFor = property => { const id=entityId(property); return id ? (labels[id]?.labels?.fr?.value || labels[id]?.labels?.en?.value || id) : ""; };
    const website = claim("P856");
    const imageFile = claim("P18");
    const rawDescription = entity.descriptions?.fr?.value || entity.descriptions?.en?.value || candidate.description || "";
    const description = await translateFrench(rawDescription);
    return {
      id:candidate.id, label:entity.labels?.fr?.value || entity.labels?.en?.value || candidate.label,
      description, foundationYear:year("P571"), birthYear:year("P569"), deathYear:year("P570"),
      founders:labelFor("P112"), headquarters:labelFor("P159"), country:labelFor("P17"),
      birthPlace:labelFor("P19"), nationality:labelFor("P27"), occupation:labelFor("P106"), industry:labelFor("P452"),
      website:safeHttp(website),
      imageFile:typeof imageFile === "string" ? imageFile : "",
      imageUrl:typeof imageFile === "string" ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(imageFile)}?width=2000` : "",
      exactNameMatch:normalizedName(candidate.label) === wanted,
      social:{
        x:typeof claim("P2002")==="string"?`https://x.com/${encodeURIComponent(claim("P2002"))}`:"",
        instagram:typeof claim("P2003")==="string"?`https://www.instagram.com/${encodeURIComponent(claim("P2003"))}/`:"",
        facebook:typeof claim("P2013")==="string"?`https://www.facebook.com/${encodeURIComponent(claim("P2013"))}`:"",
        youtube:typeof claim("P2397")==="string"?`https://www.youtube.com/channel/${encodeURIComponent(claim("P2397"))}`:""
      },
      imagePage:typeof imageFile === "string" ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(imageFile.replace(/ /g,"_"))}` : "",
      wikiUrl:entity.sitelinks?.frwiki?.url || entity.sitelinks?.enwiki?.url || "",
      url:`https://www.wikidata.org/wiki/${candidate.id}`
    };
  }

  // Les photos de studio et d'auteur proviennent d'abord de Wikidata/Wikimedia Commons.
  // La recherche Commons n'est acceptée que si le nom de la personne ou du studio
  // apparaît dans le nom du fichier afin de réduire les risques de mauvaise attribution.
  function normalizedName(value) { return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(); }
  async function commonsImageSearch(query, kind) {
    const terms = String(query || "").trim();
    if (!terms) return null;
    const qualifier = kind === "studio" ? "animation studio" : "manga artist portrait";
    const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${terms} ${qualifier}`)}&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=2000&format=json&origin=*`;
    try {
      const response = await fetch(endpoint, { headers:{ Accept:"application/json" } });
      if (!response.ok) return null;
      const payload = await response.json();
      const pages = Object.values(payload?.query?.pages || {});
      const target = normalizedName(terms);
      const parts = target.split(" ").filter(word => word.length > 2);
      const candidate = pages.map(page => ({ page, title:normalizedName(page.title || "") }))
        .filter(entry => parts.length && parts.every(part => entry.title.includes(part)))
        .sort((a,b) => a.title.length-b.title.length)[0]?.page;
      const info = candidate?.imageinfo?.[0];
      if (!info?.url && !info?.thumburl) return null;
      return { url:info.url || info.thumburl, page:info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g,"_"))}`, source:"Wikimedia Commons" };
    } catch (_) { return null; }
  }
  async function wikipediaImageSearch(query, kind) {
    const terms=String(query||"").trim();
    if(!terms)return null;
    const stopWords=new Set(["the","and","of","for","with","from","season","part","cour","anime","manga","movie","film","guide","volume","edition","book","2026","2027","2028","studio","artist"]);
    const words=normalizedName(terms).split(" ").filter(word=>word.length>2&&!stopWords.has(word));
    const variants=kind==="studio"?[`${terms} animation studio`,terms]:kind==="person"?[`${terms} mangaka`,`${terms} manga artist`,terms]:[terms,`${terms} anime manga`];
    try{
      for(const searchText of variants){
        const endpoint=`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(searchText)}&gsrnamespace=0&gsrlimit=10&prop=pageimages|info&piprop=original&inprop=url&format=json&origin=*`;
        const response=await fetch(endpoint,{headers:{Accept:"application/json"}});
        if(!response.ok)continue;
        const payload=await response.json();
        const pages=Object.values(payload?.query?.pages||{}).filter(page=>safeHttp(page.original?.source));
        const ranked=pages.map(page=>{
          const title=normalizedName(page.title||"");
          const hits=words.filter(word=>title.includes(word)).length;
          return {page,score:words.length?hits/words.length:0};
        }).sort((a,b)=>b.score-a.score);
        const minimum=words.length<=1?1:0.5;
        const match=ranked.find(entry=>entry.score>=minimum);
        if(match){
          const page=match.page;
          return {url:page.original.source,page:page.fullurl||`https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g,"_"))}`,source:"Wikipedia"};
        }
      }
    }catch(_){return null;}
    return null;
  }
  async function profilePhoto(query, kind, wikidata, preferred = "", preferredPage = "") {
    const alternate = async () => {
      if (wikidata?.exactNameMatch && safeHttp(wikidata?.imageUrl)) return {url:wikidata.imageUrl,source:"Wikimedia Commons",page:wikidata.imagePage};
      return await commonsImageSearch(query,kind) || await wikipediaImageSearch(query,kind);
    };
    const found=await alternate();
    if (found?.url) return { ...found, fallbackUrl:safeHttp(preferred), fallbackPage:safeHttp(preferredPage), fallbackSource:safeHttp(preferred) ? "AniList" : "" };
    if (safeHttp(preferred)) return {url:preferred,source:"AniList",page:safeHttp(preferredPage),fallbackUrl:""};
    return null;
  }
  function socialLinks(data) {
    const social=data?.social||{};
    const items=[["X",social.x],["Instagram",social.instagram],["Facebook",social.facebook],["YouTube",social.youtube]]
      .filter(([,url])=>safeHttp(url));
    return items.length?`<div class="v10-social-links" aria-label="Réseaux sociaux référencés">${items.map(([label,url])=>`<a class="quiet-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`).join("")}</div>`:"";
  }
  function wikidataInfoCard(data, heading="Informations complémentaires") {
    if (!data) return "";
    const rows = [
      data.foundationYear ? ["Année de création",data.foundationYear] : null,
      data.founders ? ["Fondateur(s)",data.founders] : null,
      data.headquarters ? ["Siège",data.headquarters] : null,
      data.country ? ["Pays",data.country] : null,
      data.birthPlace ? ["Lieu de naissance",data.birthPlace] : null,
      data.nationality ? ["Nationalité",data.nationality] : null,
      data.occupation ? ["Profession",data.occupation] : null,
      data.industry ? ["Secteur",data.industry] : null
    ].filter(Boolean);
    if (!rows.length && !data.description) return "";
    return `<section class="v10-section"><h2>${esc(heading)} · Wikidata</h2>${data.description?`<p>${esc(data.description)}</p>`:""}${rows.map(([label,value])=>`<p><strong>${esc(label)} :</strong> ${esc(value)}</p>`).join("")}${data.website?`<p><a class="quiet-link" href="${esc(data.website)}" target="_blank" rel="noopener noreferrer">Site officiel référencé ↗</a></p>`:""}${socialLinks(data)}${data.wikiUrl?`<p><a class="quiet-link" href="${esc(safeHttp(data.wikiUrl))}" target="_blank" rel="noopener">Consulter l'article Wikipédia ↗</a></p>`:""}<p class="source-note"><a href="${esc(data.url)}" target="_blank" rel="noopener">Vérifier cette fiche Wikidata ↗</a>. La correspondance est proposée par recherche de nom ; vérifie l'identité avant de retenir les détails.</p></section>`;
  }
  function pageHost() {
    const host = $("v10-page");
    if (host) host.innerHTML = `<div class="v10-empty">Chargement des informations…</div>`;
    return host;
  }
  function errorPage(host, error, retry) {
    if (!host) return;
    host.innerHTML = `<section class="v10-section"><h2>Informations momentanément indisponibles</h2><p class="muted">Cela ne signifie pas forcément que ta connexion est coupée. La source de données peut être temporairement indisponible, ou cette œuvre ne possède pas encore tous les renseignements demandés.</p><p class="source-note">Détail technique : ${esc(error?.message || "réponse indisponible")}</p>${retry ? `<button type="button" class="btn" id="v10-retry">Réessayer</button>` : ""} <a class="quiet-link" href="index.html">Retour à l'accueil</a></section>`;
    if (retry) $("v10-retry")?.addEventListener("click", retry);
  }
  function hero(media, eyebrow, subtitle = "") {
    const title = titleOf(media);
    return `<section class="v10-hero"><img src="${esc(imageUrl(media?.coverImage?.extraLarge || media?.coverImage?.large))}" alt="Affiche de ${esc(title)}" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1><div class="v10-meta"><span>${esc(frenchFormat(media?.format))}</span><span>${esc(frenchStatus(media?.status))}</span>${media?.season ? `<span>${esc(frenchSeason(media.season))} ${esc(media.seasonYear || "")}</span>` : ""}</div><p class="muted">${esc(subtitle || `Dossier MAGLABARI · ${media?.startDate?.year || "date inconnue"}`)}</p><p class="source-note">Informations principales : AniList. Les données non répertoriées sont signalées comme indisponibles.</p></div></section>`;
  }
  function empty(text) { return `<div class="v10-empty">${esc(text)}</div>`; }
  function staffHref(id, title = WORK_TITLE) { return `auteur.html?workid=${encodeURIComponent(WORK_ID || "")}&worktype=${TYPE === "MANGA" ? "manga" : "anime"}&worktitle=${encodeURIComponent(title)}&staffid=${Number(id)}`; }
  function studioHref(id, title = WORK_TITLE) { return `studio.html?workid=${encodeURIComponent(WORK_ID || "")}&worktype=${TYPE === "MANGA" ? "manga" : "anime"}&worktitle=${encodeURIComponent(title)}&studioid=${Number(id)}`; }
  function staffCards(edges) {
    return (edges || []).filter(edge => edge?.node?.name?.full).map(edge => `<article class="v10-staff-card"><img src="${esc(imageUrl(edge.node.image?.large || edge.node.image?.medium))}" alt="Portrait de ${esc(edge.node.name.full)}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div><h3>${esc(edge.node.name.full)}</h3><p>${esc(edge.role || "Rôle non précisé")}</p><a class="quiet-link" href="${staffHref(edge.node.id)}">Voir le dossier de l'auteur ↗</a></div></article>`).join("");
  }
  function sourceNote(text) { return `<p class="source-note">${text}</p>`; }

  async function getThemes(malId) {
    if (!malId) return { openings:[], endings:[], unavailable:true };
    const result = await tenrai(`/anime/${Number(malId)}/themes`);
    return { openings:Array.isArray(result?.data?.openings) ? result.data.openings : [], endings:Array.isArray(result?.data?.endings) ? result.data.endings : [] };
  }
  function trackList(items, label) {
    return items.length ? `<ol>${items.map(track => `<li>${esc(track)}</li>`).join("")}</ol>` : empty(`Aucun ${label} répertorié par la source.`);
  }
  async function seasonsPage() {
    const host = pageHost(); if (!host) return;
    try {
      const media = await getWork();
      const title = titleOf(media);
      const related = (media.relations?.edges || []).filter(edge => edge.node?.type === "ANIME" && ["PREQUEL","SEQUEL","PARENT","SIDE_STORY","ALTERNATIVE"].includes(edge.relationType));
      const parts = [{ media, label:"Fiche sélectionnée" }, ...related.map(edge => ({ media:edge.node, label:({ PREQUEL:"Préquelle", SEQUEL:"Suite", PARENT:"Œuvre parente", SIDE_STORY:"Histoire parallèle", ALTERNATIVE:"Version alternative" })[edge.relationType] || "Œuvre liée" }))];
      parts.sort((a,b) => (a.media.startDate?.year || 9999) - (b.media.startDate?.year || 9999) || (a.media.startDate?.month || 13) - (b.media.startDate?.month || 13));
      const characterCards = (media.characters?.edges || []).slice(0,18).map(edge => `<article class="v10-card"><img src="${esc(imageUrl(edge.node.image?.large || edge.node.image?.medium))}" alt="${esc(edge.node.name.full)}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div class="v10-card-copy"><h3>${esc(edge.node.name.full)}</h3><small>${esc(edge.role || "Rôle non précisé")}</small></div></article>`).join("");
      const seasonPanel = (part,index) => {
        const m=part.media; const count=Number(m.episodes)||0; const launch=m.startDate?.year?`${monthName(m.startDate.month)} ${m.startDate.year}`:"Date non annoncée";
        const episodeUrl=`episodes.html?workid=${Number(m.id)}&worktype=anime&worktitle=${encodeURIComponent(titleOf(m))}&episode=1`;
        return `<article class="v10-season-selected"><img src="${esc(imageUrl(m.bannerImage||m.coverImage?.extraLarge||m.coverImage?.large))}" alt="Visuel de ${esc(titleOf(m))}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div><small class="eyebrow">${esc(part.label)} · ${index+1} / ${parts.length}</small><h3>${esc(titleOf(m))}</h3><p>${esc(m.description?m.description.replace(/<[^>]*>/g," ").slice(0,420):"Résumé non renseigné par la source.")}</p><div class="v10-meta"><span>${esc(frenchFormat(m.format))}</span><span>${esc(frenchStatus(m.status))}</span><span>${count||"Nombre inconnu"} épisode(s)</span></div><p><strong>Début :</strong> ${esc(launch)} · <strong>Fin :</strong> ${esc(dateText(m.endDate))}</p><label class="v10-season-episode-label" for="v10-season-episode">Choisir un épisode</label><div class="v10-season-actions"><input id="v10-season-episode" type="number" min="1" max="${count||9999}" value="1" inputmode="numeric"><a class="announcement-open" id="v10-season-episode-link" href="${episodeUrl}">Consulter cet épisode</a><a class="quiet-link" href="${episodeUrl.replace("&episode=1","")}">Voir tous les épisodes et classements</a></div><p class="source-note">Les liens ouvrent les données d'épisodes disponibles pour cette partie. Les saisons/parties sont celles reliées par AniList, et peuvent ne pas représenter l'intégralité de la diffusion.</p></div></article>`;
      };
      host.innerHTML = `${hero(media,"SAISONS & PARTIES","Sélectionne une saison ou une partie pour consulter ses données disponibles.")}
        <section class="v10-section"><h2>Choisir une saison / partie</h2><label class="v10-season-episode-label" for="v10-season-select">Sélection de la saison</label><select id="v10-season-select" class="v10-season-select">${parts.map((part,index)=>`<option value="${index}">${esc(part.label)} · ${index+1} — ${esc(titleOf(part.media))}</option>`).join("")}</select><div id="v10-season-selected">${seasonPanel(parts[0],0)}</div></section>
        <section class="v10-section"><h2>Toutes les saisons et parties répertoriées</h2><div class="v10-grid">${parts.map((part,index) => `<article class="v10-card"><img src="${esc(imageUrl(part.media.coverImage?.extraLarge || part.media.coverImage?.large))}" alt="Affiche de ${esc(titleOf(part.media))}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div class="v10-card-copy"><small>${esc(part.label)} · ${index+1}</small><h3>${esc(titleOf(part.media))}</h3><p>${esc(frenchFormat(part.media.format))} · ${Number(part.media.episodes) || "Nombre d'épisodes non communiqué"} épisode(s)</p><p>Sortie : ${esc(part.media.startDate?.year ? `${monthName(part.media.startDate.month)} ${part.media.startDate.year}` : "non annoncée")}</p><p>Fin : ${esc(dateText(part.media.endDate))}</p><span class="v10-chip">${esc(frenchStatus(part.media.status))}</span><button type="button" class="announcement-open" data-select-season="${index}">Choisir cette saison</button></div></article>`).join("") || empty("Aucune saison liée n'a été répertoriée dans cette fiche.")}</div></section>
        <section class="v10-section"><h2>Délais entre les sorties connues</h2><p>Les dates ci-dessous permettent de calculer l'intervalle entre les sorties des différentes parties. Elles ne permettent pas de connaître exactement le temps de production en studio.</p><div class="v10-table-wrap"><table class="v10-table"><thead><tr><th>Partie</th><th>Première diffusion / sortie</th><th>Intervalle depuis la précédente</th></tr></thead><tbody>${parts.map((part,index) => { const d=part.media.startDate; const prev=parts[index-1]?.media.startDate; const gap=d?.year && prev?.year ? `${Math.max(0,Math.round(((d.year-prev.year)*12+(d.month||1)-(prev.month||1)) ))} mois` : "Non calculable"; return `<tr><td>${esc(titleOf(part.media))}</td><td>${esc(d?.year ? `${monthName(d.month)} ${d.year}` : "Non communiquée")}</td><td>${esc(index ? gap : "Première entrée")}</td></tr>`; }).join("")}</tbody></table></div></section>
        <section class="v10-section"><h2>Opening & Ending par partie</h2><div id="v10-season-themes">${empty("Chargement des thèmes musicaux…")}</div></section>
        <section class="v10-section"><h2>Personnages associés à cette œuvre</h2><p class="muted">La source fournit une liste de personnages associés à la fiche globale. Elle ne permet pas toujours de confirmer leur présence dans chaque épisode ni leur première apparition exacte.</p><div class="v10-grid">${characterCards || empty("Aucun personnage lié n'est fourni pour le moment.")}</div></section>
        <section class="v10-section"><h2>Équipe et informations de production</h2><p><strong>Studio principal :</strong> ${(media.studios?.edges || []).map(e=>esc(e.node.name)).join(", ") || "Non renseigné"}</p><p><strong>Nombre de saisons / parties :</strong> ${parts.length} entrée(s) liée(s) répertoriée(s), ce nombre peut être incomplet.</p><p><strong>Créateurs / équipe :</strong> consulte les pages dédiées au studio et à l'auteur depuis la fiche de l'œuvre.</p></section>`;
      const seasonSelect = $("v10-season-select");
      const selectedHost = $("v10-season-selected");
      const updateSeason = (rawIndex) => {
        const index=Math.min(parts.length-1,Math.max(0,Number(rawIndex)||0));
        if(selectedHost) selectedHost.innerHTML=seasonPanel(parts[index],index);
      };
      seasonSelect?.addEventListener("change",()=>updateSeason(seasonSelect.value));
      host.querySelectorAll("[data-select-season]").forEach(button=>button.addEventListener("click",()=>{
        if(seasonSelect){seasonSelect.value=button.dataset.selectSeason;updateSeason(seasonSelect.value);}
        selectedHost?.scrollIntoView({behavior:"smooth",block:"start"});
      }));
      selectedHost?.addEventListener("input",event=>{
        if(event.target.id!=="v10-season-episode")return;
        const part=parts[Math.min(parts.length-1,Math.max(0,Number(seasonSelect?.value)||0))];
        const number=Math.max(1,Number(event.target.value)||1);
        const link=$("v10-season-episode-link");
        if(link){const m=part.media;link.href=`episodes.html?workid=${Number(m.id)}&worktype=anime&worktitle=${encodeURIComponent(titleOf(m))}&episode=${number}`;}
      });
      const themeHost = $("v10-season-themes");
      const themeResults = await Promise.all(parts.slice(0,8).map(async part => {
        try { const data=await getThemes(part.media.idMal); return { title:titleOf(part.media), data }; }
        catch (_) { return { title:titleOf(part.media), data:{ openings:[],endings:[],unavailable:true } }; }
      }));
      themeHost.innerHTML = themeResults.map(entry => `<article class="theme-panel"><h3>${esc(entry.title)}</h3><div class="theme-columns"><div><strong>Opening (${entry.data.openings.length})</strong>${trackList(entry.data.openings,"opening")}</div><div><strong>Ending (${entry.data.endings.length})</strong>${trackList(entry.data.endings,"ending")}</div></div>${entry.data.unavailable ? `<small class="muted">Identifiant de catalogue absent ou service indisponible.</small>` : ""}</article>`).join("");
    } catch (error) { errorPage(host,error,seasonsPage); }
  }

  function episodeImage(item) {
    return item?.images?.webp?.image_url || item?.images?.jpg?.image_url || item?.image?.large || item?.image_url || item?.images?.jpg?.small_image_url || "";
  }
  function episodeDate(item) {
    const raw = item?.aired || item?.air_date || item?.aired_at || item?.release_date;
    const value = typeof raw === "object" && raw ? (raw.from || raw.string || raw.date || raw.to) : raw;
    if (!value) return "Date non communiquée";
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString("fr-FR", { day:"2-digit",month:"long",year:"numeric",timeZone:"UTC" });
  }
  async function allEpisodes(malId) {
    const first = await tenrai(`/anime/${Number(malId)}/episodes?page=1`);
    const out = Array.isArray(first?.data) ? [...first.data] : [];
    const pagination = first?.pagination || {};
    const lastPage = Math.min(Math.max(1, Number(pagination.last_visible_page) || 1), 60);
    // Tenrai limite les requêtes publiques : on charge les pages suivantes par lots de quatre.
    for (let start = 2; start <= lastPage; start += 4) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      const pages = Array.from({ length: Math.min(4, lastPage - start + 1) }, (_, i) => start + i);
      const results = await Promise.allSettled(pages.map(page => tenrai(`/anime/${Number(malId)}/episodes?page=${page}`)));
      results.forEach(result => {
        if (result.status === "fulfilled" && Array.isArray(result.value?.data)) out.push(...result.value.data);
      });
    }
    return out;
  }
  async function episodeDetail(malId, item) {
    const id = Number(item?.mal_id || item?.id || 0);
    if (!id) return null;
    try { const result=await tenrai(`/anime/${Number(malId)}/episodes/${id}?include=characters,staff`); return result?.data || result; }
    catch (_) { return null; }
  }
  function renderEpisodeRows(entries, workCover) {
    if (!entries.length) return empty("Aucun épisode ne correspond à ce classement.");
    return `<div class="v10-grid">${entries.map((ep,index) => {
      const epNum = ep.mal_id || ep.episode || ep.number || index+1;
      const epTitle = ep.title || ep.title_romanji || ep.title_japanese || `Épisode ${epNum}`;
      const score = Number(ep.score || ep.rating || 0);
      const description = ep.synopsis || ep.description || "Résumé non fourni par la source.";
      return `<article class="v10-episode-card" data-episode-number="${esc(epNum)}"><img src="${esc(imageUrl(episodeImage(ep) || workCover))}" alt="Illustration de ${esc(epTitle)}" loading="lazy" onerror="this.onerror=null;this.src='${esc(imageUrl(workCover))}'"><div><small class="v10-rank-position">Position dans la liste : ${index+1}</small><h3>${esc(String(epNum).startsWith("Episode")?epNum:`Épisode ${epNum} · ${epTitle}`)}</h3><p class="muted">${esc(episodeDate(ep))}</p><p>${esc(description.slice(0,260))}${description.length>260?"…":""}</p><p>${score ? `<span class="v10-rating">★ ${score.toFixed(2)}/10</span>` : `<span class="muted">Note non disponible</span>`} ${ep.filler ? "· Épisode hors-série" : ""} ${ep.recap ? "· Récapitulatif" : ""}</p><button type="button" class="translate-toggle" data-episode-translate="${esc(epNum)}">Traduire le résumé</button> <button type="button" class="translate-toggle" data-episode-detail="${esc(epNum)}">Personnages & équipe</button><p class="source-note" data-episode-extra="${esc(epNum)}" hidden></p></div></article>`;
    }).join("")}</div>`;
  }
  async function episodesPage() {
    const host=pageHost(); if(!host)return;
    try {
      const media=await getWork();
      const heroHtml=hero(media,"ÉPISODES & CLASSEMENTS","Classement trié d'après les notes disponibles dans la source. Les notes sont celles des utilisateurs du catalogue, pas des notes éditoriales MAGLABARI.");
      host.innerHTML=`${heroHtml}<section class="v10-section"><div class="section-heading"><div><h2>Explorer les épisodes</h2><p class="muted">${Number(media.episodes)||"Nombre non précisé"} épisode(s) annoncé(s) · ${media.startDate?.year||"Date non annoncée"}</p></div></div><div id="v10-episode-content">${empty("Chargement du catalogue d'épisodes…")}</div></section>`;
      if(!media.idMal){ $("v10-episode-content").innerHTML=empty("Cette fiche ne possède pas d'identifiant MyAnimeList relié. Le nombre total d'épisodes peut être affiché par AniList, mais les titres et notes détaillés ne sont pas disponibles par cette source."); return; }
      const episodes=await allEpisodes(media.idMal);
      const content=$("v10-episode-content");
      if(!episodes.length){ content.innerHTML=empty("La source n'a pas renvoyé de liste d'épisodes pour cette œuvre."); return; }
      const chronological=[...episodes].sort((a,b)=>Number(a.mal_id||a.episode||0)-Number(b.mal_id||b.episode||0));
      const rated=episodes.filter(e=>Number(e.score||e.rating)>0);
      const best=[...rated].sort((a,b)=>Number(b.score||b.rating)-Number(a.score||a.rating));
      const worst=[...rated].sort((a,b)=>Number(a.score||a.rating)-Number(b.score||b.rating));
      content.innerHTML=`<p class="source-note">Classements basés sur les notes référencées par Tenrai / MyAnimeList. Le nombre d'avis peut varier et les épisodes sans note sont absents des classements. Le chargement est limité à 60 pages pour préserver les performances sur téléphone.</p><div class="v10-rank-tabs" role="tablist"><button type="button" class="active" data-rank="all">Ordre chronologique (${chronological.length})</button><button type="button" data-rank="best">Meilleurs épisodes (${best.length})</button><button type="button" data-rank="worst">Moins bien notés (${worst.length})</button></div><div id="v10-episode-list">${renderEpisodeRows(chronological,media.coverImage?.large)}</div><p class="source-note">Si un titre, une date ou une note manque, le service de données ne l'a pas fourni. Les personnages liés à chaque épisode ne seront affichés que lorsqu'un endpoint les retourne.</p>`;
      content.querySelectorAll("[data-rank]").forEach(button=>button.addEventListener("click",()=>{
        content.querySelectorAll("[data-rank]").forEach(b=>b.classList.toggle("active",b===button));
        const selected=button.dataset.rank==="best"?best:button.dataset.rank==="worst"?worst:chronological;
        $("v10-episode-list").innerHTML=renderEpisodeRows(selected,media.coverImage?.large);
      }));
      content.addEventListener("click",async(event)=>{
        const translateButton=event.target.closest("[data-episode-translate]");
        if(translateButton){
          const n=String(translateButton.dataset.episodeTranslate); const item=episodes.find(ep=>String(ep.mal_id||ep.episode||ep.number)===n); if(!item)return;
          const target=translateButton.parentElement.querySelector("p:nth-of-type(2)"); if(!target)return;
          translateButton.disabled=true; translateButton.textContent="Traduction…";
          const original=item.synopsis||item.description||"Résumé non fourni par la source."; target.textContent=await translateFrench(original);
          translateButton.disabled=false; translateButton.textContent="Traduction française affichée";
        }
        const detailButton=event.target.closest("[data-episode-detail]");
        if(detailButton){
          const n=String(detailButton.dataset.episodeDetail); const item=episodes.find(ep=>String(ep.mal_id||ep.episode||ep.number)===n); if(!item)return;
          const target=detailButton.parentElement.querySelector("[data-episode-extra]"); if(!target)return;
          detailButton.disabled=true; detailButton.textContent="Chargement…";
          const detail=await episodeDetail(media.idMal,item); const characters=detail?.characters || detail?.character || []; const staff=detail?.staff || [];
          const names=(Array.isArray(characters)?characters:[]).map(c=>c?.character?.name||c?.name).filter(Boolean);
          const staffNames=(Array.isArray(staff)?staff:[]).map(s=>s?.person?.name||s?.name).filter(Boolean);
          target.hidden=false; target.textContent=`Personnages référencés : ${names.join(", ")||"Non documentés pour cet épisode."} · Équipe : ${staffNames.join(", ")||"Non documentée."}`;
          detailButton.disabled=false; detailButton.textContent="Informations chargées";
        }
      });
      const requestedEpisode=Number(params.get("episode")||0);
      if(requestedEpisode){
        const target=content.querySelector(`[data-episode-number="${requestedEpisode}"]`);
        if(target){target.classList.add("is-selected");setTimeout(()=>target.scrollIntoView({behavior:"smooth",block:"center"}),250);}
      }
    }catch(error){errorPage(host,error,episodesPage);}
  }

  async function studioPage() {
    const host=pageHost(); if(!host)return;
    try {
      const studioId=Number(params.get("studioid")||0);
      if(studioId){
        const data=await gql(STUDIO_QUERY,{id:studioId}); const s=data?.Studio;
        if(!s)throw new Error("Studio introuvable dans AniList.");
        const works=s.media?.nodes||[];
        const wikidata=await wikidataLookup(s.name,"studio").catch(()=>null);
        const photo=await profilePhoto(s.name,"studio",wikidata);
        const bannerWork=works.find(work=>work.coverImage?.extraLarge||work.coverImage?.large);
        const bannerUrl=bannerWork?.coverImage?.extraLarge||bannerWork?.coverImage?.large||"";
        const studioBanner=bannerUrl?`<div class="studio-profile-banner"><img src="${esc(imageUrl(bannerUrl))}" alt="Illustration d'une œuvre produite par ${esc(s.name)}" loading="eager"><span>Œuvre associée · ${esc(bannerWork.title?.english||bannerWork.title?.romaji||"Production du studio")}</span></div>`:"";
        const photoHtml=`<div>${photo?.url?`<img class="v10-profile-photo" src="${esc(imageUrl(photo.url))}" alt="Logo ou visuel de ${esc(s.name)}" data-fallback="${esc(imageUrl(photo.fallbackUrl))}" loading="eager" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><small class="image-credit">Logo / visuel : ${esc(photo.source)}${photo.page?` · <a href="${esc(safeHttp(photo.page))}" target="_blank" rel="noopener noreferrer">Source de l'image ↗</a>`:""}</small>`:`<img class="v10-profile-photo" src="no-image.svg" alt="Logo du studio non disponible"><small class="image-credit">Aucun logo ou visuel de studio vérifié n'a été trouvé.</small>`}</div>`;
        host.innerHTML=`${studioBanner}<section class="v10-hero studio-profile-hero">${photoHtml}<div><p class="eyebrow">FICHE STUDIO</p><h1>${esc(s.name)}</h1><p class="muted">${s.isAnimationStudio?"Studio d'animation":"Studio / société de production"}</p><div class="v10-meta"><span>${Number(s.favourites||0).toLocaleString("fr-FR")} favoris AniList</span></div>${s.siteUrl?`<a class="btn" href="${esc(safeHttp(s.siteUrl))}" target="_blank" rel="noopener">Profil AniList ↗</a>`:""}${wikidata?.website?` <a class="quiet-link" href="${esc(wikidata.website)}" target="_blank" rel="noopener noreferrer">Site officiel référencé ↗</a>`:""}${socialLinks(wikidata)}</div></section><section class="v10-section"><h2>Œuvres associées</h2><div class="v10-grid">${works.map(w=>`<a class="v10-card" href="fiche.html?type=${w.type==="MANGA"?"manga":"anime"}&id=al-${Number(w.id)}"><img src="${esc(imageUrl(w.coverImage?.large))}" alt="${esc(w.title?.english||w.title?.romaji||"Œuvre")}" loading="lazy"><div class="v10-card-copy"><h3>${esc(w.title?.english||w.title?.romaji||"Œuvre")}</h3><small>${esc(frenchFormat(w.format))} · ${esc(w.startDate?.year||"Date inconnue")}</small></div></a>`).join("")||empty("Aucune œuvre associée n'est disponible.")}</div></section>`;
        host.insertAdjacentHTML("beforeend",wikidataInfoCard(wikidata,"Historique et identité du studio"));
        return;
      }
      const media=await getWork(); const studios=media.studios?.edges||[];
      const studioDetails=await Promise.all(studios.map(async edge=>{
        const extra=await wikidataLookup(edge.node.name,"studio").catch(()=>null);
        const photo=await profilePhoto(edge.node.name,"studio",extra);
        return {edge,extra,photo};
      }));
      host.innerHTML=`${hero(media,"STUDIOS DE PRODUCTION","Dossier dédié aux studios associés à cette œuvre.")}<section class="v10-section"><h2>Studios identifiés</h2><div class="v10-grid">${studioDetails.map(({edge,photo})=>`<article class="v10-card studio-directory-card"><img src="${esc(imageUrl(photo?.url))}" alt="Photo ou visuel du studio ${esc(edge.node.name)}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div class="v10-card-copy"><small>${edge.isMain?"Studio principal":"Studio associé"}</small><h3>${esc(edge.node.name)}</h3><p>${edge.node.isAnimationStudio?"Studio d'animation":"Société de production / studio"}</p>${photo?.page?`<small class="image-credit"><a href="${esc(safeHttp(photo.page))}" target="_blank" rel="noopener noreferrer">Source de l'image ↗</a></small>`:""}<a class="announcement-open" href="${studioHref(edge.node.id,titleOf(media))}">Voir la fiche complète</a></div></article>`).join("")||empty("Aucun studio n'est renseigné par AniList pour cette œuvre.")}</div></section><section class="v10-section"><h2>À propos des données de production</h2><p>La date de fondation, la ville, les dirigeants et l'équipe complète ne sont pas systématiquement exposés par les bases publiques. MAGLABARI ne remplit pas ces champs par supposition.</p></section>`;
      studioDetails.forEach(({extra})=>{if(extra)host.insertAdjacentHTML("beforeend",wikidataInfoCard(extra,"Historique d'un studio associé"));});
    }catch(error){errorPage(host,error,studioPage);}
  }
  async function authorPage() {
    const host=pageHost(); if(!host)return;
    try {
      const staffId=Number(params.get("staffid")||0);
      if(staffId){
        const data=await gql(STAFF_QUERY,{id:staffId}); const person=data?.Staff;
        if(!person)throw new Error("Auteur ou membre de l'équipe introuvable.");
        const wikidata=await wikidataLookup(person.name.full,"person").catch(()=>null);
        const authorPhoto=await profilePhoto(person.name.full,"person",wikidata,person.image?.large||person.image?.medium||"",person.siteUrl||"");
        const deathYear=person.dateOfDeath?.year || wikidata?.deathYear || null;
        const death=deathYear?`Décédé(e) en ${deathYear}`:"Statut de vie non confirmé par les sources consultées";
        const birthYear=person.dateOfBirth?.year || wikidata?.birthYear || null;
        const roles=await translateFrench((person.primaryOccupations||[]).join(" · ")||"Profession non documentée");
        const activeYears=Array.isArray(person.yearsActive)&&person.yearsActive.length?person.yearsActive.filter(Boolean).join("–"):"Période d’activité non renseignée";
        const works=person.staffMedia?.edges||[];
        const description=await translateFrench(person.description||"");
        host.innerHTML=`<section class="v10-hero author-profile-hero"><div>${authorPhoto?.url?`<img class="v10-profile-photo" src="${esc(imageUrl(authorPhoto.url))}" alt="Portrait de ${esc(person.name.full)}" data-fallback="${esc(imageUrl(authorPhoto.fallbackUrl))}" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'">`:`<img class="v10-profile-photo" src="no-image.svg" alt="Portrait non disponible">`}${authorPhoto?.page?`<small class="image-credit">Portrait : ${esc(authorPhoto.source)} · <a href="${esc(safeHttp(authorPhoto.page))}" target="_blank" rel="noopener noreferrer">Source de l'image ↗</a></small>`:""}</div><div><p class="eyebrow">DOSSIER AUTEUR / ARTISTE</p><h1>${esc(person.name.full)}</h1><p class="muted">${esc(roles)}</p><div class="v10-meta"><span>Naissance : ${esc(birthYear || dateText(person.dateOfBirth))}</span><span>${esc(death)}</span><span>Activité : ${esc(activeYears)}</span></div><p>${esc(description||"Aucune biographie détaillée n'est disponible dans la base consultée.")}</p>${person.homeTown?`<p><strong>Ville d'origine :</strong> ${esc(person.homeTown)}</p>`:""}${person.siteUrl?`<a class="btn" href="${esc(safeHttp(person.siteUrl))}" target="_blank" rel="noopener noreferrer">Profil AniList ↗</a>`:""} ${wikidata?.url?`<a class="quiet-link" href="${esc(wikidata.url)}" target="_blank" rel="noopener noreferrer">Vérifier Wikidata ↗</a>`:""}${socialLinks(wikidata)}</div></section><section class="v10-section"><h2>Œuvres et participations</h2><div class="v10-grid">${works.map(edge=>{const w=edge.node;return `<a class="v10-card" href="fiche.html?type=${w.type==="MANGA"?"manga":"anime"}&id=al-${Number(w.id)}"><img src="${esc(imageUrl(w.coverImage?.large))}" alt="${esc(w.title?.english||w.title?.romaji||"Œuvre")}" loading="lazy"><div class="v10-card-copy"><h3>${esc(w.title?.english||w.title?.romaji||"Œuvre")}</h3><p>${esc(edge.staffRole||"Rôle non précisé")}</p></div></a>`;}).join("")||empty("Aucune autre œuvre associée n'a été répertoriée.")}</div></section><p class="source-note">La date de décès n'est affichée que lorsqu'elle est renseignée par AniList. Une date absente ne signifie pas que la personne est vivante.</p>`;
        if(wikidata?.description || wikidata?.birthYear || wikidata?.deathYear || wikidata?.birthPlace || wikidata?.nationality || wikidata?.occupation) host.insertAdjacentHTML("beforeend", `<section class="v10-section"><h2>Informations biographiques complémentaires · Wikidata</h2>${wikidata.description?`<p>${esc(await translateFrench(wikidata.description))}</p>`:""}${wikidata.birthYear?`<p><strong>Naissance :</strong> ${wikidata.birthYear}</p>`:""}${wikidata.deathYear?`<p><strong>Décès :</strong> ${wikidata.deathYear}</p>`:""}${wikidata.birthPlace?`<p><strong>Lieu de naissance :</strong> ${esc(wikidata.birthPlace)}</p>`:""}${wikidata.nationality?`<p><strong>Nationalité référencée :</strong> ${esc(wikidata.nationality)}</p>`:""}${wikidata.occupation?`<p><strong>Profession référencée :</strong> ${esc(wikidata.occupation)}</p>`:""}${wikidata.wikiUrl?`<p><a class="quiet-link" href="${esc(safeHttp(wikidata.wikiUrl))}" target="_blank" rel="noopener">Lire l'article Wikipédia ↗</a></p>`:""}<p class="source-note">Les dates sont affichées uniquement lorsqu'elles sont présentes dans la fiche Wikidata correspondante. <a href="${esc(wikidata.url)}" target="_blank" rel="noopener">Consulter la source ↗</a></p></section>`);
        return;
      }
      const media=await getWork();
      const staff=(media.staff?.edges||[]).filter(edge=>/author|writer|story|original|manga|creator|screenplay|series composition|composition|artist|art/i.test(edge.role||""));
      const authors=TYPE==="MANGA"?staff:staff.filter(edge=>/original|author|manga|creator|story/i.test(edge.role||""));
      host.innerHTML=`${hero(media,"AUTEURS & CRÉATEURS","Dossiers individuels des auteurs ou créateurs explicitement associés à cette fiche.")}<section class="v10-section"><h2>Auteurs / créateurs identifiés</h2><div class="v10-grid">${authors.map(edge=>`<article class="v10-staff-card"><img data-author-photo="${Number(edge.node.id)}" src="${esc(imageUrl(edge.node.image?.large||edge.node.image?.medium))}" data-fallback="no-image.svg" alt="Portrait de ${esc(edge.node.name.full)}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div><h3>${esc(edge.node.name.full)}</h3><p>${esc(edge.role||"Rôle non précisé")}</p><a class="announcement-open" href="${staffHref(edge.node.id,titleOf(media))}">Voir la page de l'auteur</a></div></article>`).join("")||empty(TYPE==="MANGA"?"Aucun auteur n'a été trouvé dans les crédits associés à cette fiche.":"Aucun auteur de l'œuvre originale n'est clairement identifié dans les crédits disponibles. Les réalisateurs et membres du staff ne sont pas présentés comme auteurs sans preuve.")}</div></section>`;
      await Promise.all(authors.filter(edge=>!edge.node.image?.large&&!edge.node.image?.medium).map(async edge=>{
        const extra=await wikidataLookup(edge.node.name.full,"person").catch(()=>null);
        const photo=await profilePhoto(edge.node.name.full,"person",extra);
        const img=host.querySelector(`[data-author-photo="${Number(edge.node.id)}"]`);
        if(img&&photo?.url){img.src=photo.url;img.dataset.fallback=photo.fallbackUrl||"no-image.svg";img.onerror=()=>{img.onerror=null;img.src=img.dataset.fallback||"no-image.svg";};}
      }));
    }catch(error){errorPage(host,error,authorPage);}
  }

  async function mangaPictures(malId) {
    if(!malId)return [];
    try{const payload=await tenrai(`/manga/${Number(malId)}/pictures`);return Array.isArray(payload?.data)?payload.data:[];}catch(_){return [];}
  }
  async function chaptersPage() {
    const host=pageHost();if(!host)return;
    try{
      const media=await getWork(); const total=Number(media.chapters||0); const cover=media.coverImage?.large||media.coverImage?.extraLarge;
      const pageSize=50; let page=1;
      const render=()=>{const start=(page-1)*pageSize+1;const end=Math.min(total,page*pageSize);const cards=total?Array.from({length:Math.max(0,end-start+1)},(_,i)=>start+i):[];
        $("v10-chapter-list").innerHTML=cards.length?`<div class="v10-grid">${cards.map(number=>`<article class="v10-card"><img src="${esc(imageUrl(cover))}" alt="Illustration de ${esc(titleOf(media))} — chapitre ${number}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div class="v10-card-copy"><h3>Chapitre ${number}</h3><p>Numéro d'index · titre et date non fournis par la source publique consultée.</p></div></article>`).join("")}</div>`:empty("Le nombre total de chapitres n'est pas renseigné dans la fiche.");
        $("v10-chapter-page").textContent=`${total?`Chapitres ${start} à ${end} sur ${total}`:"Liste indisponible"}`;
        $("v10-chapter-prev").disabled=page<=1;$("v10-chapter-next").disabled=end>=total||!total;
      };
      host.innerHTML=`${hero(media,"CHAPITRES DU MANGA","Index des chapitres connus et suivi de lecture.")}<section class="v10-section"><h2>${total||"Nombre non renseigné"} chapitre(s) référencé(s)</h2><p class="source-note">AniList peut fournir un nombre total de chapitres sans disposer des titres, dates, notes et résumés de chaque chapitre. La liste ci-dessous est donc un index numérique, pas une liste de titres officiels.</p><div class="v10-pagination"><button type="button" id="v10-chapter-prev" disabled>Précédent</button><span id="v10-chapter-page"></span><button type="button" id="v10-chapter-next" ${total?"":"disabled"}>Suivant</button></div><div id="v10-chapter-list"></div></section>`;
      $("v10-chapter-prev").onclick=()=>{page=Math.max(1,page-1);render();};$("v10-chapter-next").onclick=()=>{page++;render();};render();
    }catch(error){errorPage(host,error,chaptersPage);}
  }
  async function tomesPage() {
    const host=pageHost();if(!host)return;
    try{
      const media=await getWork(); const total=Number(media.volumes||0); const pictures=await mangaPictures(media.idMal);
      const cover=media.coverImage?.extraLarge||media.coverImage?.large;
      host.innerHTML=`${hero(media,"TOMES DU MANGA","Volumes et visuels d'édition répertoriés.")}<section class="v10-section"><h2>${total||"Nombre non renseigné"} tome(s) référencé(s)</h2><p class="source-note">Le nombre total est fourni par AniList. Les sources consultées ne donnent pas toujours les couvertures et dates de chaque tome individuellement. Les images ci-dessous sont des visuels associés à l'œuvre, pas nécessairement la couverture d'un volume précis.</p><h3>Visuels disponibles</h3><div class="detail-gallery">${[cover,...pictures.map(p=>p?.jpg?.large_image_url||p?.jpg?.image_url||p?.webp?.image_url)].filter((url,index,array)=>safeHttp(url)&&array.indexOf(url)===index).map((url,i)=>`<img src="${esc(url)}" alt="Visuel ${i+1} de ${esc(titleOf(media))}" loading="lazy" onerror="this.remove()">`).join("")||empty("Aucune image d'édition supplémentaire n'est disponible.")}</div><h3>Index des tomes</h3><div class="v10-grid">${total?Array.from({length:Math.min(total,100)},(_,i)=>`<article class="v10-card"><img src="${esc(imageUrl(cover))}" alt="Visuel général de ${esc(titleOf(media))}" loading="lazy" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div class="v10-card-copy"><h3>Tome ${i+1}</h3><p>Couverture spécifique et date de publication non fournies individuellement par la source.</p></div></article>`).join(""):empty("Le nombre de tomes n'est pas indiqué dans la fiche.")}</div>${total>100?`<p class="muted">Les 100 premiers tomes sont affichés afin de préserver les performances sur mobile.</p>`:""}</section>`;
    }catch(error){errorPage(host,error,tomesPage);}
  }

  const ANNOUNCEMENTS = [
    {slug:"slime-season-4-cour-3-4",title:"Moi, quand je me réincarne en Slime — saison 4, cours 3 et 4",kind:"Anime",date:"Juillet 2027 · deux cours consécutifs",published:"23 décembre 2026",description:"Le site officiel annonce la diffusion consécutive des cours 3 et 4 de la saison 4 à partir de juillet 2027. Un cinquième cours est annoncé pour avril 2028.",search:"That Time I Got Reincarnated as a Slime Season 4",source:"https://www.crunchyroll.com/news/latest/2026/12/23/that-time-i-got-reincarnated-as-a-slime-season-4-cour-3-4-back-to-back-broadcast-clayman-s-revenge-tv-anime-1st-trailer",sourceLabel:"Crunchyroll News · annonce du site officiel",facts:[["Début annoncé","Juillet 2027"],["Organisation","Cours 3 et 4 diffusés à la suite"],["Suite annoncée","Cours 5 en avril 2028"]]},
    {slug:"claymans-revenge-anime",title:"Moi, quand je me réincarne en Slime — Clayman's Revenge",kind:"Anime",date:"Avril 2027",published:"23 décembre 2026",description:"L'adaptation animée du manga dérivé Clayman's Revenge dévoile sa première bande-annonce complète, un visuel et des informations de casting. La production est associée au studio 8-Bit.",search:"That Time I Got Reincarnated as a Slime Clayman's Revenge",source:"https://www.crunchyroll.com/news/latest/2026/12/23/that-time-i-got-reincarnated-as-a-slime-season-4-cour-3-4-back-to-back-broadcast-clayman-s-revenge-tv-anime-1st-trailer",sourceLabel:"Crunchyroll News · site officiel Tensura",facts:[["Diffusion annoncée","Avril 2027"],["Studio","8-Bit"],["Éléments dévoilés","Bande-annonce, visuel et casting"]]},
    {slug:"the-crow-donghua",title:"THE CROW — donghua avec doublage japonais simultané",kind:"Donghua",date:"Printemps 2027",published:"22 décembre 2026",description:"Le projet d'animation chinois THE CROW prévoit une diffusion mondiale annoncée dans plus de 200 pays et territoires au premier semestre 2027, avec une version doublée en japonais disponible simultanément. La série est annoncée en 13 épisodes.",search:"The Crow Chuwu donghua",source:"https://www.crunchyroll.com/news/latest/2026/12/22/the-crow-donghua-japanese-dub-cast-spring-2027-release-date",sourceLabel:"Crunchyroll News · site officiel THE CROW",facts:[["Période annoncée","Printemps 2027"],["Nombre d'épisodes prévu","13"],["Studio indiqué","Lychee Time"],["Format","Donghua chinois"]]},
    {slug:"tank-chair-season-2",title:"Tank Chair — saison 2 confirmée",kind:"Anime",date:"2027 · période exacte non annoncée",published:"20 décembre 2026",description:"La production d'une deuxième saison a été confirmée après la diffusion de l'épisode 12. Un visuel et une vidéo d'annonce ont accompagné la confirmation. Le studio de la première saison est Polygon Pictures.",search:"Tank Chair Season 2",source:"https://www.crunchyroll.com/fr/news/latest/2026/12/21/tank-chair-annonce-saison-2-2027",sourceLabel:"Crunchyroll News · annonce officielle",facts:[["Diffusion","2027, jour et mois non annoncés"],["Studio de la première saison","Polygon Pictures"],["Manga original","Manabu Yashiro"]]},
    {slug:"magic-knight-rayearth-cour-2",title:"Magic Knight Rayearth — cour 2 : nouveau trailer et génériques",kind:"Anime",date:"6 janvier 2027",published:"21 décembre 2026",description:"La deuxième partie de la nouvelle adaptation doit reprendre le 6 janvier 2027. Une bande-annonce, un visuel actualisé, des ajouts au casting ainsi que les nouveaux génériques ont été présentés.",search:"Magic Knight Rayearth 2026 anime",source:"https://www.crunchyroll.com/fr/news/latest/2026/12/21/magic-knight-rayearth-cour-2-trailer-visuel-casting-generiques",sourceLabel:"Crunchyroll News",facts:[["Reprise annoncée","6 janvier 2027"],["Opening","Enten — Polkadot Stingray"],["Ending","Watashi ga Iru Yo — FictionJunction YUUKA"]]},
    {slug:"from-far-away-cour-2",title:"From Far Away — reprise du deuxième cour",kind:"Anime",date:"3 janvier 2027",published:"21 décembre 2026",description:"Le deuxième cour de l'adaptation du manga de Kyoko Hikawa reprend avec l'épisode 13, intitulé « Confession ». La diffusion et le simulcast sont annoncés pour le 3 janvier 2027.",search:"From Far Away anime 2026",source:"https://www.crunchyroll.com/news/latest/2026/12/21/from-far-away-anime-second-cour-premiere-date",sourceLabel:"Crunchyroll News · compte officiel de l'anime",facts:[["Épisode de reprise","Épisode 13 — Confession"],["Date annoncée","3 janvier 2027"],["Studio","Studio DEEN"]]},
    {slug:"pui-pui-molcar-anniversary",title:"PUI PUI Molcar — épisode spécial du cinquième anniversaire",kind:"Anime",date:"10 janvier 2027",published:"21 décembre 2026",description:"Un nouvel épisode spécial intitulé « Where Is the Special Cake? » accompagne le cinquième anniversaire de la série. Tomoki Misato revient à la réalisation ; le visuel et la bande-annonce ont été dévoilés.",search:"Pui Pui Molcar Special Where Is the Special Cake",source:"https://www.crunchyroll.com/news/latest/2026/12/21/pui-pui-molcar-fifth-anniversary-special-visual-teaser",sourceLabel:"Crunchyroll News · compte officiel PUI PUI Molcar",facts:[["Diffusion annoncée","10 janvier 2027"],["Réalisateur","Tomoki Misato"],["Événement","Cinquième anniversaire"]]},
    {slug:"jujutsu-kaisen-season-4-oct-2027",title:"Jujutsu Kaisen — saison 4 : sortie annoncée",kind:"Anime",date:"Octobre 2027",published:"19 décembre 2026",description:"La suite de l'arc de la Traque meurtrière est annoncée pour octobre 2027. Une première bande-annonce et des visuels de personnages ont été dévoilés lors de Jump Festa 2027. La production est assurée par MAPPA.",search:"Jujutsu Kaisen Season 4 The Culling Game Part 2",source:"https://www.crunchyroll.com/news/latest/2026/12/19/jujutsu-kaisen-season-4-anime-1st-trailer-october-2027-premiere",sourceLabel:"Crunchyroll News · Jump Festa et site officiel",facts:[["Période annoncée","Octobre 2027"],["Arc","Traque meurtrière — partie 2"],["Studio","MAPPA"]]},
    {slug:"chainsaw-man-assassins-arc",title:"Chainsaw Man — arc des Assassins en anime",kind:"Anime",date:"Été 2027",published:"20 décembre 2026",description:"Une bande-annonce a été présentée à Jump Festa 2027 et cinq nouveaux comédiens ont été annoncés. L'arc des Assassins doit être adapté en série télévisée durant l'été 2027 au Japon.",search:"Chainsaw Man Assassins Arc",source:"https://www.crunchyroll.com/news/latest/2026/12/20/chainsaw-man-assassins-arc-tv-anime-summer-2027-premiere-teaser-trailer",sourceLabel:"Crunchyroll News · compte officiel Chainsaw Man",facts:[["Période annoncée","Été 2027"],["Studio","MAPPA"],["Nouveauté","Bande-annonce et cinq membres du casting"]]},
    {slug:"dandadan-season-3-film",title:"DAN DA DAN — saison 3 et film annoncés",kind:"Anime",date:"Saison 3 : juillet 2027 · film : 2028",published:"20 décembre 2026",description:"Jump Festa 2027 a annoncé la troisième saison pour juillet 2027 et un film pour 2028. Des visuels et des informations sur l'équipe de production ont été communiqués.",search:"DAN DA DAN Season 3",source:"https://www.crunchyroll.com/news/latest/2026/12/20/dandadan-season-3-anime-july-2027-movie-2028-teaser-visuals",sourceLabel:"Crunchyroll News · Jump Festa",facts:[["Saison 3","Juillet 2027"],["Film","2028"],["Studio","Science SARU"]]},
    {slug:"one-piece-film-god-valley",title:"ONE PIECE FILM GOD VALLEY — date japonaise révélée",kind:"Anime",date:"6 août 2027 au Japon",published:"20 décembre 2026",description:"Le film consacré à l'incident de God Valley a dévoilé une bande-annonce teaser, un visuel et une date de sortie japonaise. La disponibilité dans les autres pays n'est pas confirmée dans cette annonce.",search:"One Piece Film God Valley",source:"https://www.crunchyroll.com/fr/news/latest/2026/12/20/one-piece-film-god-valley-film-date-sortie-trailer-visuel",sourceLabel:"Crunchyroll News · site officiel ONE PIECE",facts:[["Sortie japonaise","6 août 2027"],["Réalisation","Yasunori Koyama"],["Histoire originale / production générale","Eiichiro Oda"]]},
    {slug:"my-hero-academia-fifth-film",title:"My Hero Academia — cinquième film en production",kind:"Anime",date:"Date non annoncée",published:"19 décembre 2026",description:"Un cinquième long métrage de la franchise est officiellement en production. Kohei Horikoshi participe en tant que producteur exécutif principal. Le titre, le synopsis et la date de sortie n'ont pas encore été révélés.",search:"My Hero Academia 5th Movie",source:"https://www.crunchyroll.com/news/latest/2026/12/19/my-hero-academia-new-anime-film-announced-jump-festa-2027",sourceLabel:"Crunchyroll News · Jump Festa",facts:[["Statut","En production"],["Studio","bones film"],["Date et titre","Non annoncés"]]},
    {slug:"hirayasumi-anime-netflix",title:"Hirayasumi — bande-annonce et date Netflix",kind:"Anime",date:"9 janvier 2027",published:"6 décembre 2026",description:"VIZ Media annonce une sortie Netflix le 9 janvier 2027 et présente la bande-annonce principale. L'opening original est écrit et interprété par Gen Hoshino ; l'ending « Fūmi Zekka » est interprété par TOMOO.",search:"Hirayasumi anime",source:"https://www.viz.com/press-releases/v/1006779",sourceLabel:"VIZ Media · communiqué officiel",facts:[["Première Netflix","9 janvier 2027"],["Opening","Composé et interprété par Gen Hoshino"],["Ending","Fūmi Zekka — TOMOO"],["Studio","Production +h."]]},
    {slug:"hirayasumi-final-volume",title:"Hirayasumi — dernier tome japonais",kind:"Manga",date:"28 décembre 2026 au Japon",published:"6 décembre 2026",description:"Le manga de Keigo Shinzo s'est achevé en novembre 2026 après cinq années de publication. Le tome 11, dernier volume japonais, est programmé pour le 28 décembre 2026 ; l'édition anglaise est annoncée pour décembre 2027.",search:"Hirayasumi manga Keigo Shinzo",source:"https://www.viz.com/press-releases/v/1006779",sourceLabel:"VIZ Media · communiqué officiel",facts:[["Auteur","Keigo Shinzo"],["Tome final japonais","28 décembre 2026"],["Édition anglaise","Décembre 2027"]]},
    {slug:"big-rabbit-taken-liking-me",title:"A Big Rabbit Has Taken a Liking to Me?! — volume 1",kind:"Manga",date:"Novembre 2027 · édition anglaise",published:"9 décembre 2026",description:"Seven Seas annonce l'acquisition de cette comédie romantique de bureau de Magao Itsuka. Le premier volume imprimé en anglais est annoncé pour novembre 2027 ; cette date concerne l'édition anglaise et non la publication japonaise originale.",search:"A Big Rabbit Has Taken a Liking to Me Magao Itsuka",source:"https://sevenseasentertainment.com/2026/12/09/seven-seas-licenses-a-big-rabbit-has-taken-a-liking-to-me-manga-series/",sourceLabel:"Seven Seas Entertainment · annonce d'acquisition",facts:[["Autrice / auteur","Magao Itsuka"],["Premier volume anglais","Novembre 2027"],["Éditeur anglais","Seven Seas Entertainment"]]},
    {slug:"dandadan-official-character-guide",title:"DAN DA DAN — guide officiel des personnages",kind:"Manga",date:"Été 2027",published:"20 octobre 2026",description:"VIZ annonce un guide officiel consacré à l'univers de DAN DA DAN, avec profils de personnages, anecdotes, résumés et 22 pages de contenu manga inédit.",search:"Dandadan Official Character Guide",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Publication annoncée","Été 2027"],["Contenu annoncé","Profils, anecdotes, résumés et 22 pages inédites"],["Auteur de l'œuvre originale","Yukinobu Tatsu"]]},
    {slug:"kamisama-kiss-complete-box-set",title:"Kamisama Kiss — coffret complet annoncé",kind:"Manga",date:"Été 2027",published:"20 octobre 2026",description:"VIZ annonce un coffret intégral réunissant les 25 volumes de Kamisama Kiss, accompagné d'un poster recto-verso et d'un mini artbook de 32 pages.",search:"Kamisama Kiss manga",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Contenu","25 volumes, poster et mini artbook"],["Publication annoncée","Été 2027"],["Autrice","Julietta Suzuki"]]},
    {slug:"someone-hertz-volume-1",title:"Someone Hertz — premier volume",kind:"Manga",date:"Été 2027",published:"20 octobre 2026",description:"VIZ annonce la publication du premier volume de Someone Hertz, de Ei Yamano, pour l'été 2027. L'histoire suit deux lycéens liés par leur passion pour une émission de radio humoristique.",search:"Someone Hertz Ei Yamano manga",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Volume annoncé","Volume 1"],["Publication","Été 2027"],["Auteur","Ei Yamano"]]},
    {slug:"under-doctor-volume-1",title:"Under Doctor — premier volume",kind:"Manga",date:"Été 2027",published:"20 octobre 2026",description:"VIZ annonce le premier volume de Under Doctor, de Kyo Tanimoto. Le récit suit un ancien membre d'une famille d'assassins qui choisit de soigner les personnes comme médecin itinérant.",search:"Under Doctor Kyo Tanimoto manga",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Volume annoncé","Volume 1"],["Publication","Été 2027"],["Auteur","Kyo Tanimoto"]]},
    {slug:"diabo-a-quatro-volume-1",title:"Diabo a Quatro — premier volume",kind:"Manga",date:"Été 2027",published:"20 octobre 2026",description:"VIZ annonce le premier volume de Diabo a Quatro, de Mariana. L'œuvre suit deux apprentis sorciers qui réveillent une puissante sorcière et doivent entreprendre une quête pour défaire sa malédiction.",search:"Diabo a Quatro Mariana manga",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Volume annoncé","Volume 1"],["Publication","Été 2027"],["Autrice","Mariana"]]},
    {slug:"naruto-new-manga-2027",title:"Nouvelle série manga Naruto",kind:"Manga",date:"2027 · jour non annoncé",description:"Le site officiel Naruto confirme une nouvelle série de Masashi Kishimoto dans Weekly Shonen Jump en 2027. Le titre définitif et la date précise ne sont pas annoncés.",search:"Naruto",image:"https://img.youtube.com/vi/B5QJZFYQ2Qs/hqdefault.jpg",source:"https://naruto-official.com/en/news/01_2750?nolangsuggestion=1",sourceLabel:"Site officiel Naruto"},
    {slug:"kagurabachi-anime",title:"Kagurabachi — adaptation animée",kind:"Anime",date:"3 avril 2027",description:"Crunchyroll a publié la bande-annonce officielle et indique une arrivée de l'anime le 3 avril 2027.",search:"Kagurabachi",image:"https://img.youtube.com/vi/h3oz5l1aq2I/hqdefault.jpg",source:"https://www.youtube.com/watch?v=h3oz5l1aq2I",trailer:"https://www.youtube.com/watch?v=h3oz5l1aq2I",sourceLabel:"Bande-annonce officielle Crunchyroll"},
    {slug:"nippon-sangoku-volume-1",title:"Nippon Sangoku — volume 1 en anglais",kind:"Manga",date:"Octobre 2027",description:"Seven Seas annonce l'édition imprimée anglaise du premier volume. La disponibilité et la date peuvent différer selon les territoires.",search:"Nippon Sangoku",source:"https://sevenseasentertainment.com/2026/12/21/seven-seas-licenses-nippon-sangoku-manga-series/",sourceLabel:"Seven Seas Entertainment"},
    {slug:"jjk-modulo-volume-1",title:"Jujutsu Kaisen Modulo — premier volume",kind:"Manga",date:"Printemps 2027 · jour non annoncé",description:"VIZ annonce la publication du premier volume pour le printemps 2027. La date exacte n'est pas précisée dans l'annonce consultée.",search:"Jujutsu Kaisen Modulo",source:"https://www.viz.com/blog/posts/viz-spring-2027-publishing-announcements",sourceLabel:"VIZ Media"},
    {slug:"winter-2027-lineup",title:"Lineup anime de l'hiver 2027",kind:"Anime",date:"Saison hiver 2027",description:"Crunchyroll présente une sélection de nouvelles adaptations, de suites et de séries en simulcast pour la saison d'hiver 2027.",search:"Winter 2027 anime",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"she-wasnt-a-guy",title:"She Wasn't a Guy — nouvelle adaptation",kind:"Anime",date:"8 janvier 2027",description:"L'adaptation est annoncée dans le programme hiver 2027 de Crunchyroll. Studio indiqué : CloverWorks.",search:"The Guy She Was Interested In Wasn't a Guy at All",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"shangri-la-frontier-s3",title:"Shangri-La Frontier — saison 3",kind:"Anime",date:"10 janvier 2027",description:"La troisième saison figure dans le lineup hiver 2027. Le studio annoncé est C2C.",search:"Shangri-La Frontier Season 3",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"sekiro-no-defeat",title:"Sekiro: No Defeat",kind:"Anime",date:"Janvier 2027 · jour non annoncé",description:"Une adaptation animée figure dans la sélection hiver 2027. Le studio mentionné dans le programme est Qzil.la.",search:"Sekiro No Defeat",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"one-punch-man-s3-part2",title:"One-Punch Man — saison 3, partie 2",kind:"Anime",date:"9 janvier 2027",description:"La deuxième partie de la saison 3 est incluse dans le programme hiver 2027. Studio mentionné : J.C.STAFF.",search:"One Punch Man Season 3",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"spirit-circle-anime",title:"Spirit Circle — adaptation animée",kind:"Anime",date:"27 décembre 2026 puis janvier 2027",description:"Le programme indique une diffusion initiale des épisodes 1 à 7 le 27 décembre, puis la reprise à partir du 8 janvier. Les horaires restent à confirmer.",search:"Spirit Circle",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"mashle-s3",title:"MASHLE — saison 3",kind:"Anime",date:"Janvier 2027 · jour non annoncé",description:"La troisième saison de MASHLE est citée parmi les nouvelles saisons prévues dans la programmation hiver 2027.",search:"Mashle Season 3",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"spice-wolf-s2",title:"Spice and Wolf — saison 2",kind:"Anime",date:"13 janvier 2027",description:"La suite de Spice and Wolf: MERCHANT MEETS THE WISE WOLF figure dans le programme hiver 2027. Studio annoncé : Passione.",search:"Spice and Wolf Merchant Meets the Wise Wolf Season 2",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"arcanadea-winter-2027",title:"ARCANADEA",kind:"Anime",date:"9 janvier 2027",description:"Nouvelle série répertoriée dans le programme hiver 2027. Studio indiqué : Yokohama Animation Lab.",search:"ARCANADEA anime",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"bless-winter-2027",title:"BLESS",kind:"Anime",date:"8 janvier 2027",description:"Nouvel anime annoncé dans la programmation hiver 2027, avec A-1 Pictures indiqué comme studio.",search:"BLESS anime 2027",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"cats-and-dragon-s2",title:"Cats and Dragon — saison 2",kind:"Anime",date:"2 janvier 2027",description:"La deuxième saison apparaît dans le programme hiver 2027.",search:"Cats and Dragon Season 2",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"once-upon-a-crime",title:"Once Upon a Crime",kind:"Anime",date:"3 janvier 2027",description:"Nouvelle série listée dans le programme hiver 2027.",search:"Once Upon a Crime anime",source:"https://www.crunchyroll.com/fr/news/seasonal-lineup/2026/12/15/hiver-anime-lineup-2027-crunchyroll",sourceLabel:"Crunchyroll News"},
    {slug:"tokyo-kinoko",title:"Tokyo KINOKO: World Rank #1, Zero Social Skills",kind:"Manga",date:"Publication anglaise à venir · date exacte à vérifier",description:"Seven Seas annonce l'acquisition de ce manga mettant en scène une adolescente réservée qui cherche à se faire une amie en ville.",search:"Tokyo Kinoko World Rank 1 Zero Social Skills",source:"https://sevenseasentertainment.com/category/news/new-license/",sourceLabel:"Seven Seas Entertainment"},
    {slug:"once-upon-a-cat",title:"Once Upon a Cat",kind:"Manga",date:"Publication anglaise à venir · date exacte à vérifier",description:"Seven Seas annonce une nouvelle série manga en couleur de PANDANIA, autour d'un univers de chats inspiré de contes.",search:"Once Upon a Cat PANDANIA manga",source:"https://sevenseasentertainment.com/category/news/new-license/",sourceLabel:"Seven Seas Entertainment"},
    {slug:"jjk-modulo",title:"Jujutsu Kaisen Modulo — nouvelle édition",kind:"Manga",date:"Printemps 2027",description:"VIZ annonce le premier volume de la nouvelle série écrite par Gege Akutami et illustrée par Yuji Iwasaki.",search:"Jujutsu Kaisen Modulo",source:"https://www.viz.com/blog/posts/viz-spring-2027-publishing-announcements",sourceLabel:"VIZ Media"},
    {slug:"detective-conan-edition",title:"Detective Conan — édition 3-en-1",kind:"Manga",date:"Printemps 2027 · calendrier éditeur",description:"Une édition 3-en-1 de Detective Conan apparaît dans les annonces éditoriales printemps 2027 de VIZ.",search:"Detective Conan Case Closed manga",source:"https://www.viz.com/blog/posts/viz-spring-2027-publishing-announcements",sourceLabel:"VIZ Media"},
    {slug:"slam-dunk-deluxe",title:"Slam Dunk — Deluxe Edition",kind:"Manga",date:"Printemps 2027 · calendrier éditeur",description:"VIZ annonce une édition Deluxe de Slam Dunk dans son programme éditorial du printemps 2027.",search:"Slam Dunk manga",source:"https://www.viz.com/blog/posts/viz-spring-2027-publishing-announcements",sourceLabel:"VIZ Media"},
    {slug:"exorcist-lovestruck-raven",title:"The Exorcist and the Lovestruck Raven",kind:"Manga",date:"Printemps 2027 · calendrier éditeur",description:"VIZ annonce le premier volume de ce manga d'Akira Osora dans son programme du printemps 2027.",search:"The Exorcist and the Lovestruck Raven",source:"https://www.viz.com/blog/posts/viz-spring-2027-publishing-announcements",sourceLabel:"VIZ Media"},
    {slug:"jojo-joJolion-deluxe-2027",title:"JoJo's Bizarre Adventure — JoJolion, édition Deluxe",kind:"Manga",date:"Été 2027 · édition anglaise",published:"20 octobre 2026",description:"VIZ annonce une édition reliée Deluxe du huitième arc de JoJo's Bizarre Adventure, avec pages en couleur. Le premier volume est prévu pour l'été 2027.",search:"JoJo's Bizarre Adventure JoJolion manga",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Partie concernée","JoJolion — partie 8"],["Publication annoncée","Été 2027"],["Édition","Deluxe reliée avec pages couleur"]]},
    {slug:"howls-moving-castle-film-comic",title:"Le Château ambulant — édition manga-film intégrale",kind:"Manga",date:"Été 2027 · édition anglaise",published:"20 octobre 2026",description:"VIZ annonce une édition intégrale en couleur du film Le Château ambulant, créée à partir des images du long métrage de Hayao Miyazaki et présentée sous forme de comic relié.",search:"Howl's Moving Castle Film Comic All in One Edition",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Création","Hayao Miyazaki / Studio Ghibli"],["Publication annoncée","Été 2027"],["Format","Édition intégrale en couleur"]]},
    {slug:"astray-volume-1-viz",title:"Astray — volume 1 annoncé",kind:"Manga",date:"Été 2027 · édition anglaise",published:"20 octobre 2026",description:"VIZ annonce le premier volume d'Astray, une aventure de science-fiction dans laquelle deux personnages se retrouvent coincés dans une galaxie lointaine après l'enlèvement d'un chat.",search:"Astray manga Wishroomness Keontan",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Créateurs","Wishroomness et Keontan"],["Publication annoncée","Été 2027"],["Volume","Tome 1 en anglais"]]},
    {slug:"bus-for-two-volume-1",title:"Bus for Two — volume 1 annoncé",kind:"Manga",date:"Été 2027 · édition anglaise",published:"20 octobre 2026",description:"VIZ annonce le premier volume de Bus for Two, une histoire autour de deux amis d'enfance qui partagent le même trajet quotidien et renouent progressivement le dialogue.",search:"Bus for Two Sakane Toyobayashi manga",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Auteur","Sakane Toyobayashi"],["Publication annoncée","Été 2027"],["Volume","Tome 1 en anglais"]]},
    {slug:"jjk-official-coloring-book",title:"Jujutsu Kaisen — livre officiel de coloriage",kind:"Manga",date:"Été 2027 · édition anglaise",published:"20 octobre 2026",description:"VIZ annonce un livre officiel de coloriage consacré aux illustrations du manga de Gege Akutami, avec 80 pages de dessins à mettre en couleur.",search:"Jujutsu Kaisen Official Coloring Book",source:"https://www.viz.com/blog/posts/viz-summer-2027-publishing-announcements",sourceLabel:"VIZ Media · programme éditorial officiel",facts:[["Auteur de l'œuvre","Gege Akutami"],["Contenu annoncé","80 pages d'illustrations"],["Publication annoncée","Été 2027"]]},
    {slug:"though-inept-villainess-cour-2",title:"Though I Am an Inept Villainess — deuxième cour",kind:"Anime",date:"10 janvier 2027",published:"15 décembre 2026",description:"La deuxième partie de la série figure dans le programme hiver 2027 de Crunchyroll. La nouvelle partie suit la suite du récit autour de Keigetsu et Reirin.",search:"Though I Am an Inept Villainess anime",source:"https://www.crunchyroll.com/news/seasonal-lineup/2026/12/15/winter-2027-anime-crunchyroll",sourceLabel:"Crunchyroll News · programme hiver 2027",facts:[["Reprise annoncée","10 janvier 2027"],["Studio","Doga Kobo"],["Format","Deuxième cour"]]},
    {slug:"irumafia-edition-anime",title:"Welcome to Demon School! Iruma-kun — IruMafia Edition",kind:"Anime",date:"4 janvier 2027",published:"15 décembre 2026",description:"Le programme hiver 2027 annonce un nouveau projet animé autour de l'univers d'Iruma-kun, avec une édition dérivée mettant en scène une version mafieuse des personnages.",search:"Welcome to Demon School Iruma-kun IruMafia Edition",source:"https://www.crunchyroll.com/news/seasonal-lineup/2026/12/15/winter-2027-anime-crunchyroll",sourceLabel:"Crunchyroll News · programme hiver 2027",facts:[["Date annoncée","4 janvier 2027"],["Studio","Tatsunoko Production"],["Projet","IruMafia Edition"]]},
    {slug:"shin-oishinbo-anime-2027",title:"Shin Oishinbo — nouvelle série animée",kind:"Anime",date:"4 janvier 2027",published:"15 décembre 2026",description:"Shin Oishinbo apparaît dans la programmation d'hiver 2027 de Crunchyroll. La production est associée à SynergySP et VEGA entertainment.",search:"Shin Oishinbo anime 2027",source:"https://www.crunchyroll.com/news/seasonal-lineup/2026/12/15/winter-2027-anime-crunchyroll",sourceLabel:"Crunchyroll News · programme hiver 2027",facts:[["Date annoncée","4 janvier 2027"],["Studios","SynergySP et VEGA entertainment"]]}
  ];
  function announcementPublishedValue(value) {
    const months={janvier:0,février:1,mars:2,avril:3,mai:4,juin:5,juillet:6,août:7,septembre:8,octobre:9,novembre:10,décembre:11};
    const match=String(value||"").toLowerCase().match(/(\d{1,2})\s+([a-zéûô]+)\s+(\d{4})/);
    return match&&months[match[2]]!==undefined?Date.UTC(Number(match[3]),months[match[2]],Number(match[1])):0;
  }
  ANNOUNCEMENTS.sort((a,b)=>announcementPublishedValue(b.published)-announcementPublishedValue(a.published));
  function coverCacheKey(query, type) { return `mg_v12_cover_${type}_${String(query || "").trim().toLowerCase()}`; }
  function readCoverCache(query, type) {
    try { const value=localStorage.getItem(coverCacheKey(query,type)); return value ? JSON.parse(value) : null; } catch (_) { return null; }
  }
  function writeCoverCache(query, type, value) {
    try { if (value) localStorage.setItem(coverCacheKey(query,type), JSON.stringify(value)); } catch (_) {}
  }
  function workTitleSimilarity(expected, media) {
    const normalize=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const target=normalize(expected);
    const names=[media?.title?.english,media?.title?.romaji].filter(Boolean).map(normalize);
    if(!target||!names.length)return 0;
    return Math.max(...names.map(name=>{
      if(name===target||name.startsWith(target)||target.startsWith(name))return 1;
      const words=[...new Set(target.split(" ").filter(word=>word.length>1))];
      return words.length?words.filter(word=>name.includes(word)).length/words.length:0;
    }));
  }
  async function searchCover(query, type="ANIME", expectedTitle="") {
    const cached=readCoverCache(query,type); if(cached&&(!expectedTitle||Math.max(workTitleSimilarity(expectedTitle,cached),workTitleSimilarity(query,cached))>=.62))return cached;
    try {
      const data=await gql(`query($search:String!,$type:MediaType!){Media(search:$search,type:$type,isAdult:false){id title{english romaji} coverImage{extraLarge large} bannerImage siteUrl}}`,{search:query,type});
      const candidate=data?.Media||null;
      const media=candidate&&(!expectedTitle||Math.max(workTitleSimilarity(expectedTitle,candidate),workTitleSimilarity(query,candidate))>=.62)?candidate:null;
      writeCoverCache(query,type,media); return media;
    } catch(_){return null;}
  }
  async function searchCoverBatch(items) {
    const pending=items.map(item=>({item,type:item.kind==="Manga"?"MANGA":"ANIME"})).filter(entry=>{
      const cached=readCoverCache(entry.item.search,entry.type);
      return !cached || Math.max(workTitleSimilarity(entry.item.title,cached),workTitleSimilarity(entry.item.search,cached)) < .62;
    });
    if(!pending.length)return;
    const declarations=pending.map((entry,index)=>`$q${index}:String!`).join(",");
    const fields=pending.map((entry,index)=>`m${index}:Media(search:$q${index},type:${entry.type},isAdult:false){id title{english romaji} coverImage{extraLarge large} bannerImage siteUrl}`).join(" ");
    const variables=Object.fromEntries(pending.map((entry,index)=>[`q${index}`,entry.item.search]));
    try {
      const data=await gql(`query(${declarations}){${fields}}`,variables);
      pending.forEach((entry,index)=>{const candidate=data?.[`m${index}`]||null;writeCoverCache(entry.item.search,entry.type,candidate&&Math.max(workTitleSimilarity(entry.item.title,candidate),workTitleSimilarity(entry.item.search,candidate))>=.62?candidate:null);});
    } catch (_) {
      // En cas de limite API, les cartes gardent leur visuel officiel de secours plutôt que de relancer les requêtes.
    }
  }
  async function getAnnouncement(slug) {
    const item=ANNOUNCEMENTS.find(a=>a.slug===slug); if(!item)return null;
    const type=item.kind==="Manga"?"MANGA":"ANIME";
    const media=await searchCover(item.search,type,item.title);
    const wikiImage=(!media?.bannerImage&&!media?.coverImage?.extraLarge&&!media?.coverImage?.large) ? await wikipediaImageSearch(item.search || item.title,"work") : null;
    return {...item,media,fallbackImage:wikiImage};
  }
  async function announcementCards() {
    const host=$("announcement-results");if(!host)return;
    host.innerHTML=`<p class="eyebrow">ANNONCES RÉCENTES</p><h2>Les nouveautés anime & manga</h2><div class="v10-grid" id="v10-news-grid">${ANNOUNCEMENTS.map(item=>`<article class="v10-card announcement-card" data-news-kind="${esc(item.kind)}"><a class="announcement-image-link" href="annonce.html?slug=${encodeURIComponent(item.slug)}" aria-label="Ouvrir l'annonce : ${esc(item.title)}"><img src="no-image.svg" data-mg-title="${esc(item.search || item.title)}" data-mg-type="${item.kind==="Manga"?"manga":"anime"}" alt="Visuel de ${esc(item.title)}" loading="lazy" decoding="async"></a><div class="announcement-body"><small class="v10-chip">${esc(item.kind)} · ${esc(item.date)}${item.published?` · annonce du ${esc(item.published)}`:""}</small><h3>${esc(item.title)}</h3><p>${esc(item.description)}</p><a class="announcement-open" href="annonce.html?slug=${encodeURIComponent(item.slug)}">Lire l'annonce complète</a></div></article>`).join("")}</div><p class="source-note">Les annonces sont reprises à partir des sources officielles et des éditeurs liés sur chaque fiche. Les dates sans jour précis restent explicitement approximatives ou non annoncées.</p>`;
    const grid=$("v10-news-grid");
    const query=params.get("search")||""; if(query){grid.querySelectorAll(".v10-card").forEach(card=>{card.hidden=!card.textContent.toLowerCase().includes(query.toLowerCase());});}
    for (let offset=0; offset<ANNOUNCEMENTS.length; offset+=5) {
      const batch=ANNOUNCEMENTS.slice(offset,offset+5);
      await searchCoverBatch(batch);
      await Promise.all(batch.map(async item=>{
        const type=item.kind==="Manga"?"MANGA":"ANIME";
        const media=readCoverCache(item.search,type);
        let image=safeHttp(media?.coverImage?.extraLarge)||safeHttp(media?.coverImage?.large)||safeHttp(media?.bannerImage);
        if(!image){const wiki=await wikipediaImageSearch(item.search || item.title,"work");image=safeHttp(wiki?.url);}
        const card=grid.querySelector(`[href="annonce.html?slug=${encodeURIComponent(item.slug)}"]`)?.closest(".v10-card");
        const img=card?.querySelector("img");
        const trailerId=item.trailer?.match(/[?&]v=([^&]+)/)?.[1]||"";
        const itemImage=safeHttp(item.image);
        const verifiedTrailerImage=trailerId && itemImage.includes(encodeURIComponent(trailerId)) ? itemImage : "";
        const fallback=image||verifiedTrailerImage||"no-image.svg";
        if(img){img.src=fallback;img.dataset.mgTitle=item.search||item.title;img.dataset.mgType=type.toLowerCase();img.onerror=()=>{img.onerror=null;img.src="no-image.svg";};}
      }));
      if(offset+5<ANNOUNCEMENTS.length) await new Promise(resolve=>setTimeout(resolve,1400));
    }
    const searchBox=$("news-search"); if(searchBox){searchBox.value=query;searchBox.addEventListener("input",()=>{const term=searchBox.value.trim().toLowerCase();grid.querySelectorAll(".v10-card").forEach(card=>card.hidden=!card.textContent.toLowerCase().includes(term));});}
  }
  async function announcementPage() {
    const host=pageHost();if(!host)return;
    try{
      const item=await getAnnouncement(params.get("slug"));if(!item)throw new Error("Cette annonce n'existe pas dans le catalogue MAGLABARI.");
      const cover=item.media?.bannerImage||item.media?.coverImage?.extraLarge||item.media?.coverImage?.large||item.fallbackImage?.url||"no-image.svg";
      const summary=await translateFrench(item.description);
      host.innerHTML=`<section class="v10-hero"><img src="${esc(imageUrl(cover))}" alt="Visuel de ${esc(item.title)}" onerror="this.onerror=null;this.src=this.dataset.fallback||'no-image.svg'"><div><p class="eyebrow">ANNONCE ${esc(item.kind.toUpperCase())}</p><h1>${esc(item.title)}</h1><div class="v10-meta"><span>${esc(item.date)}</span><span>${esc(item.kind)}</span></div><p>${esc(summary)}</p><a class="btn" href="${esc(safeHttp(item.source))}" target="_blank" rel="noopener">Consulter la source officielle ↗</a>${item.trailer?` <a class="quiet-link" href="${esc(safeHttp(item.trailer))}" target="_blank" rel="noopener">Voir la bande-annonce ↗</a>`:""}</div></section><section class="v10-section"><h2>Informations confirmées</h2><p><strong>Date ou période :</strong> ${esc(item.date)}</p>${item.published?`<p><strong>Date de l'annonce :</strong> ${esc(item.published)}</p>`:""}<p><strong>Type :</strong> ${esc(item.kind)}</p>${item.facts?.length?`<div class="announcement-facts">${item.facts.map(([label,value])=>`<p><strong>${esc(label)} :</strong> ${esc(value)}</p>`).join("")}</div>`:""}<p><strong>Source principale :</strong> ${esc(item.sourceLabel)}</p><p>Les informations de disponibilité peuvent varier selon les pays, les plateformes et les éditeurs. MAGLABARI conserve la formulation de la source consultée.</p></section>${item.fallbackImage?.page?`<p class="source-note">Source du visuel : <a href="${esc(safeHttp(item.fallbackImage.page))}" target="_blank" rel="noopener">${esc(item.fallbackImage.source||"Source de l’image")} ↗</a></p>`:""}${item.media?.siteUrl?`<p><a class="quiet-link" href="${esc(safeHttp(item.media.siteUrl))}" target="_blank" rel="noopener">Fiche de l'œuvre dans AniList ↗</a></p>`:""}`;
    }catch(error){errorPage(host,error,announcementPage);}
  }

  function isDedicatedPage(page) { return ["saisons","episodes","studio","auteur","chapitres","tomes","annonce"].includes(page); }
  document.addEventListener("DOMContentLoaded",()=>{
    const page=document.body?.dataset?.page;
    if(page==="saisons") seasonsPage();
    if(page==="episodes") episodesPage();
    if(page==="studio") studioPage();
    if(page==="auteur") authorPage();
    if(page==="chapitres") chaptersPage();
    if(page==="tomes") tomesPage();
    if(page==="annonce") announcementPage();
    if(page==="actualites") announcementCards();
  });
})();
