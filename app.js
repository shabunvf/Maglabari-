const API = "https://kitsu.app/api/edge";
const ANILIST_API = "https://graphql.anilist.co";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const params = new URLSearchParams(location.search);
const page = document.body.dataset.page;
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch (_) { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (_) { /* Le site reste utilisable si le stockage local est désactivé. */ }
};

const mgMix = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mgNext = (() => { const now = new Date(), i = Math.floor(now.getMonth() / 3) + 1; const year = now.getFullYear() + (i > 3 ? 1 : 0); const season = ["winter", "spring", "summer", "fall"][i % 4]; return { season, year, label: `${["Hiver", "Printemps", "Été", "Automne"][i % 4]} ${year}` }; })();

async function api(path, query = {}) {
  const response = await fetch(`${API}/${path}?${new URLSearchParams(query)}`, {
    headers: { Accept: "application/vnd.api+json" }
  });
  if (!response.ok) throw new Error(`Kitsu : ${response.status}`);
  return response.json();
}

async function anilist(query, variables = {}, retries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(ANILIST_API, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables })
      });
      if (!response.ok) {
        if ((response.status === 429 || response.status >= 500) && attempt < retries) {
          const reset = Number(response.headers.get("X-RateLimit-Reset") || 0);
          const wait = response.status === 429
            ? (reset > 0 ? Math.min(60000, Math.max(5000, reset * 1000 - Date.now() + 250)) : 15000)
            : 700 * (attempt + 1);
          await new Promise(resolve => setTimeout(resolve, wait));
          continue;
        }
        throw new Error(`AniList HTTP ${response.status}`);
      }
      const result = await response.json();
      if (result.errors?.length) throw new Error(result.errors.map(item => item.message).filter(Boolean).join(" · "));
      return result.data;
    } catch (error) {
      lastError = error;
      if (attempt < retries && (error instanceof TypeError || /429|500|502|503|504/i.test(String(error.message)))) {
        const wait = /429/i.test(String(error.message)) ? 15000 : 700 * (attempt + 1);
        await new Promise(resolve => setTimeout(resolve, wait));
        continue;
      }
      break;
    }
  }
  throw lastError || new Error("AniList ne répond pas.");
}

const title = media => media?.attributes?.titles?.fr || media?.attributes?.titles?.en || media?.attributes?.canonicalTitle || "Titre inconnu";
const imageFor = media => media?.attributes?.posterImage?.original || media?.attributes?.posterImage?.large || media?.attributes?.posterImage?.medium || media?.attributes?.coverImage?.original || media?.attributes?.coverImage?.large || "no-image.svg";
const countryNames = {
  JP: "Japon", KR: "Corée du Sud", CN: "Chine", TW: "Taïwan", US: "États-Unis",
  GB: "Royaume-Uni", FR: "France", DE: "Allemagne", IT: "Italie", ES: "Espagne",
  CA: "Canada", AU: "Australie", TH: "Thaïlande", VN: "Viêt Nam", PH: "Philippines",
  SG: "Singapour", MY: "Malaisie", ID: "Indonésie", IN: "Inde", BR: "Brésil"
};

const genreDefinitions = [
  { slug: "action", label: "Action", anilist: "Action", note: "Combats & adrénaline" },
  { slug: "fantasy", label: "Fantasy", anilist: "Fantasy", note: "Magie & mondes légendaires" },
  { slug: "adventure", label: "Aventure", anilist: "Adventure", note: "Exploration & découvertes" },
  { slug: "romance", label: "Romance", anilist: "Romance", note: "Histoires & émotions" },
  { slug: "science-fiction", label: "Science-fiction", anilist: "Sci-Fi", note: "Futur & technologies" },
  { slug: "comedy", label: "Comédie", anilist: "Comedy", note: "Humour & détente" },
  { slug: "horror", label: "Horreur", anilist: "Horror", note: "Mystères & frissons" },
  { slug: "sports", label: "Sport", anilist: "Sports", note: "Défis & compétition" },
  { slug: "mystery", label: "Mystère", anilist: "Mystery", note: "Enquêtes & secrets" },
  { slug: "supernatural", label: "Surnaturel", anilist: "Supernatural", note: "Esprits & phénomènes" }
];

const FRENCH_GENRES = {
  Action: "Action", Adventure: "Aventure", Comedy: "Comédie", Drama: "Drame", Fantasy: "Fantasy",
  Horror: "Horreur", Mystery: "Mystère", Romance: "Romance", "Sci-Fi": "Science-fiction",
  Sports: "Sport", Supernatural: "Surnaturel", Thriller: "Thriller", "Slice of Life": "Tranche de vie",
  Psychological: "Psychologique", Mecha: "Mecha", Music: "Musique", "Mahou Shoujo": "Magical girl"
};
function mapAniListMedia(item) {
  const cover = item.coverImage?.extraLarge || item.coverImage?.large || "no-image.svg";
  const names = { en: item.title?.english || item.title?.romaji || "Titre inconnu", fr: "", ja_jp: item.title?.native || "" };
  const date = item.startDate?.year ? String(item.startDate.year) : "";
  return {
    // Préfixe explicite : cet identifiant appartient à AniList, pas à Kitsu.
    id: `al-${item.id}`, type: item.type === "MANGA" ? "manga" : "anime",
    attributes: {
      idAnilist: item.id, idMal: item.idMal || null,
      titles: names, canonicalTitle: item.title?.english || item.title?.romaji || "Titre inconnu",
      posterImage: { large: cover, medium: cover, small: cover },
      coverImage: { large: cover, original: cover }, bannerImage: item.bannerImage || null,
      startDate: date, subtype: item.format || "",
      status: ({ RELEASING: "current", FINISHED: "finished", NOT_YET_RELEASED: "upcoming", CANCELLED: "cancelled", HIATUS: "hiatus" })[item.status] || item.status || "",
      episodeCount: item.episodes || null, chapterCount: item.chapters || null, volumeCount: item.volumes || null,
      averageRating: item.averageScore ? String(item.averageScore * 10) : null,
      synopsis: item.description || "", genres: item.genres || []
    }
  };
}
async function list(type, query = {}, genreSlug = null) {
  if (genreSlug) {
    const genre = genreDefinitions.find(item => item.slug === genreSlug);
    if (!genre) return { count: 0, items: [] };
    const pageNumber = Math.max(1, Math.floor(Number(query["page[offset]"] || 0) / 20) + 1);
    const search = query["filter[text]"] || null;
    const mediaType = type === "manga" ? "MANGA" : "ANIME";
    const result = await anilist(`query ($page: Int!, $genre: String!, $type: MediaType!, $search: String) {
      Page(page: $page, perPage: 20) {
        pageInfo { hasNextPage }
        media(type: $type, genre: $genre, search: $search, sort: POPULARITY_DESC, isAdult: false) {
          id idMal type title { english romaji native } coverImage { extraLarge large } bannerImage
          startDate { year month day } episodes chapters volumes format status averageScore description(asHtml: false) genres
        }
      }
    }`, { page: pageNumber, genre: genre.anilist, type: mediaType, search });
    const items = (result?.Page?.media || []).map(mapAniListMedia);
    return { count: result?.Page?.pageInfo?.hasNextPage ? pageNumber * 20 + 1 : (pageNumber - 1) * 20 + items.length, items };
  }
  const request = { "page[limit]": 20, include: "categories", ...query };
  const result = await api(type, request);
  const included = result.included || [];
  const banned = new Set(included.filter(category => category.type === "categories" && category.attributes?.slug === "hentai").map(category => category.id));
  const items = (result.data || []).filter(media => {
    const attributes = media.attributes || {};
    const categories = media.relationships?.categories?.data || [];
    return !attributes.nsfw && attributes.ageRating !== "R18" && !categories.some(category => banned.has(category.id));
  });
  return { count: result.meta?.count || items.length, items };
}

function card(media) {
  const type = media.type === "manga" ? "manga" : "anime";
  const href = `fiche.html?type=${type}&id=${encodeURIComponent(media.id)}`;
  const year = media.attributes?.startDate ? ` · ${esc(media.attributes.startDate.slice(0, 4))}` : "";
  const name = title(media);
  return `<a class="card" href="${href}">
    <img src="${esc(imageFor(media))}" data-mg-title="${esc(name)}" data-mg-type="${type}" alt="Affiche de ${esc(name)}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='no-image.svg'">
    <strong>${esc(name)}</strong>
    <small>${type === "manga" ? "Manga" : "Anime"}${year}</small>
  </a>`;
}

