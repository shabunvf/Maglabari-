/* MAGLABARI V12 — correctifs visuels, images de secours et nouveautés dynamiques.
   Les images restent à leur résolution source : aucun faux agrandissement 4K. */
(() => {
  "use strict";
  const ANILIST = "https://graphql.anilist.co";
  const KITSU = "https://kitsu.io/api/edge";
  const JIKAN = "https://api.jikan.moe/v4";
  const $ = id => document.getElementById(id);
  const clean = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const safe = value => String(value || "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const isHttp = value => /^https?:\/\//i.test(String(value || ""));
  const imageCache = new Map();
  const imageRequests = new Map();

  function scoreTitle(expected, candidate) {
    const a = clean(expected), b = clean(candidate);
    if (!a || !b) return 0;
    if (a === b || a.startsWith(b) || b.startsWith(a)) return 1;
    const words = [...new Set(a.split(" ").filter(word => word.length > 1))];
    if (!words.length) return 0;
    const matched = words.filter(word => b.includes(word)).length;
    const candidateWords = [...new Set(b.split(" ").filter(word => word.length > 1))];
    return Math.min(matched / words.length, matched / Math.max(1, candidateWords.length));
  }

  async function aniListImage(title, type) {
    const query = `query($search:String!,$type:MediaType!){Media(search:$search,type:$type,isAdult:false){id type title{english romaji native} coverImage{extraLarge large} bannerImage siteUrl}}`;
    const response = await fetch(ANILIST, { method:"POST", headers:{"Content-Type":"application/json",Accept:"application/json"}, body:JSON.stringify({query,variables:{search:title,type:type === "manga" ? "MANGA" : "ANIME"}}) });
    if (!response.ok) return "";
    const payload = await response.json();
    const media = payload?.data?.Media;
    const names = [media?.title?.english,media?.title?.romaji,media?.title?.native].filter(Boolean);
    if (!media || Math.max(...names.map(name => scoreTitle(title,name)),0) < .52) return "";
    return media.coverImage?.extraLarge || media.coverImage?.large || media.bannerImage || "";
  }

  async function kitsuImage(title, type) {
    const endpoint = `${KITSU}/${type === "manga" ? "manga" : "anime"}?filter[text]=${encodeURIComponent(title)}&page[limit]=6`;
    const response = await fetch(endpoint, {headers:{Accept:"application/vnd.api+json"}});
    if (!response.ok) return "";
    const payload = await response.json();
    const entries = payload?.data || [];
    const match = entries.map(item => ({item,score:Math.max(scoreTitle(title,item.attributes?.canonicalTitle),scoreTitle(title,item.attributes?.titles?.en),scoreTitle(title,item.attributes?.titles?.en_jp))})).sort((a,b)=>b.score-a.score)[0];
    if (!match || match.score < .52) return "";
    const poster = match.item.attributes?.posterImage || {};
    return poster.original || poster.large || poster.medium || "";
  }

  async function jikanImage(title, type) {
    const endpoint = `${JIKAN}/${type === "manga" ? "manga" : "anime"}?q=${encodeURIComponent(title)}&limit=6&sfw=true`;
    const response = await fetch(endpoint);
    if (!response.ok) return "";
    const payload = await response.json();
    const match = (payload?.data || []).map(item => ({item,score:Math.max(scoreTitle(title,item.title),scoreTitle(title,item.title_english),scoreTitle(title,item.title_japanese))})).sort((a,b)=>b.score-a.score)[0];
    if (!match || match.score < .52) return "";
    return match.item.images?.webp?.large_image_url || match.item.images?.jpg?.large_image_url || match.item.images?.webp?.image_url || "";
  }

  async function findWorkImage(title, type="anime") {
    const key = `${type}:${clean(title)}`;
    if (imageCache.has(key)) return imageCache.get(key);
    if (imageRequests.has(key)) return imageRequests.get(key);
    const request = (async () => {
      try {
        const stored = JSON.parse(localStorage.getItem(`mg_v12_img_${key}`) || "null");
        if (stored?.url && Date.now() - stored.time < 7 * 86400000 && isHttp(stored.url)) { imageCache.set(key,stored.url); return stored.url; }
      } catch (_) {}
      let url = "";
      for (const source of [() => aniListImage(title,type), () => kitsuImage(title,type), () => jikanImage(title,type)]) {
        try { url = await source(); } catch (_) { url = ""; }
        if (isHttp(url)) break;
      }
      if (isHttp(url)) {
        imageCache.set(key,url);
        try { localStorage.setItem(`mg_v12_img_${key}`,JSON.stringify({url,time:Date.now()})); } catch (_) {}
      }
      return url;
    })();
    imageRequests.set(key,request);
    try { return await request; } finally { imageRequests.delete(key); }
  }

  async function repairImage(img) {
    if (!(img instanceof HTMLImageElement) || ["done","loading","failed"].includes(img.dataset.mgV12Repair)) return;
    const title = img.dataset.mgTitle || img.getAttribute("alt")?.replace(/^(Affiche|Visuel|Image) de\s*/i, "").trim();
    if (!title) return;
    img.dataset.mgV12Repair = "loading";
    const type = img.dataset.mgType === "manga" ? "manga" : "anime";
    const url = await findWorkImage(title,type);
    if (url) {
      img.onerror = () => { img.onerror = null; img.dataset.mgV12Repair = "failed"; img.src = "no-image.svg"; };
      img.dataset.mgV12Repair = "done";
      img.src = url;
    } else {
      img.dataset.mgV12Repair = "failed";
      img.onerror = null;
      img.src = "no-image.svg";
    }
  }

  function hydrateImages(root=document) {
    root.querySelectorAll?.("img[data-mg-title]").forEach(img => {
      const src = img.getAttribute("src") || "";
      if (!isHttp(src) || /no-image\.svg(?:$|\?)/.test(src)) repairImage(img);
    });
  }

  // Les images de cartes de fiches et annonces sont reprises avec une source de secours
  // lorsqu'une URL est absente ou renvoie une erreur après les tentatives du script V11.
  document.addEventListener("error", event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.mgTitle && !["done","loading","failed"].includes(img.dataset.mgV12Repair)) repairImage(img);
  }, true);

  function applyVisualStyles() {
    const style = document.createElement("style");
    style.textContent = `
      /* Cartes accueil : taille constante, défilement horizontal sans débordement. */
      .content-row,.content-row .row,.section-heading{min-width:0;max-width:100%;box-sizing:border-box}
      .content-row .row{display:grid;grid-auto-flow:column;grid-auto-columns:clamp(104px,29vw,132px);overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scroll-snap-type:x proximity;padding:4px 4px 14px;gap:10px}
      .content-row .card{display:block;width:100%;max-width:none;min-width:0;scroll-snap-align:start}
      .content-row .card img{display:block;width:100%;height:auto;aspect-ratio:2/3;object-fit:cover;object-position:center;background:#21151c}
      .content-row .card strong{overflow-wrap:anywhere}
      .section-heading .more-link{flex:0 0 auto;max-width:42%;padding:7px 10px;font-size:11px;white-space:nowrap}
      /* Les deux raccourcis restent côte à côte sur téléphone. */
      .discovery-hub{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:17px 0 23px}
      .hub-card{position:relative;min-width:0;min-height:130px;padding:13px 11px 12px;gap:6px;border-radius:15px;overflow:hidden}
      .hub-card strong{font-size:clamp(13px,3.1vw,18px);line-height:1.25;overflow-wrap:anywhere}
      .hub-card .eyebrow{font-size:8px;letter-spacing:1.1px}
      .hub-card small{font-size:9px;line-height:1.45}
      .hub-arrow{font-size:9px}
      .hub-icon{position:absolute;top:8px;right:9px;color:#f4c2c9;font-size:20px;opacity:.9}
      .hub-card-characters{grid-column:2;grid-row:1;background:radial-gradient(circle at 80% 10%,#a63f5c66,transparent 42%),linear-gradient(145deg,#4b1b2d,#190c14)}
      .hub-card-community{grid-column:1;grid-row:1;background:radial-gradient(circle at 80% 10%,#75465c66,transparent 42%),linear-gradient(145deg,#35182b,#130d18)}
      @media(max-width:360px){.hub-card{min-height:120px;padding:10px 8px}.hub-card .eyebrow{letter-spacing:.7px;font-size:7px}.hub-card small{font-size:8px}}
      /* Bannières et affiches : rester dans leur cadre, sans étirement. */
      #hero,.slide,.hero-art,.hero-copy,.hero-picks{min-width:0;max-width:100%;overflow:hidden}
      #hero img,.hero-art img,.hero-pick img{max-width:100%;height:100%;object-fit:cover}
      .hero-art img{object-fit:contain;object-position:center bottom}
      .v10-hero{min-width:0;overflow:hidden}
      .v10-hero>img{width:100%;max-width:100%;max-height:300px;aspect-ratio:2/3;object-fit:cover;object-position:center}
      .detail-gallery img,.v10-profile-photo,.v10-card img,.announcement-card img{max-width:100%;object-fit:cover;object-position:center}
      /* Choix des plateformes : rangée défilable et compacte. */
      .mg-legal-scroll{display:flex;flex-wrap:nowrap;gap:9px;max-width:100%;overflow-x:auto;overflow-y:hidden;padding:4px 3px 12px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
      .mg-legal-scroll>a{flex:0 0 auto;scroll-snap-align:start;white-space:nowrap}
      /* Quiz et sondages : chaque proposition porte son propre visuel. */
      .quiz-option,.poll-choice{position:relative;min-width:0;overflow:hidden;isolation:isolate}
      .quiz-option-image,.poll-option-image{position:absolute;inset:0;z-index:0;width:100%;height:100%;object-fit:cover;object-position:center;border-radius:inherit}
      .quiz-option::after,.poll-choice::after{position:absolute;inset:0;z-index:1;content:"";background:linear-gradient(0deg,#050409ed 0%,#08070b65 58%,#08070b0a 100%);pointer-events:none}
      .quiz-option-label,.poll-choice-label,.poll-vote-hint,.poll-percent{position:relative;z-index:2}
      .poll-create-cta{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:14px 0;padding:16px;background:linear-gradient(135deg,#441b2a,#170d15);border:1px solid #92526388;border-radius:15px}
      .poll-create-cta h2{margin:3px 0 6px;font-size:clamp(17px,3.5vw,24px)}
      .poll-create-cta .muted{margin:0;font-size:11px}
      .poll-create-cta .btn{flex:0 0 auto;white-space:nowrap}
      @media(max-width:460px){.poll-create-cta{align-items:flex-start;flex-direction:column}.poll-create-cta .btn{width:100%;text-align:center}}
      .poll-create{padding:17px;background:linear-gradient(145deg,#30131e,#130c12);border:1px solid #94536588;border-radius:15px}
      .announcement-card .announcement-image-link{height:clamp(150px,42vw,230px)}
      .announcement-card .announcement-image-link img{width:100%;height:100%;object-fit:cover}
      .mg-auto-updates{margin:20px 0;padding:16px;background:linear-gradient(145deg,#24121a,#120b11);border:1px solid #84465477;border-radius:16px}
      .mg-auto-update-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:12px}
      .mg-auto-update-card{display:block;min-width:0;overflow:hidden;color:inherit;background:#1a1017;border:1px solid #75414d77;border-radius:12px;text-decoration:none}
      .mg-auto-update-card img{display:block;width:100%;height:clamp(145px,35vw,190px);object-fit:cover;background:#21151c}
      .mg-auto-update-copy{padding:10px}
      .mg-auto-update-copy strong,.mg-auto-update-copy small{display:block}
      .mg-auto-update-copy strong{font-size:12px;line-height:1.35}
      .mg-auto-update-copy small{margin-top:5px;color:#c7aeb5;font-size:10px}
      .mg-auto-trailer{position:relative}
      .mg-auto-trailer::after{content:"▶";position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);display:grid;place-items:center;width:42px;height:42px;color:white;background:#a5223dcc;border:1px solid #ffffff88;border-radius:50%;font-weight:900}
      .mg-auto-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      .mg-auto-head h2{margin:0}
      .mg-auto-refresh{padding:8px 12px;color:#f9e5e8;background:#421b29;border:1px solid #9d5969;border-radius:999px;font:700 11px sans-serif}
      .mg-image-quality-note{color:#c3aeb3;font-size:10px;margin-top:9px}
      .v10-social-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
      .v10-social-links a{padding:7px 11px;border:1px solid #82505e;border-radius:999px;background:#27131d;text-decoration:none;font-size:11px}
      .studio-profile-banner{position:relative;width:100%;height:clamp(140px,32vw,260px);margin:0 0 15px;border:1px solid #87505d;border-radius:16px;overflow:hidden;background:#180e14}
      .studio-profile-banner img{width:100%;height:100%;object-fit:cover;filter:brightness(.55);}
      .studio-profile-banner span{position:absolute;left:12px;bottom:10px;max-width:90%;padding:6px 10px;border-radius:8px;background:#100a10b8;color:#fff;font-size:11px}
      .v10-profile-photo{image-rendering:auto;}
    `;
    document.head.append(style);
  }

  async function latestUpdates(force=false) {
    const key = "mg_v12_1_updates_cache";
    if (!force) {
      try { const saved=JSON.parse(localStorage.getItem(key)||"null"); if(saved?.time && Date.now()-saved.time<4*3600000 && saved.data) return saved.data; } catch (_) {}
    }
    const query = `query MaglabariAutoUpdates {
      anime: Page(page:1,perPage:8){ media(type:ANIME,status:RELEASING,sort:START_DATE_DESC,isAdult:false){ id idMal title{english romaji} coverImage{extraLarge large} startDate{year month day} episodes format season seasonYear siteUrl trailer{id site} } }
      upcoming: Page(page:1,perPage:8){ media(type:ANIME,status:NOT_YET_RELEASED,sort:START_DATE,isAdult:false){ id idMal title{english romaji} coverImage{extraLarge large} startDate{year month day} episodes format season seasonYear siteUrl } }
      manga: Page(page:1,perPage:8){ media(type:MANGA,status:RELEASING,sort:UPDATED_AT_DESC,isAdult:false){ id idMal title{english romaji} coverImage{extraLarge large} startDate{year month day} chapters volumes format siteUrl } }
      trailers: Page(page:1,perPage:16){ media(type:ANIME,sort:TRENDING_DESC,isAdult:false){ id idMal title{english romaji} coverImage{extraLarge large} trailer{id site} siteUrl } }
    }`;
    const response=await fetch(ANILIST,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({query})});
    if(!response.ok)throw new Error(`AniList HTTP ${response.status}`);
    const payload=await response.json();
    if(payload.errors?.length)throw new Error(payload.errors.map(error=>error.message).join(" · "));
    const data=payload.data||{};
    const cleanData={
      anime:(data.anime?.media||[]).filter(item=>!/^adult/i.test(item.title?.english||"")),
      upcoming:(data.upcoming?.media||[]),
      manga:(data.manga?.media||[]),
      trailers:(data.trailers?.media||[]).filter(item=>item.trailer?.site==="youtube" && item.trailer?.id).slice(0,8)
    };
    try{localStorage.setItem(key,JSON.stringify({time:Date.now(),data:cleanData}));}catch(_){}
    return cleanData;
  }

  function dateLabel(date) {
    if(!date?.year)return "Date non annoncée";
    const months=["","janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
    return [date.day?`${date.day} ${months[date.month]||""}`:months[date.month]||"",date.year].filter(Boolean).join(" ");
  }
  function workHref(item,type) { return `fiche.html?type=${type}&id=al-${Number(item.id)}`; }
  function updateCard(item,type) {
    const name=item.title?.english||item.title?.romaji||"Titre non renseigné";
    const image=item.coverImage?.extraLarge||item.coverImage?.large||"no-image.svg";
    const detail=type==="manga"?`${item.chapters||"?"} chapitres · ${item.volumes||"?"} tomes`:`${item.format||"Anime"} · ${item.episodes||"?"} épisodes`;
    const date=dateLabel(item.startDate);
    return `<a class="mg-auto-update-card" href="${workHref(item,type)}"><img src="${safe(image)}" data-mg-title="${safe(name)}" data-mg-type="${type}" alt="Affiche de ${safe(name)}" loading="lazy" decoding="async"><span class="mg-auto-update-copy"><strong>${safe(name)}</strong><small>${safe(date)} · ${safe(detail)}</small></span></a>`;
  }

  async function showAutoUpdates() {
    const page=document.body?.dataset?.page;
    if(!["actualites","index"].includes(page))return;
    let host;
    if(page==="actualites") {
      host=$("announcement-results");
      if(!host)return;
      let section=$("mg-auto-updates");
      if(!section){section=document.createElement("section");section.id="mg-auto-updates";section.className="mg-auto-updates";host.append(section);}
    } else {
      const main=document.querySelector("main");
      if(!main)return;
      let section=$("mg-auto-updates");
      if(!section){section=document.createElement("section");section.id="mg-auto-updates";section.className="mg-auto-updates";const rows=$("rows");main.insertBefore(section,rows||null);}
    }
    host=$("mg-auto-updates");
    const render=async force=>{
      host.innerHTML=`<div class="mg-auto-head"><div><p class="eyebrow">MAGLABARI EN DIRECT</p><h2>Nouveautés actualisées automatiquement</h2></div><button class="mg-auto-refresh" type="button" id="mg-auto-refresh">Actualiser ↻</button></div><p class="muted">Recherche des nouvelles fiches, sorties et bandes-annonces…</p>`;
      try{
        const data=await latestUpdates(force);
        const anime=data.anime||[], upcoming=data.upcoming||[], manga=data.manga||[], trailers=data.trailers||[];
        host.innerHTML=`<div class="mg-auto-head"><div><p class="eyebrow">MAGLABARI EN DIRECT</p><h2>Nouveautés actualisées automatiquement</h2></div><button class="mg-auto-refresh" type="button" id="mg-auto-refresh">Actualiser ↻</button></div>
          <p class="source-note">Données synchronisées depuis le catalogue AniList à l'ouverture de la page (cache de quatre heures). Les mises à jour de catalogue ne remplacent pas les annonces officielles des éditeurs.</p>
          <h3>Anime actuellement en diffusion</h3><div class="mg-auto-update-grid">${anime.length?anime.map(item=>updateCard(item,"anime")).join(""):`<p class="muted">Aucune fiche actuellement référencée.</p>`}</div>
          <h3>Anime à venir</h3><div class="mg-auto-update-grid">${upcoming.length?upcoming.map(item=>updateCard(item,"anime")).join(""):`<p class="muted">Aucune sortie à venir n'est actuellement renseignée.</p>`}</div>
          <h3>Mangas en cours récemment mis à jour dans le catalogue</h3><div class="mg-auto-update-grid">${manga.length?manga.map(item=>updateCard(item,"manga")).join(""):`<p class="muted">Aucune fiche récemment mise à jour.</p>`}</div>
          <h3>Bandes-annonces répertoriées</h3><div class="mg-auto-update-grid">${trailers.length?trailers.map(item=>{const name=item.title?.english||item.title?.romaji||"Bande-annonce";const thumb=`https://img.youtube.com/vi/${encodeURIComponent(item.trailer.id)}/maxresdefault.jpg`;return `<a class="mg-auto-update-card mg-auto-trailer" href="https://www.youtube.com/watch?v=${encodeURIComponent(item.trailer.id)}" target="_blank" rel="noopener"><img src="${thumb}" alt="Bande-annonce de ${safe(name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='https://img.youtube.com/vi/${encodeURIComponent(item.trailer.id)}/hqdefault.jpg'"><span class="mg-auto-update-copy"><strong>${safe(name)}</strong><small>Ouvrir la bande-annonce référencée ↗</small></span></a>`;}).join(""):`<p class="muted">Aucune bande-annonce disponible dans les données consultées.</p>`}</div>
          <p class="mg-image-quality-note">Images en meilleure résolution disponible auprès des sources (HD ou davantage si le fichier original le propose). Une source qui ne fournit pas de 4K ne peut pas être transformée en vraie 4K par agrandissement.</p>`;
        const button=$("mg-auto-refresh");button?.addEventListener("click",()=>render(true));
        hydrateImages(host);
      }catch(error){host.innerHTML=`<div class="mg-auto-head"><div><p class="eyebrow">MAGLABARI EN DIRECT</p><h2>Nouveautés automatiques</h2></div><button class="mg-auto-refresh" type="button" id="mg-auto-refresh">Réessayer ↻</button></div><p class="muted">La source de données n'a pas répondu : ${safe(error.message||"erreur réseau")}. Les autres rubriques du site restent disponibles.</p>`;$("mg-auto-refresh")?.addEventListener("click",()=>render(true));}
    };
    render(false);
  }

  async function fillGenreArtwork() {
    const genreNames={action:"Action",fantasy:"Fantasy",adventure:"Adventure",romance:"Romance","science-fiction":"Sci-Fi",comedy:"Comedy",horror:"Horror",sports:"Sports",mystery:"Mystery",supernatural:"Supernatural"};
    const missing=[...document.querySelectorAll(".genre-card[data-genre]")].filter(tile=>{
      const img=tile.querySelector("img");
      return img && (img.hidden || !img.getAttribute("src") || /no-image\.svg|^data:/i.test(img.getAttribute("src")));
    });
    if(!missing.length)return;
    const fields=missing.map((tile,index)=>`g${index}:Page(page:1,perPage:1){media(type:ANIME,genre:${JSON.stringify(genreNames[tile.dataset.genre]||"")},sort:POPULARITY_DESC,isAdult:false){title{english romaji}coverImage{extraLarge large}bannerImage}}`).join(" ");
    try{
      const response=await fetch(ANILIST,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({query:`query MaglabariGenreArt { ${fields} }`})});
      if(!response.ok)return;
      const payload=await response.json();
      missing.forEach((tile,index)=>{
        const media=payload.data?.[`g${index}`]?.media?.[0];
        const image=media?.coverImage?.extraLarge||media?.coverImage?.large||media?.bannerImage||"";
        const img=tile.querySelector("img");
        if(!img||!isHttp(image))return;
        img.src=image;img.alt=`Visuel de la catégorie ${tile.querySelector("strong")?.textContent||tile.dataset.genre}`;img.hidden=false;
        img.dataset.mgTitle=media.title?.english||media.title?.romaji||tile.dataset.genre;img.dataset.mgType="anime";
        img.onerror=()=>{img.onerror=null;img.hidden=true;tile.classList.add("image-fallback");};
        tile.classList.add("has-image");const placeholder=tile.querySelector(".genre-placeholder");if(placeholder)placeholder.hidden=true;
      });
    }catch(_){/* Les catégories restent utilisables même si le service d'images est indisponible. */}
  }

  function makeStreamingButtonsScrollable() {
    const main=document.querySelector("main");if(!main)return;
    const wrap=()=>main.querySelectorAll("section").forEach(section=>{
      const heading=section.querySelector("h2");
      if(!heading || clean(heading.textContent)!=="ou regarder legalement")return;
      const anchors=[...section.querySelectorAll("a.btn")];
      if(anchors.length<2 || anchors[0].parentElement?.classList.contains("mg-legal-scroll"))return;
      const row=document.createElement("div");row.className="mg-legal-scroll";
      anchors[0].before(row);anchors.forEach(anchor=>row.append(anchor));
    });
    wrap();
    const observer=new MutationObserver(wrap);observer.observe(main,{childList:true,subtree:true});
  }

  document.addEventListener("DOMContentLoaded",()=>{
    applyVisualStyles();
    hydrateImages();
    // Laisse d'abord la requête de catégories de app.js choisir son visuel ;
    // ce second passage ne sert que de secours si une image est absente ou cassée.
    setTimeout(fillGenreArtwork, 1800);
    const main=document.querySelector("main");
    if(main){const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1){if(node.matches?.("img[data-mg-title]"))repairImage(node);hydrateImages(node);}})));observer.observe(main,{childList:true,subtree:true});}
    makeStreamingButtonsScrollable();
    showAutoUpdates();
  });
})();
