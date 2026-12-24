/* MAGLABARI V11 : images fiables, cache, rotation, bandes-annonces et infos enrichies. */
(() => {
  // 1) Images : on réessaie avant d'afficher l'image de remplacement.
  document.addEventListener("error", event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const src = img.getAttribute("src") || "";
    if (!/^https?:/.test(src)) return;
    const tries = img.dataset.mgSrc === src ? Number(img.dataset.mgTries || 0) : 0;
    if (tries >= 2) return;
    event.stopImmediatePropagation();
    img.dataset.mgSrc = src; img.dataset.mgTries = tries + 1;
    img.removeAttribute("src");
    setTimeout(() => { img.src = src; }, 900 * (tries + 1));
  }, true);
  // Une adresse de couverture de quiz devenue invalide ne doit pas rester en mémoire.
  document.addEventListener("error", event => {
    const src = event.target?.getAttribute?.("src");
    if (!src || event.target.dataset.mgTries !== "2") return;
    try { Object.keys(localStorage).filter(k => k.startsWith("mg_quiz_cover_") && localStorage.getItem(k) === src).forEach(k => localStorage.removeItem(k)); } catch (_) {}
  }, true);

  // 2) Cache AniList : 30 min, et ancienne copie si la source ne répond pas.
  const direct = anilist;
  anilist = async (query, variables = {}, retries = 2) => {
    const text = query + JSON.stringify(variables);
    let hash = 0; for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    const key = `mg_c_${hash}_${text.length}`, saved = read(key, null);
    if (saved && Date.now() - saved.t < 1800000) return saved.d;
    try {
      const d = await direct(query, variables, retries);
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); }
      catch (_) { try { Object.keys(localStorage).filter(k => k.startsWith("mg_c_")).forEach(k => localStorage.removeItem(k)); } catch (_) {} }
      return d;
    } catch (error) { if (saved) return saved.d; throw error; }
  };

  // Secours : si Kitsu tombe, les rangées générales viennent d'AniList.
  const kitsuList = list;
  list = async (type, query = {}, genre = null) => {
    try { return await kitsuList(type, query, genre); }
    catch (error) {
      if (genre || query["filter[text]"]) throw error;
      const data = await anilist(`query($t:MediaType){Page(perPage:20){media(type:$t,sort:TRENDING_DESC,isAdult:false){id idMal type title{english romaji native} coverImage{extraLarge large} bannerImage startDate{year} episodes chapters volumes format status averageScore description genres}}}`, { t: type === "manga" ? "MANGA" : "ANIME" });
      return { count: 20, items: data.Page.media.map(mapAniListMedia) };
    }
  };

  const style = document.createElement("style");
  style.textContent = `.content-row{content-visibility:auto;contain-intrinsic-size:auto 260px}.row{scroll-behavior:smooth;-webkit-overflow-scrolling:touch}
  .mg-box{margin:24px 0}.mg-facts{display:flex;flex-wrap:wrap;gap:8px}.mg-facts span{padding:6px 11px;border:1px solid #ffffff22;border-radius:999px;font-size:12px}
  .mg-video{position:relative;aspect-ratio:16/9;max-width:680px}.mg-video iframe{position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:12px}
  .mg-trailer-card{max-width:680px;margin:12px 0;padding:10px;background:linear-gradient(145deg,#29131e,#120c12);border:1px solid #8a4b5b88;border-radius:14px;overflow:hidden}
  .mg-trailer-preview{position:relative;display:block;aspect-ratio:16/9;overflow:hidden;border-radius:10px;background:#1b1118}
  .mg-trailer-preview img{width:100%;height:100%;object-fit:cover;display:block}
  .mg-trailer-preview span{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:#a32347dd;color:white;font-size:20px}
  .mg-trailer-card h3{margin:10px 2px 8px;font-size:15px}
  @media(prefers-reduced-motion:reduce){*{animation:none!important;scroll-behavior:auto!important}}`;
  document.head.append(style);

  // 3) Rotation des recommandations toutes les 45 s (sans nouvelle requête).
  const touched = new WeakMap();
  ["pointerdown", "pointerover", "focusin"].forEach(type => document.addEventListener(type, e => { const row = e.target.closest?.(".row"); if (row) touched.set(row, Date.now()); }, { passive: true }));
  setInterval(() => {
    if (document.hidden) return;
    document.querySelectorAll(".content-row .row, #mg-reco").forEach(row => {
      if (row.scrollLeft > 5 || Date.now() - (touched.get(row) || 0) < 30000) return;
      const cards = [...row.querySelectorAll(":scope > .card")];
      if (cards.length > 4) row.append(...cards.slice(0, 3));
    });
  }, 45000);

  const FIELDS = `id idMal type title{english romaji native} coverImage{extraLarge large} startDate{year} episodes chapters volumes format status averageScore genres`;
  const trailerHtml = (t, name, poster = "") => {
    if (!t?.id || !["youtube", "dailymotion"].includes(t.site)) return "";
    const rawId=String(t.id), id = encodeURIComponent(rawId), yt = t.site === "youtube";
    const videoUrl=yt?`https://www.youtube.com/watch?v=${id}`:`https://www.dailymotion.com/video/${id}`;
    const thumbnail=yt?`https://img.youtube.com/vi/${id}/maxresdefault.jpg`:poster;
    const preview=thumbnail?`<a class="mg-trailer-preview" href="${videoUrl}" target="_blank" rel="noopener noreferrer"><img src="${esc(thumbnail)}" alt="Miniature de la bande-annonce de ${esc(name)}" loading="lazy" decoding="async" onerror="${yt?`this.onerror=null;this.src='https://img.youtube.com/vi/${id}/hqdefault.jpg'`:"this.onerror=null;this.src='no-image.svg'"}"><span aria-hidden="true">▶</span></a>`:"";
    return `<article class="mg-trailer-card">${preview}<h3>${esc(name)}</h3><div class="mg-video"><iframe loading="lazy" allowfullscreen title="Bande-annonce de ${esc(name)}" src="${yt ? "https://www.youtube-nocookie.com/embed/" : "https://www.dailymotion.com/embed/video/"}${id}"></iframe></div>
      <p><a href="${videoUrl}" target="_blank" rel="noopener noreferrer">Ouvrir la bande-annonce</a></p></article>`;
  };
  const box = (heading, html) => html ? `<section class="mg-box"><h2>${heading}</h2>${html}</section>` : "";
  const facts = items => { const h = items.filter(Boolean).map(x => `<span>${esc(x)}</span>`).join(""); return h ? `<div class="mg-facts">${h}</div>` : ""; };
  const after = () => { const el = document.createElement("div"); document.querySelector("main").append(el); return el; };

  async function workExtras() {
    const type = params.get("type") === "manga" ? "manga" : "anime", raw = params.get("id") || "";
    if (!raw) return;
    let variables;
    if (/^al-\d+$/.test(raw)) variables = { id: Number(raw.slice(3)) };
    else { const a = (await api(`${type}/${encodeURIComponent(raw)}`)).data.attributes; variables = { s: a.titles?.en_jp || a.canonicalTitle }; }
    variables.t = type.toUpperCase();
    const data = await anilist(`query($id:Int,$s:String,$t:MediaType){Media(id:$id,search:$s,type:$t,isAdult:false){title{romaji english} coverImage{extraLarge large} trailer{id site} averageScore popularity favourites source duration
      tags{name rank isMediaSpoiler} externalLinks{url site type} recommendations(sort:RATING_DESC,perPage:15){nodes{mediaRecommendation{${FIELDS} isAdult}}}}}`, variables);
    const m = data.Media, name = m.title.english || m.title.romaji;
    const reco = (m.recommendations?.nodes || []).map(n => n.mediaRecommendation).filter(x => x && !x.isAdult);
    const links = (m.externalLinks || []).filter(l => l.type === "STREAMING" && /^https:/.test(l.url)).map(l => `<a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.site)}</a>`).join(" ");
    after().innerHTML = box("Bande-annonce", trailerHtml(m.trailer, name, m.coverImage?.extraLarge||m.coverImage?.large||""))
      + box("En savoir plus", facts([m.averageScore && `Score AniList : ${m.averageScore}/100`, m.popularity && `${m.popularity.toLocaleString("fr-FR")} membres`, m.favourites && `${m.favourites.toLocaleString("fr-FR")} favoris`, m.duration && `${m.duration} min par épisode`, m.source && `Source : ${m.source.replace(/_/g, " ").toLowerCase()}`, ...(m.tags || []).filter(t => !t.isMediaSpoiler && t.rank >= 60).slice(0, 10).map(t => t.name)]))
      + box("Où regarder légalement", links)
      + box("Tu aimeras aussi", reco.length ? `<div class="row grid" id="mg-reco">${mgMix(reco).map(mapAniListMedia).map(card).join("")}</div>` : "");
  }

  async function characterExtras() {
    const id = Number(params.get("id")); if (!id) return;
    const c = (await anilist(`query($id:Int){Character(id:$id){age gender bloodType favourites name{native alternative}}}`, { id })).Character;
    after().innerHTML = box("Fiche rapide", facts([c.name.native, c.age && `Âge : ${c.age}`, c.gender && `Genre : ${({ Male: "masculin", Female: "féminin" })[c.gender] || c.gender}`, c.bloodType && `Groupe sanguin : ${c.bloodType}`, c.favourites && `${c.favourites.toLocaleString("fr-FR")} favoris`, ...(c.name.alternative || []).filter(Boolean).slice(0, 4)]));
  }

  async function homeTrailers() {
    const data = await anilist(`query{Page(perPage:30){media(type:ANIME,sort:TRENDING_DESC,isAdult:false){title{romaji english} coverImage{extraLarge large} trailer{id site}}}}`);
    const picks = mgMix(data.Page.media.filter(m => m.trailer?.site === "youtube" && m.trailer?.id)).slice(0, 3);
    after().innerHTML = box("Bandes-annonces du moment", picks.map(m => { const n = m.title.english || m.title.romaji; return trailerHtml(m.trailer, n, m.coverImage?.extraLarge||m.coverImage?.large||""); }).join(""));
  }

  document.addEventListener("DOMContentLoaded", () => {
    const task = { fiche: workExtras, personnage: characterExtras, index: homeTrailers }[page];
    task?.().catch(() => {});
  });
})();