const fail = (element, error = null) => {
  if (element) element.innerHTML = `<div class="empty-state"><p>La source de données n’a pas répondu correctement. Cela ne signifie pas forcément que ta connexion est coupée.</p>${error?.message ? `<small class="muted">Détail : ${esc(error.message)}</small>` : `<small class="muted">Tu peux réessayer dans quelques instants.</small>`}<button type="button" class="btn" onclick="location.reload()">Réessayer</button></div>`;
};

function recommendationUrl(type, query = {}, genreSlug = null) {
  const target = new URLSearchParams({ type });
  if (genreSlug) target.set("genre", genreSlug);
  else if (query["filter[status]"] === "current" && query.sort === "-startDate") target.set("collection", "current");
  else if (query["filter[status]"] === "current") target.set("collection", "trending");
  else if (query["filter[status]"] === "upcoming") target.set("collection", "upcoming");
  else if (query["filter[season]"]) {
    target.set("collection", "season");
    target.set("season", query["filter[season]"]);
    target.set("seasonYear", query["filter[seasonYear]"] || String(new Date().getFullYear()));
  } else if (query.sort === "popularityRank") target.set("collection", "popular");
  else if (query.sort === "-startDate") target.set("collection", "recent");
  else if (query.sort === "-userCount") target.set("collection", "trending");
  return `animes.html?${target.toString()}`;
}

async function rows(host, definitions) {
  const genreRows = [];
  for (const [name, type, query, genreSlug] of definitions) {
    const section = document.createElement("section");
    section.className = "content-row";
    const moreUrl = recommendationUrl(type, query, genreSlug);
    section.innerHTML = `<div class="section-heading"><h2>${esc(name)}</h2><a class="more-link" href="${moreUrl}">Voir plus <span aria-hidden="true">→</span></a></div><div class="row"><p class="muted">Chargement…</p></div>`;
    host.appendChild(section);
    const container = section.querySelector(".row");
    if (genreSlug) {
      const definition = genreDefinitions.find(item => item.slug === genreSlug);
      if (definition) genreRows.push({ name, type, query, genreSlug, definition, container });
      else container.innerHTML = `<p class="muted">Catégorie indisponible.</p>`;
    } else {
      list(type, query)
        .then(result => container.innerHTML = mgMix(result.items).map(card).join("") || `<p class="muted">Aucun titre trouvé pour le moment.</p>`)
        .catch(error => fail(container, error));
    }
  }
  // Les catégories sont regroupées dans deux requêtes GraphQL au lieu de lancer dix requêtes séparées.
  // Cela réduit les risques de limitation AniList tout en gardant un vrai filtre de genre.
  for (let offset = 0; offset < genreRows.length; offset += 5) {
    const batch = genreRows.slice(offset, offset + 5);
    const fields = batch.map((entry, index) => `g${index}: Page(page: ${1 + (Math.floor(Date.now() / 3600000) + offset + index) % 4}, perPage: 20) { pageInfo { hasNextPage } media(type: ANIME, genre: ${JSON.stringify(entry.definition.anilist)}, sort: POPULARITY_DESC, isAdult: false) { id idMal type title { english romaji native } coverImage { extraLarge large } bannerImage startDate { year month day } episodes chapters volumes format status averageScore description(asHtml: false) genres } }`).join("\n");
    try {
      const data = await anilist(`query HomeGenreRows { ${fields} }`, {}, 1);
      batch.forEach((entry, index) => {
        const media = data?.[`g${index}`]?.media || [];
        entry.container.innerHTML = mgMix(media).map(mapAniListMedia).map(card).join("") || `<p class="muted">Aucun anime de cette catégorie n'est actuellement référencé.</p>`;
        const representative = media[0];
        const tile = document.querySelector(`[data-genre="${entry.genreSlug}"]`);
        const img = tile?.querySelector("img");
        const candidates = [representative?.coverImage?.extraLarge, representative?.coverImage?.large, representative?.bannerImage].filter((value,index,array) => /^https:\/\//i.test(value || "") && array.indexOf(value) === index);
        if (img && candidates.length) {
          let candidateIndex = 0;
          const showNext = () => {
            if (candidateIndex >= candidates.length) { img.hidden = true; img.removeAttribute("src"); tile.classList.add("image-fallback"); return; }
            img.src = candidates[candidateIndex++];
          };
          img.alt = `Visuel de la catégorie ${entry.definition.label}`; img.hidden = false;
          img.dataset.mgTitle = representative?.title?.english || representative?.title?.romaji || entry.definition.label;
          img.dataset.mgType = "anime";
          img.onerror = showNext;
          tile.classList.add("has-image");
          const placeholder = tile.querySelector(".genre-placeholder"); if (placeholder) placeholder.hidden = true;
          showNext();
        }
      });
    } catch (error) {
      batch.forEach(entry => fail(entry.container, error));
    }
    if (offset + 5 < genreRows.length) await new Promise(resolve => setTimeout(resolve, 1300));
  }
}
async function home() {
  const genreSection = document.createElement("section");
  genreSection.className = "genre-section";
  genreSection.innerHTML = `<div class="section-heading"><div><p class="eyebrow">TROUVE TON PROCHAIN ANIME</p><h2>Explore les univers</h2></div><a href="animes.html">Tout le catalogue <span aria-hidden="true">→</span></a></div>
    <div class="genres">${genreDefinitions.map(genre => `<a class="genre-card" data-genre="${genre.slug}" href="animes.html?genre=${encodeURIComponent(genre.slug)}">
      <span class="genre-photo"><img alt="" loading="lazy" hidden><span class="genre-placeholder">${esc(genre.label.slice(0, 1))}</span></span>
      <strong>${esc(genre.label)}</strong><small>${esc(genre.note || "Découvrir")}</small>
    </a>`).join("")}</div>`;
  $("rows").before(genreSection);
  const discoveryHub = document.createElement("section");
  discoveryHub.className = "discovery-hub";
  discoveryHub.innerHTML = `<a class="hub-card hub-card-characters" href="personnages.html"><span class="hub-icon" aria-hidden="true">✦</span><span class="eyebrow">DOSSIERS & GALERIES</span><strong>Explorer les personnages</strong><small>Biographies, rôles et capacités</small><span class="hub-arrow">Découvrir →</span></a><a class="hub-card hub-card-alt hub-card-community" href="quiz-sondages.html"><span class="hub-icon" aria-hidden="true">◈</span><span class="eyebrow">DÉFIS & COMMUNAUTÉ</span><strong>Quiz & sondages</strong><small>Teste tes connaissances et vote</small><span class="hub-arrow">Participer →</span></a>`;
  $("rows").before(discoveryHub);
  rows($("rows"), [
    ["Nouveautés", "anime", { sort: "-startDate", "filter[status]": "current" }],
    ["Tendances", "anime", { sort: "-userCount", "filter[status]": "current" }],
    ["Les plus populaires", "anime", { sort: "popularityRank" }],
    [mgNext.label, "anime", { "filter[seasonYear]": mgNext.year, "filter[season]": mgNext.season, sort: "-userCount" }],
    ["Action", "anime", { sort: "-userCount" }, "action"],
    ["Fantasy", "anime", { sort: "-userCount" }, "fantasy"],
    ["Aventure", "anime", { sort: "-userCount" }, "adventure"],
    ["Science-fiction", "anime", { sort: "-userCount" }, "science-fiction"],
    ["Romance", "anime", { sort: "-userCount" }, "romance"],
    ["Comédie", "anime", { sort: "-userCount" }, "comedy"],
    ["Horreur et mystère", "anime", { sort: "-userCount" }, "horror"],
    ["Sport", "anime", { sort: "-userCount" }, "sports"],
    ["Mangas populaires", "manga", { sort: "popularityRank" }]
  ]);
  banner().catch(() => { $("hero").hidden = true; });
}

async function banner() {
  const results = await Promise.all([
    list("anime", { sort: "-userCount", "filter[status]": "current" }).catch(() => ({ items: [] })),
    list("anime", { sort: "popularityRank" }).catch(() => ({ items: [] })),
    list("anime", { sort: "-userCount", "filter[status]": "upcoming" }).catch(() => ({ items: [] })),
    list("manga", { sort: "-userCount", "filter[status]": "current" }).catch(() => ({ items: [] }))
  ]);
  const all = [];
  results.forEach(result => (result.items || []).forEach(media => {
    if ((media.attributes?.coverImage || media.attributes?.posterImage) && !all.some(item => item.type === media.type && item.id === media.id)) all.push(media);
  }));
  all.sort(() => Math.random() - 0.5);
  const host = $("hero");
  if (!all.length) { host.hidden = true; return; }
  host.classList.add("hero-showcase");
  const visible = mgMix(all).slice(0, 6);
  host.innerHTML = visible.map((media, index) => {
    const cover = media.attributes?.coverImage || media.attributes?.posterImage || {};
    const image = cover.original || cover.large || imageFor(media);
    const poster = imageFor(media);
    const name = title(media);
    const japanese = media.attributes?.titles?.ja_jp || media.attributes?.titles?.en_jp || (media.type === "manga" ? "注目のマンガ" : "注目のアニメ");
    const description = String(media.attributes?.synopsis || media.attributes?.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const excerpt = description.length > 155 ? `${description.slice(0, 152).trim()}…` : description;
    const safeImage = esc(image).replace(/'/g, "%27");
    return `<article class="slide${index ? "" : " on"}" aria-hidden="${index ? "true" : "false"}">
      <div class="hero-backdrop" style="background-image:url('${safeImage}')" aria-hidden="true"></div>
      <div class="hero-red-orb" aria-hidden="true"></div>
      <div class="hero-art"><img src="${safeImage}" alt="Illustration de ${esc(name)}" loading="${index ? "lazy" : "eager"}" onerror="this.onerror=null;this.src='${esc(poster)}'"></div>
      <div class="hero-copy">
        <p class="hero-japanese" lang="ja">${esc(japanese)}</p>
        <p class="hero-kicker">${media.type === "manga" ? "MANGA À DÉCOUVRIR" : "ANIME À DÉCOUVRIR"} <span>／ MAGLABARI</span></p>
        <h1>${esc(name)}</h1>
        ${excerpt ? `<p class="hero-description">${esc(excerpt)}</p>` : `<p class="hero-description">Découvre l’univers, les personnages et les informations de cette œuvre sur MAGLABARI.</p>`}
        <a class="btn hero-cta" href="fiche.html?type=${media.type === "manga" ? "manga" : "anime"}&id=${encodeURIComponent(media.id)}">Explorer la fiche <span aria-hidden="true">↗</span></a>
      </div>
    </article>`;
  }).join("") + `<div class="hero-bottom"><div class="hero-bottom-heading"><span>À DÉCOUVRIR</span><span class="hero-bottom-note">SÉLECTION MAGLABARI</span></div><div class="hero-picks">${visible.map((media, index) => `<button class="hero-pick${index ? "" : " active"}" type="button" data-i="${index}" aria-label="Afficher ${esc(title(media))}" aria-pressed="${index === 0}"><img src="${esc(imageFor(media))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'"><span>${esc(title(media))}</span></button>`).join("")}</div></div>`;
  const slides = host.querySelectorAll(".slide");
  const picksButtons = host.querySelectorAll(".hero-pick");
  let current = 0;
  let timer;
  const show = index => {
    current = index;
    slides.forEach((slide, position) => {
      slide.classList.toggle("on", position === current);
      slide.setAttribute("aria-hidden", String(position !== current));
      slide.inert = position !== current;
    });
    picksButtons.forEach((button, position) => {
      button.classList.toggle("active", position === current);
      button.setAttribute("aria-pressed", String(position === current));
    });
  };
  const play = () => {
    clearInterval(timer);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      timer = setInterval(() => { if (!document.hidden) show((current + 1) % slides.length); }, 7000);
    }
  };
  host.querySelector(".hero-picks").addEventListener("click", event => {
    const button = event.target.closest("[data-i]");
    if (!button) return;
    show(Number(button.dataset.i));
    play();
  });
  show(0);
  play();
}
async function wiki(media) {
  const normalize = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)/g, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const names = [media.titles?.en, media.titles?.en_jp, media.titles?.ja_jp, media.canonicalTitle].filter(Boolean);
  for (const name of new Set(names)) {
    const query = new URLSearchParams({
      action: "query", format: "json", origin: "*", generator: "search",
      gsrsearch: `${name} manga anime`, gsrlimit: 6,
      prop: "extracts", exintro: 1, explaintext: 1, exlimit: 6
    });
    const response = await fetch(`https://fr.wikipedia.org/w/api.php?${query}`);
    if (!response.ok) continue;
    const pages = Object.values((await response.json()).query?.pages || {});
    const hit = pages.find(candidate => names.some(value => normalize(value) === normalize(candidate.title)) && /manga|anime|animation|light novel/i.test(candidate.extract || ""));
    if (hit) return hit;
  }
  return null;
}

function normalizeTitle(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "");
}

function matchScore(kitsuMedia, aniMedia) {
  const wanted = [
    kitsuMedia.titles?.en, kitsuMedia.titles?.en_jp, kitsuMedia.titles?.ja_jp,
    kitsuMedia.titles?.fr, kitsuMedia.canonicalTitle
  ].filter(Boolean).map(normalizeTitle);
  const available = [aniMedia.title?.english, aniMedia.title?.romaji, aniMedia.title?.native].filter(Boolean).map(normalizeTitle);
  let best = 0;
  for (const left of wanted) for (const right of available) {
    if (!left || !right) continue;
    if (left === right) best = Math.max(best, 1);
    else if (Math.min(left.length, right.length) > 7 && (left.includes(right) || right.includes(left))) best = Math.max(best, 0.82);
    else {
      const a = new Set(left.match(/[a-z0-9]{2,}/g) || []);
      const b = new Set(right.match(/[a-z0-9]{2,}/g) || []);
      const intersection = [...a].filter(token => b.has(token)).length;
      const union = new Set([...a, ...b]).size;
      if (union) best = Math.max(best, intersection / union);
    }
  }
  return best;
}

const MEDIA_DETAIL_QUERY = `query ($search: String!, $type: MediaType!) {
  Page(page: 1, perPage: 8) {
    media(search: $search, type: $type, isAdult: false) {
      id idMal type
      title { english romaji native }
      bannerImage
      coverImage { extraLarge large }
      description(asHtml: false)
      countryOfOrigin
      format episodes chapters volumes season seasonYear startDate { year }
      genres
      characters(sort: [ROLE, RELEVANCE], page: 1, perPage: 15) {
        edges { role node { id name { full } image { large } description(asHtml: false) siteUrl } }
      }
      staff(sort: [RELEVANCE], page: 1, perPage: 25) {
        edges { role node { id name { full } image { large } description(asHtml: false) dateOfBirth { year month day } homeTown yearsActive siteUrl } }
      }
      relations {
        edges { relationType node { id type title { english romaji } format episodes chapters volumes season seasonYear startDate { year } coverImage { large } siteUrl } }
      }
    }
  }
}`;

const SOURCE_STAFF_QUERY = `query ($id: Int!) {
  Media(id: $id, type: MANGA) {
    title { english romaji }
    staff(sort: [RELEVANCE], page: 1, perPage: 25) {
      edges { role node { id name { full } image { large } description(asHtml: false) dateOfBirth { year month day } homeTown yearsActive siteUrl } }
    }
  }
}`;

async function getAniListDetails(kitsuAttributes, type) {
  const search = kitsuAttributes.titles?.en || kitsuAttributes.canonicalTitle || kitsuAttributes.titles?.en_jp;
  if (!search) return null;
  const result = await anilist(MEDIA_DETAIL_QUERY, { search, type: type === "manga" ? "MANGA" : "ANIME" });
  const media = result.Page?.media || [];
  const best = media.map(item => ({ item, score: matchScore(kitsuAttributes, item) })).sort((a, b) => b.score - a.score)[0];
  if (!best || best.score < 0.78) return null;
  return best.item;
}

function roleName(role) {
  return ({ MAIN: "Personnage principal", SUPPORTING: "Personnage secondaire", BACKGROUND: "Apparition" })[role] || "Personnage";
}

function shortText(value, max = 360) {
  const clean = String(value || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Description non disponible.";
  return clean.length > max ? `${clean.slice(0, max).trim()}…` : clean;
}

function renderCharacters(media) {
  const host = $("characters");
  const edges = media?.characters?.edges || [];
  const important = edges.filter(edge => edge.node?.name?.full)
    .sort((a, b) => (a.role === "MAIN" ? 0 : 1) - (b.role === "MAIN" ? 0 : 1))
    .slice(0, 10);
  if (!important.length) {
    host.innerHTML = `<h2>Personnages importants</h2><p class="muted">Les personnages ne sont pas encore référencés dans la base de données complémentaire.</p>`;
    return;
  }
  host.innerHTML = `<h2>Personnages importants</h2><p class="section-intro">Les figures principales qui donnent vie à cette histoire.</p>
    <div class="character-grid">${important.map(edge => {
      const character = edge.node;
      const description = shortText(character.description, 330);
      return `<article class="character-card">
        <img src="${esc(character.image?.large || "no-image.svg")}" alt="Portrait de ${esc(character.name.full)}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'">
        <div class="character-copy"><span class="role-label">${esc(roleName(edge.role))}</span><h3>${esc(character.name.full)}</h3>
        <p>${esc(description)}</p><a href="personnage.html?id=${Number(character.id)}">Voir le dossier complet ↗</a>${character.siteUrl ? ` · <a href="${esc(character.siteUrl)}" target="_blank" rel="noopener">AniList</a>` : ""}</div>
      </article>`;
    }).join("")}</div>
    <p class="source-note">Fiches des personnages : AniList.</p>`;
}

function creatorRoleIsRelevant(role, type) {
  const text = String(role || "").toLowerCase().trim();
  const authorTerms = /original creator|original author|original story|original work|original concept|story\s*(?:&|and)\s*art|(^|[\s/])story($|[\s/])|(^|[\s/])author($|[\s/])|writer|manga artist|creator|原作/;
  if (authorTerms.test(text)) return true;
  if (type === "manga" && /(^|[\s/&])art($|[\s/&])|illustrat/.test(text)) return true;
  return type === "anime" && /series composition|screenplay|script|composition series/i.test(text);
}

function gatherCreators(media, type) {
  const edges = media?.staff?.edges || [];
  const grouped = new Map();
  edges.filter(edge => edge.node?.name?.full && creatorRoleIsRelevant(edge.role, type)).forEach(edge => {
    const key = edge.node.id || edge.node.name.full;
    if (!grouped.has(key)) grouped.set(key, { ...edge.node, roles: [] });
    grouped.get(key).roles.push(edge.role);
  });
  return [...grouped.values()].slice(0, 5);
}

function formatBirthDate(date) {
  if (!date || (!date.year && !date.month && !date.day)) return "Non renseignée";
  const parts = [];
  if (date.day) parts.push(String(date.day).padStart(2, "0"));
  if (date.month) parts.push(String(date.month).padStart(2, "0"));
  if (date.year) parts.push(String(date.year));
  return parts.join("/") || "Non renseignée";
}

async function wikidataBiography(name) {
  const searchParams = new URLSearchParams({
    action: "wbsearchentities", search: name, language: "en", format: "json", limit: 8, origin: "*"
  });
  const searchResponse = await fetch(`${WIKIDATA_API}?${searchParams}`);
  if (!searchResponse.ok) return null;
  const matches = (await searchResponse.json()).search || [];
  const exact = matches.filter(item => normalizeTitle(item.label) === normalizeTitle(name));
  // On évite d'attribuer les informations d'une personne homonyme au mauvais auteur.
  if (exact.length !== 1) return null;
  const entityId = exact[0].id;
  const entityParams = new URLSearchParams({ action: "wbgetentities", ids: entityId, props: "claims", format: "json", origin: "*" });
  const entityResponse = await fetch(`${WIKIDATA_API}?${entityParams}`);
  if (!entityResponse.ok) return null;
  const entity = (await entityResponse.json()).entities?.[entityId];
  const claims = entity?.claims || {};
  const firstId = property => claims[property]?.[0]?.mainsnak?.datavalue?.value?.id || null;
  const ids = [firstId("P27"), firstId("P19")].filter(Boolean);
  const birthClaim = claims.P569?.[0]?.mainsnak?.datavalue?.value?.time;
  const birth = birthClaim ? birthClaim.match(/^[+]?([0-9]{4})-([0-9]{2})-([0-9]{2})/) : null;
  let labels = {};
  if (ids.length) {
    const labelParams = new URLSearchParams({ action: "wbgetentities", ids: [...new Set(ids)].join("|"), props: "labels", languages: "fr|en", format: "json", origin: "*" });
    const labelResponse = await fetch(`${WIKIDATA_API}?${labelParams}`);
    if (labelResponse.ok) labels = (await labelResponse.json()).entities || {};
  }
  const labelFor = id => labels[id]?.labels?.fr?.value || labels[id]?.labels?.en?.value || "";
  return {
    nationality: firstId("P27") ? labelFor(firstId("P27")) : "",
    birthplace: firstId("P19") ? labelFor(firstId("P19")) : "",
    birthDate: birth ? `${birth[3]}/${birth[2]}/${birth[1]}` : "",
    url: `https://www.wikidata.org/wiki/${entityId}`
  };
}

function renderCreators(creators, type, sourceTitle = "") {
  const host = $("creators");
  if (!creators.length) {
    host.innerHTML = `<h2>${type === "manga" ? "Auteur et autrice" : "Auteur et créateurs"}</h2>
      <p class="muted">Aucun profil d'auteur ou de créateur suffisamment fiable n'est disponible pour cette fiche.</p>`;
    return;
  }
  const sourceNote = sourceTitle ? `<p class="section-intro">Création de l'œuvre source : ${esc(sourceTitle)}.</p>` : `<p class="section-intro">Portraits et informations biographiques des personnes à l'origine de l'œuvre.</p>`;
  host.innerHTML = `<h2>${type === "manga" ? "Auteur et autrice" : "Auteur et créateurs"}</h2>${sourceNote}
    <div class="creator-grid">${creators.map(person => `<article class="creator-card" data-creator="${esc(person.id || "")}">
      <img src="${esc(person.image?.large || "no-image.svg")}" alt="Portrait de ${esc(person.name.full)}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'">
      <div class="creator-copy"><h3>${esc(person.name.full)}</h3><p class="creator-role">${esc([...new Set(person.roles)].join(" · "))}</p>
        <dl class="creator-facts">
          <dt>Date de naissance</dt><dd class="creator-birth">${esc(formatBirthDate(person.dateOfBirth))}</dd>
          <dt>Lieu d'origine</dt><dd class="creator-place">${esc(person.homeTown || "Non renseigné")}</dd>
          <dt>Pays / nationalité</dt><dd class="creator-country">Recherche des informations…</dd>
          <dt>Activité</dt><dd>${person.yearsActive?.length ? esc(person.yearsActive.join(" – ")) : "Non renseignée"}</dd>
        </dl>
        ${person.description ? `<p class="creator-bio">${esc(shortText(person.description, 400))}</p>` : ""}
        ${person.siteUrl ? `<a href="${esc(person.siteUrl)}" target="_blank" rel="noopener">Profil AniList ↗</a>` : ""}
      </div>
    </article>`).join("")}</div>
    <p class="source-note">Biographies : AniList. Les informations de nationalité et de naissance sont ajoutées uniquement lorsqu'une correspondance publique exacte est trouvée sur Wikidata.</p>`;
  creators.forEach(async person => {
    const result = await wikidataBiography(person.name.full).catch(() => null);
    const article = [...host.querySelectorAll(".creator-card")].find(item => item.dataset.creator === String(person.id || ""));
    if (!article || !result) {
      if (article) article.querySelector(".creator-country").textContent = "Non renseigné";
      return;
    }
    const birth = article.querySelector(".creator-birth");
    const place = article.querySelector(".creator-place");
    const country = article.querySelector(".creator-country");
    if (birth && birth.textContent === "Non renseignée" && result.birthDate) birth.textContent = result.birthDate;
    if (place && place.textContent === "Non renseigné" && result.birthplace) place.textContent = result.birthplace;
    if (country) country.innerHTML = `${esc(result.nationality || "Non renseigné")} <a class="quiet-link" href="${esc(result.url)}" target="_blank" rel="noopener">Source</a>`;
  });
}

async function translateSynopsisToFrench(original) {
  const story = $("story");
  if (!story || !original) return;
  const clean = String(original).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return;
  const cacheKey = `mg_fr_synopsis_${normalizeTitle(clean.slice(0, 90))}`;
  let translated = read(cacheKey, null);
  if (!translated) {
    try {
      const chunks = [];
      let rest = clean;
      while (rest.length) {
        let cut = Math.min(430, rest.length);
        if (cut < rest.length) { const space = rest.lastIndexOf(" ", cut); if (space > 250) cut = space; }
        chunks.push(rest.slice(0, cut)); rest = rest.slice(cut).trimStart();
      }
      const outputs = [];
      for (const chunk of chunks.slice(0, 12)) {
        const query = new URLSearchParams({ q: chunk, langpair: "en|fr" });
        const response = await fetch(`https://api.mymemory.translated.net/get?${query}`);
        if (!response.ok) throw new Error("Traduction indisponible");
        const data = await response.json();
        const value = data?.responseData?.translatedText;
        if (!value || data?.responseStatus >= 400) throw new Error("Traduction indisponible");
        outputs.push(value.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      }
      translated = outputs.join(" ");
      write(cacheKey, translated);
    } catch (_) { translated = null; }
  }
  const note = $("story-translation-note");
  const textNode = $("story-summary");
  if (textNode) textNode.textContent = translated || clean;
  const toggle = $("story-toggle-original");
  if (toggle) {
    toggle.hidden = !translated;
    toggle.onclick = () => {
      const showingOriginal = toggle.dataset.original === "true";
      if (textNode) textNode.textContent = showingOriginal ? translated : clean;
      toggle.dataset.original = String(!showingOriginal);
      toggle.textContent = showingOriginal ? "Afficher le résumé original" : "Afficher la version française";
    };
  }
  if (note) note.textContent = translated ? "Résumé traduit automatiquement en français · Source : AniList / Kitsu. Tu peux afficher le texte original." : "La traduction automatique n'a pas répondu ; le résumé original est affiché. Utilise le lien de traduction externe si nécessaire.";
}

function showStoryFallback(media, attributes) {
  const story = $("story");
  const description = attributes?.synopsis || media?.description?.replace(/<[^>]*>/g, " ").trim();
  if (!story || !description) return;
  story.innerHTML = `<h2>L'histoire</h2><p id="story-summary">${esc(description)}</p><button class="translate-toggle" id="story-toggle-original" type="button" hidden>Afficher le résumé original</button><p class="source-note" id="story-translation-note">Chargement de la traduction française…</p>`;
  translateSynopsisToFrench(description);
}

async function detail() {
  const host = $("detail");
  const type = params.get("type") === "manga" ? "manga" : "anime";
  const id = params.get("id");
  if (!/^(?:\d+|al-\d+)$/.test(id || "")) return fail(host, new Error("Identifiant de fiche invalide."));
  try {
    const aniListMatch = /^al-(\d+)$/.exec(id);
    let media;
    if (aniListMatch) {
      const directQuery = `query ($id: Int!, $type: MediaType!) { Media(id: $id, type: $type) { id idMal type title { english romaji native } coverImage { extraLarge large } bannerImage startDate { year month day } episodes chapters volumes format status averageScore description(asHtml: false) genres } }`;
      const direct = await anilist(directQuery, { id: Number(aniListMatch[1]), type: type === "manga" ? "MANGA" : "ANIME" });
      media = direct?.Media ? mapAniListMedia(direct.Media) : null;
    } else {
      media = (await api(`${type}/${id}`)).data;
    }
    if (!media) return fail(host, new Error("Fiche absente de la base consultée."));
    const attributes = media.attributes || {};
    if (attributes.nsfw || attributes.ageRating === "R18") {
      host.innerHTML = `<p class="muted">Cette fiche n'est pas disponible.</p>`;
      return;
    }
    const key = `${type}:${id}`;
    const favorites = () => read("mg_favs", []);
    const hasFavorite = () => favorites().some(item => item.type === type && String(item.id) === String(id));
    const notes = read("mg_notes", {});
    const status = {
      current: "En cours", finished: "Terminé", upcoming: "À venir",
      tba: "À confirmer", unreleased: "Pas encore sorti"
    }[attributes.status] || attributes.status;
    const format = ({ TV: "Série télévisée", movie: "Film", MOVIE: "Film", OVA: "OAV", ONA: "Animation en ligne", special: "Épisode spécial", SPECIAL: "Épisode spécial", music: "Clip musical", MUSIC: "Clip musical", manga: "Manga", MANHWA: "Manhwa", novel: "Roman" })[attributes.subtype] || attributes.subtype;
    const info = [
      ["Titre japonais", attributes.titles?.ja_jp], ["Format", format],
      ["Statut", status], ["Début", attributes.startDate], ["Fin", attributes.endDate],
      ["Épisodes", attributes.episodeCount], ["Chapitres", attributes.chapterCount],
      ["Tomes", attributes.volumeCount],
      ["Note Kitsu", attributes.averageRating && `${(attributes.averageRating / 10).toFixed(1)}/10`]
    ].filter(entry => entry[1]);
    document.title = `${title(media)} — MAGLABARI`;
    host.innerHTML = `${attributes.coverImage ? `<img class="wide" src="${esc(attributes.coverImage.large || attributes.coverImage.original || "no-image.svg")}" alt="Illustration de ${esc(title(media))}" onerror="this.onerror=null;this.src='no-image.svg'">` : ""}
      <div class="detail-head"><img class="detail-poster" src="${esc(imageFor(media))}" alt="Affiche de ${esc(title(media))}" onerror="this.onerror=null;this.src='no-image.svg'">
        <div class="detail-intro"><p class="eyebrow">${type === "manga" ? "FICHE MANGA" : "FICHE ANIME"}</p><h1>${esc(title(media))}</h1>
          <div class="detail-actions"><button class="btn" id="fav" type="button"></button>
            <label class="rating-control">Ma note <select id="note"><option value="">–</option>${[10,9,8,7,6,5,4,3,2,1].map(value => `<option value="${value}" ${notes[key] == value ? "selected" : ""}>${value}/10</option>`).join("")}</select></label>
          </div><p class="muted">${esc(attributes.titles?.ja_jp || attributes.titles?.en_jp || "")}</p>
        </div>
      </div>
      <section class="detail-launchpad" id="detail-launchpad" aria-label="Explorer cette œuvre">
        <div class="section-heading"><div><p class="eyebrow">EXPLORER CET UNIVERS</p><h2>Tout le dossier</h2></div></div>
        <div class="detail-launch-grid">
          ${type === "anime" ? `<a class="detail-launch-card" data-tool="saisons" href="saisons.html?worktitle=${encodeURIComponent(title(media))}&worktype=${type}"><span>▣</span><strong>Saisons</strong><small>Saisons, parties, sorties et thèmes musicaux</small></a><a class="detail-launch-card" data-tool="episodes" href="episodes.html?worktitle=${encodeURIComponent(title(media))}&worktype=${type}"><span>▶</span><strong>Épisodes</strong><small>Titres, dates, notes et classements</small></a>` : `<a class="detail-launch-card" data-tool="chapitres" href="chapitres.html?worktitle=${encodeURIComponent(title(media))}&worktype=${type}"><span>▤</span><strong>Chapitres</strong><small>Index des chapitres et progression</small></a><a class="detail-launch-card" data-tool="tomes" href="tomes.html?worktitle=${encodeURIComponent(title(media))}&worktype=${type}"><span>▥</span><strong>Tomes</strong><small>Volumes, couvertures et dates connues</small></a>`}
          <a class="detail-launch-card" data-tool="personnages" href="personnages.html?worktitle=${encodeURIComponent(attributes.titles?.en || attributes.canonicalTitle || title(media))}&worktype=${type}"><span>✦</span><strong>Personnages</strong><small>Uniquement les personnages de cette œuvre</small></a>
          <a class="detail-launch-card" data-tool="studio" href="studio.html?worktitle=${encodeURIComponent(title(media))}&worktype=${type}"><span>◈</span><strong>Studio</strong><small>Page dédiée aux studios de production</small></a>
          <a class="detail-launch-card" data-tool="auteur" href="auteur.html?worktitle=${encodeURIComponent(title(media))}&worktype=${type}"><span>✎</span><strong>Auteur</strong><small>Biographie et œuvres de l'auteur</small></a>
          <a class="detail-launch-card" data-tool="quiz" href="quiz-anime.html?anime=${encodeURIComponent(title(media))}"><span>❖</span><strong>Quiz</strong><small>Défi dédié à cet univers</small></a>
          <a class="detail-launch-card" data-tool="sondages" href="sondages-anime.html?universe=${encodeURIComponent(title(media))}"><span>◉</span><strong>Sondages</strong><small>Votes associés à cet univers</small></a>
          <a class="detail-launch-card" data-tool="actualites" href="actualites.html?search=${encodeURIComponent(title(media))}"><span>▧</span><strong>Actualités</strong><small>Annonces concernant cette œuvre</small></a>
          ${type === "anime" ? `<a class="detail-launch-card" data-tool="manga" href="animes.html?type=manga&q=${encodeURIComponent(title(media))}"><span>▤</span><strong>Manga associé</strong><small>Retrouver le manga source lorsqu'il existe</small></a>` : ""}
        </div>
      </section>
      <section class="detail-section" id="story"><h2>L'histoire</h2><p id="story-summary">${esc(attributes.synopsis || "Le résumé détaillé sera affiché ici lorsqu'il est disponible dans les bases de données.")}</p><button class="translate-toggle" id="story-toggle-original" type="button" hidden>Afficher le résumé original</button><p class="source-note" id="story-translation-note">Préparation de la version française…</p></section>
      <section class="detail-section"><h2>Informations</h2><dl class="facts">${info.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join("")}</dl></section>
      <section class="detail-section" id="extra-info"><p class="muted">Chargement des genres et du pays d'origine…</p></section>
      <section class="detail-section" id="work-guide" hidden></section>
      <section class="detail-section" id="characters" hidden></section>
      <section class="detail-section" id="creators" hidden></section>
      ${/^[\w-]+$/.test(attributes.youtubeVideoId || "") ? `<p><a class="btn" href="https://www.youtube.com/watch?v=${esc(attributes.youtubeVideoId)}" target="_blank" rel="noopener">Voir la bande-annonce ↗</a></p>` : ""}
      <div id="watch"></div><div id="eps"></div>`;

    const favoriteButton = $("fav");
    const updateFavoriteButton = () => favoriteButton.textContent = hasFavorite() ? "♥ Dans ma liste" : "♡ Ajouter à ma liste";
    updateFavoriteButton();
    favoriteButton.onclick = () => {
      const next = hasFavorite()
        ? favorites().filter(item => !(item.type === type && String(item.id) === String(id)))
        : [...favorites(), { type, id, attributes: { canonicalTitle: title(media), posterImage: attributes.posterImage, startDate: attributes.startDate } }];
      write("mg_favs", next);
      updateFavoriteButton();
    };
    $("note").onchange = event => {
      const next = read("mg_notes", {});
      next[key] = event.target.value;
      write("mg_notes", next);
    };

    const enrichment = getAniListDetails(attributes, type).catch(() => null);
    enrichment.then(async extra => {
      if (extra) {
        const workId = Number(extra.id) || 0;
        const workType = type;
        const pageIds = { saisons: "saisons.html", episodes: "episodes.html", personnages: "personnages.html", studio: "studio.html", auteur: "auteur.html", chapitres: "chapitres.html", tomes: "tomes.html" };
        Object.entries(pageIds).forEach(([tool, file]) => {
          const link = document.querySelector(`[data-tool="${tool}"]`);
          if (!link || (type === "anime" && ["chapitres", "tomes"].includes(tool)) || (type === "manga" && ["saisons", "episodes"].includes(tool))) return;
          const target = new URL(file, location.href);
          target.searchParams.set("workid", String(workId));
          target.searchParams.set("worktype", workType);
          target.searchParams.set("worktitle", title(media));
          link.href = target.href;
        });
        const country = countryNames[extra.countryOfOrigin] || extra.countryOfOrigin || "Non renseigné";
        $("extra-info").innerHTML = `<h2>Univers et origine</h2><div class="detail-tags">${(extra.genres || []).map(genre => `<span>${esc(FRENCH_GENRES[genre] || genre)}</span>`).join("")}</div>
          <p><strong>Pays d'origine :</strong> ${esc(country)}</p><p class="source-note">Informations complémentaires : <a href="https://anilist.co/${type === "manga" ? "manga" : "anime"}/${extra.id}" target="_blank" rel="noopener">AniList ↗</a></p>`;
        showStoryFallback(extra, attributes);
        renderCharacters(extra);
        if (window.maglabariRenderWorkGuide) window.maglabariRenderWorkGuide(extra, type, attributes);
        let creators = gatherCreators(extra, type);
        let sourceTitle = "";
        if (!creators.length && type === "anime") {
          const sourceRelation = extra.relations?.edges?.find(edge => edge.node?.type === "MANGA" && /SOURCE/i.test(edge.relationType || ""));
          if (sourceRelation?.node?.id) {
            try {
              const source = (await anilist(SOURCE_STAFF_QUERY, { id: sourceRelation.node.id })).Media;
              creators = gatherCreators(source, "manga");
              sourceTitle = sourceRelation.node.title?.english || sourceRelation.node.title?.romaji || source?.title?.romaji || "";
            } catch (_) { /* La fiche anime reste utilisable sans l'œuvre source. */ }
          }
        }
        renderCreators(creators, type, sourceTitle);
      } else {
        if (attributes.synopsis) translateSynopsisToFrench(attributes.synopsis);
        $("extra-info").innerHTML = `<h2>Univers et origine</h2><p class="muted">Les informations complémentaires ne sont pas disponibles pour cette fiche.</p>`;
        $("characters").innerHTML = `<h2>Personnages importants</h2><p class="muted">Aucun profil complémentaire n'a été trouvé.</p>`;
        if (window.maglabariRenderWorkGuide) window.maglabariRenderWorkGuide(null, type, attributes);
        $("creators").innerHTML = `<h2>${type === "manga" ? "Auteur et autrice" : "Auteur et créateurs"}</h2><p class="muted">Aucun profil complémentaire n'a été trouvé.</p>`;
      }
    });

    if (!attributes.synopsis) {
      wiki(attributes).then(article => {
        if (article && !$("story").textContent.includes("Traduire le résumé")) {
          $("story").innerHTML = `<h2>L'histoire</h2><p>${esc(article.extract || "Résumé non disponible.")}</p>
            <p class="source-note">Source : <a href="https://fr.wikipedia.org/?curid=${Number(article.pageid)}" target="_blank" rel="noopener">${esc(article.title)}, Wikipédia</a>, licence <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.fr" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>`;
        }
      }).catch(() => {});
    }

    if (/^al-\d+$/.test(id)) {
      $("watch").innerHTML = `<section class="detail-section"><h2>${type === "manga" ? "Où lire légalement" : "Où regarder légalement"}</h2><p class="muted">Les liens de diffusion ne sont pas liés à cette fiche AniList. Consulte les éditeurs et diffuseurs officiels de ton pays.</p><div class="detail-tags language-tags"><span>VF : à vérifier</span><span>VOSTFR : à vérifier</span><span>VO : à vérifier</span></div></section>`;
    } else api(`${type}/${id}/streaming-links`, { include: "streamer" }).then(result => {
      const links = (result.data || []).filter(link => /^https?:\/\//.test(link.attributes?.url || "")).map(link => {
        const streamerId = link.relationships?.streamer?.data?.id;
        const streamer = result.included?.find(item => item.id === streamerId);
        return `<a class="chip" href="${esc(link.attributes.url)}" target="_blank" rel="noopener">${esc(streamer?.attributes?.siteName || (type === "manga" ? "Lire / découvrir" : "Voir où regarder"))}</a>`;
      });
      $("watch").innerHTML = `<section class="detail-section"><h2>${type === "manga" ? "Où lire / découvrir légalement" : "Où regarder légalement"}</h2>${links.length ? links.join("") : `<p class="muted">Aucun lien de plateforme n'est référencé actuellement pour cette fiche. Consulte les éditeurs et diffuseurs officiels de ton pays.</p>`}<div class="detail-tags language-tags"><span>VF : disponibilité à vérifier</span><span>VOSTFR : disponibilité à vérifier</span><span>VO : disponibilité à vérifier</span></div><p class="muted">Les langues et catalogues changent selon le pays ; vérifie la fiche de l'offre avant de commencer.</p></section>`;
    }).catch(() => {
      $("watch").innerHTML = `<section class="detail-section"><h2>${type === "manga" ? "Où lire légalement" : "Où regarder légalement"}</h2><p class="muted">Les liens de diffusion ne sont pas disponibles pour le moment. Vérifie les services officiels et les éditeurs de ton pays.</p></section>`;
    });
    if (type === "anime") {
      const total = Number(attributes.episodeCount) || 0;
      const drawEpisodes = () => {
        const seen = read("mg_seen", {})[id] || [];
        $("eps").innerHTML = total ? `<section class="detail-section"><h2>Ma progression</h2><p>Épisodes vus : <strong>${seen.length}/${total}</strong></p><progress max="${total}" value="${Math.min(seen.length, total)}"></progress>
          <div class="eps">${Array.from({ length: total }, (_, index) => `<button data-e="${index + 1}" aria-pressed="${seen.includes(index + 1)}">${index + 1}</button>`).join("")}</div></section>` : "";
      };
      drawEpisodes();
      $("eps").onclick = event => {
        const episode = Number(event.target.dataset.e);
        if (!episode) return;
        const all = read("mg_seen", {});
        const seen = new Set(all[id] || []);
        seen.has(episode) ? seen.delete(episode) : seen.add(episode);
        all[id] = [...seen].sort((a, b) => a - b);
        write("mg_seen", all);
        drawEpisodes();
      };
    }
  } catch (error) {
    fail(host, error);
  }
}

const AIRING_SCHEDULE_QUERY = `query WeeklyAnimeReleases($start: Int!, $end: Int!) {
  Page(page: 1, perPage: 50) {
    airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, notYetAired: true, sort: TIME) {
      id airingAt episode
      media { id isAdult title { romaji english } coverImage { large extraLarge } siteUrl format }
    }
  }
}`;

function abidjanDate(timestamp, options) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Abidjan", ...options }).format(new Date(timestamp * 1000));
}

function calendarEscape(value) {
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function downloadReminder(item) {
  const start = new Date(item.airingAt * 1000);
  const end = new Date(start.getTime() + 30 * 60000);
  const icsDate = date => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const animeTitle = item.media.title.english || item.media.title.romaji || "Sortie d'anime";
  const summary = `${animeTitle} — épisode ${item.episode}`;
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MAGLABARI//Sorties Anime//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:maglabari-${item.id}@maglabari`, `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${calendarEscape(summary)}`,
    `DESCRIPTION:${calendarEscape(`Sortie prévue selon AniList. Horaire affiché en heure de Côte d’Ivoire. ${item.media.siteUrl || ""}`)}`,
    "BEGIN:VALARM", "TRIGGER:-PT10M", "ACTION:DISPLAY", `DESCRIPTION:${calendarEscape(`Dans 10 minutes : ${summary}`)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR"
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `rappel-maglabari-${item.id}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function weeklyReleases(host) {
  if (!host) return;
  host.className = "weekly-section";
  host.innerHTML = `<div class="section-heading"><div><p class="eyebrow">PROGRAMME HEBDOMADAIRE</p><h2>Sorties de la semaine</h2></div><span class="timezone-note">Heure de Côte d’Ivoire · GMT</span></div><p class="muted">Chargement des horaires de diffusion…</p>`;
  try {
    // Africa/Abidjan est UTC+0 : les bornes UTC correspondent aux dates locales ivoiriennes.
    const now = new Date();
    const dayOfWeek = now.getUTCDay();
    const mondayOffset = (dayOfWeek + 6) % 7;
    const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - mondayOffset));
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const start = Math.floor(now.getTime() / 1000) - 60;
    const end = Math.floor(weekEnd.getTime() / 1000) - 1;
    const data = await anilist(AIRING_SCHEDULE_QUERY, { start, end });
    const releases = (data?.Page?.airingSchedules || []).filter(item => item.media && !item.media.isAdult);
    const dateRange = `${abidjanDate(Math.floor(weekStart.getTime() / 1000), { day: "numeric", month: "long" })} – ${abidjanDate(Math.floor((weekEnd.getTime() - 1) / 1000), { day: "numeric", month: "long", year: "numeric" })}`;
    const heading = `<div class="section-heading"><div><p class="eyebrow">PROGRAMME HEBDOMADAIRE · ${esc(dateRange)}</p><h2>Sorties de la semaine</h2></div><span class="timezone-note">Heure de Côte d’Ivoire · GMT</span></div>`;
    if (!releases.length) {
      host.innerHTML = `${heading}<div class="empty-state"><h3>Aucune sortie à venir renseignée</h3><p class="muted">La base de diffusion ne signale pas de nouvel épisode pour le reste de cette semaine. Reviens vérifier plus tard : les horaires peuvent être mis à jour.</p></div><p class="source-note">Horaires fournis par AniList. Ils peuvent évoluer selon les diffuseurs.</p>`;
      return;
    }
    const groups = new Map();
    releases.forEach(item => {
      const key = abidjanDate(item.airingAt, { year: "numeric", month: "2-digit", day: "2-digit" });
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    const dayMarkup = [...groups.values()].map(items => {
      const label = abidjanDate(items[0].airingAt, { weekday: "long", day: "numeric", month: "long" });
      return `<section class="release-day"><h3>${esc(label)}</h3><div class="release-list">${items.map(item => {
        const media = item.media;
        const name = media.title.english || media.title.romaji || "Anime sans titre";
        const poster = media.coverImage?.extraLarge || media.coverImage?.large || "no-image.svg";
        const time = abidjanDate(item.airingAt, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
        return `<article class="release-card">
          <img src="${esc(poster)}" alt="Affiche de ${esc(name)}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'">
          <div class="release-info"><strong>${esc(name)}</strong><span>Épisode ${Number(item.episode) || "—"} · ${esc(media.format || "Anime")}</span><span class="release-time"><span aria-hidden="true">◷</span> ${esc(time)} (Côte d’Ivoire)</span><a href="${esc(media.siteUrl || "https://anilist.co/")}" target="_blank" rel="noopener">Détails de la sortie ↗</a></div>
          <button class="reminder-button" type="button" data-reminder="${esc(item.id)}">⏰ Rappel 10 min avant</button>
        </article>`;
      }).join("")}</div></section>`;
    }).join("");
    host.innerHTML = `${heading}${dayMarkup}<p class="source-note">Les heures sont affichées en heure de Côte d’Ivoire (UTC+0). Programme issu d’AniList ; une date de diffusion peut être modifiée par le diffuseur. Le rappel télécharge un événement calendrier avec une alarme 10 minutes avant.</p>`;
    const byId = new Map(releases.map(item => [String(item.id), item]));
    host.addEventListener("click", event => {
      const button = event.target.closest("[data-reminder]");
      if (!button) return;
      const item = byId.get(button.dataset.reminder);
      if (item) {
        downloadReminder(item);
        const oldLabel = button.textContent;
        button.textContent = "✓ Rappel téléchargé";
        button.classList.add("is-done");
        button.setAttribute("aria-label", `Rappel calendrier téléchargé pour l'épisode ${item.episode}`);
        setTimeout(() => { button.textContent = oldLabel; button.classList.remove("is-done"); }, 3500);
      }
    });
  } catch (error) {
    host.innerHTML = `<div class="section-heading"><div><p class="eyebrow">PROGRAMME HEBDOMADAIRE</p><h2>Sorties de la semaine</h2></div><span class="timezone-note">Heure de Côte d’Ivoire · GMT</span></div><div class="empty-state"><h3>Le calendrier n’a pas pu se charger</h3><p class="muted">Vérifie ta connexion Internet puis actualise la page. Les horaires viennent du service AniList.</p></div>`;
  }
}

function renderHeader() {
  const navigation = [
    ["index", "Accueil"], ["animes", "Catalogue"], ["personnages", "Personnages"],
    ["quiz-sondages", "Quiz & Sondages"], ["actualites", "Actualités"], ["ma-liste", "Ma liste"], ["a-propos", "À propos"]
  ];
  $("top").innerHTML = `<a class="logo" href="index.html" aria-label="MAGLABARI, accueil"><img src="logo.svg" alt=""><span>MAGLABARI</span></a>
    <form class="search" action="animes.html" role="search" id="global-search" autocomplete="off">
      <input id="global-search-input" name="q" type="search" placeholder="Rechercher un anime ou un manga…" aria-label="Rechercher un anime ou un manga" aria-controls="search-results" aria-expanded="false" autocomplete="off">
      <div id="search-results" class="search-results" role="listbox" aria-label="Suggestions de recherche" hidden></div>
    </form>
    <nav aria-label="Navigation principale">${navigation.map(([href, label]) => `<a href="${href}.html" ${page === href || (page === "communaute" && href === "quiz-sondages") ? 'class="on" aria-current="page"' : ""}>${label}</a>`).join("")}</nav>`;
  setupGlobalSearch();
}

function setupGlobalSearch() {
  const form = $("global-search");
  const input = $("global-search-input");
  const panel = $("search-results");
  if (!form || !input || !panel) return;
  let timer = null;
  let requestNumber = 0;
  const close = () => {
    panel.hidden = true;
    input.setAttribute("aria-expanded", "false");
  };
  const show = html => {
    panel.innerHTML = html;
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
  };
  const search = async () => {
    const value = input.value.trim();
    const currentRequest = ++requestNumber;
    if (value.length < 2) { close(); return; }
    show(`<p class="suggestion-status">Recherche de suggestions…</p>`);
    try {
      const results = await Promise.all(["anime", "manga"].map(type =>
        list(type, { "filter[text]": value, "page[limit]": 5, sort: "-userCount" })
      ));
      if (currentRequest !== requestNumber) return;
      const unique = new Map();
      results.forEach(result => result.items.forEach(media => unique.set(`${media.type}-${media.id}`, media)));
      const matches = [...unique.values()].slice(0, 8);
      if (!matches.length) {
        show(`<p class="suggestion-status">Aucun résultat. Appuie sur Entrée pour lancer une recherche complète.</p>`);
        return;
      }
      show(matches.map(media => {
        const type = media.type === "manga" ? "manga" : "anime";
        const year = media.attributes?.startDate ? ` · ${esc(media.attributes.startDate.slice(0, 4))}` : "";
        return `<a class="suggestion-item" role="option" href="fiche.html?type=${type}&id=${encodeURIComponent(media.id)}">
          <img src="${esc(imageFor(media))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'">
          <span><strong>${esc(title(media))}</strong><small>${type === "anime" ? "Anime" : "Manga"}${year}</small></span>
          <span class="suggestion-arrow" aria-hidden="true">↗</span>
        </a>`;
      }).join("") + `<a class="suggestion-all" href="animes.html?q=${encodeURIComponent(value)}">Voir tous les résultats →</a>`);
    } catch (_) {
      if (currentRequest === requestNumber) show(`<p class="suggestion-status">Suggestions indisponibles. Appuie sur Entrée pour rechercher dans le catalogue.</p>`);
    }
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(search, 280);
  });
  input.addEventListener("focus", () => { if (input.value.trim().length >= 2) search(); });
  input.addEventListener("keydown", event => {
    if (event.key === "Escape") close();
    if (event.key === "ArrowDown" && !panel.hidden) {
      const first = panel.querySelector("a.suggestion-item, a.suggestion-all");
      if (first) { event.preventDefault(); first.focus(); }
    }
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const value = input.value.trim();
    if (value) location.href = `animes.html?q=${encodeURIComponent(value)}`;
  });
  document.addEventListener("click", event => { if (!form.contains(event.target)) close(); });
}

function catalog() {
  const fields = { type: $("type"), q: $("q"), genre: $("genre") };
  let pageNumber = Math.max(1, Number(params.get("p")) || 1);
  const collection = params.get("collection") || "";
  Object.keys(fields).forEach(key => { if (params.get(key)) fields[key].value = params.get(key); });
  const load = async () => {
    const host = $("grid");
    host.innerHTML = `<p class="muted">Chargement du catalogue…</p>`;
    const query = { "page[offset]": (pageNumber - 1) * 20 };
    if (collection === "current") { query.sort = "-startDate"; query["filter[status]"] = "current"; }
    else if (collection === "trending") { query.sort = "-userCount"; query["filter[status]"] = "current"; }
    else if (collection === "upcoming") { query.sort = "-userCount"; query["filter[status]"] = "upcoming"; }
    else if (collection === "recent") query.sort = "-startDate";
    else if (collection === "season") {
      query.sort = "-userCount";
      query["filter[season]"] = params.get("season") || "winter";
      query["filter[seasonYear]"] = params.get("seasonYear") || String(new Date().getFullYear());
    } else query.sort = "popularityRank";
    if (fields.q.value.trim()) query["filter[text]"] = fields.q.value.trim();
    const urlParams = new URLSearchParams({ type: fields.type.value, q: fields.q.value, genre: fields.genre.value, p: pageNumber });
    if (collection) urlParams.set("collection", collection);
    if (params.get("season")) urlParams.set("season", params.get("season"));
    if (params.get("seasonYear")) urlParams.set("seasonYear", params.get("seasonYear"));
    history.replaceState(null, "", `?${urlParams}`);
    try {
      const types = fields.type.value ? [fields.type.value] : ["anime", "manga"];
      const results = await Promise.all(types.map(type => list(type, query, fields.genre.value || null)));
      const mixed = [];
      for (let index = 0; index < 20; index++) results.forEach(result => result.items[index] && mixed.push(result.items[index]));
      host.innerHTML = mixed.map(card).join("") || `<p class="muted">Aucun résultat. Essaie un autre titre ou un autre genre.</p>`;
      const lastPage = Math.max(1, ...results.map(result => Math.ceil(result.count / 20)));
      const pages = [...new Set([1, pageNumber - 1, pageNumber, pageNumber + 1, lastPage])].filter(number => number >= 1 && number <= lastPage);
      $("pages").innerHTML = (pageNumber > 1 ? `<button data-p="${pageNumber - 1}">Précédent</button>` : "") +
        pages.map(number => `<button data-p="${number}" aria-current="${number === pageNumber}">${number}</button>`).join("") +
        (pageNumber < lastPage ? `<button data-p="${pageNumber + 1}">Suivant</button>` : "");
    } catch (error) { fail(host, error); }
  };
  let searchTimer;
  fields.q.oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { pageNumber = 1; load(); }, 450); };
  fields.type.onchange = fields.genre.onchange = () => { pageNumber = 1; load(); };
  $("pages").onclick = event => {
    const nextPage = Number(event.target.dataset.p);
    if (nextPage) { pageNumber = nextPage; load(); scrollTo(0, 0); }
  };
  load();
}

function savedList() {
  const grid = $("grid");
  const saved = read("mg_favs", []);
  grid.innerHTML = saved.map(card).join("") || `<div class="empty-state"><h2>Ta liste est vide</h2><p class="muted">Ajoute les animes et mangas que tu souhaites retrouver ici.</p><a class="btn" href="animes.html">Explorer le catalogue</a></div>`;
}

document.addEventListener("DOMContentLoaded", () => {
  renderHeader();
  if (page === "index") home();
  if (page === "animes") catalog();
  if (page === "fiche") detail();
  if (page === "actualites") {
    rows($("rows"), [
      ["En cours de diffusion", "anime", { "filter[status]": "current", sort: "-startDate" }],
      ["Animes à venir", "anime", { "filter[status]": "upcoming", sort: "-userCount" }],
      ["Mangas à venir", "manga", { "filter[status]": "upcoming", sort: "-userCount" }]
    ]);
  }
  if (page === "ma-liste") savedList();
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
});
