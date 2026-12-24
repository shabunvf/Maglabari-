/* MAGLABARI V9 — personnages, quiz, sondages, musique et awards */
(function () {
  const byId = id => document.getElementById(id);
  const safeText = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
  const tidy = value => String(value || "").replace(/\s+/g, " ").trim();
  const norm = value => tidy(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

  function formatFuzzyDate(date) {
    if (!date || (!date.year && !date.month && !date.day)) return "Non renseignée";
    if (date.day && date.month && date.year) return `${String(date.day).padStart(2, "0")}/${String(date.month).padStart(2, "0")}/${date.year}`;
    const parts = [];
    if (date.month) parts.push(new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(new Date(2000, date.month - 1, 1)));
    if (date.year) parts.push(String(date.year));
    return parts.join(" ") || "Non renseignée";
  }

  const CHARACTER_SEARCH_QUERY = `query ($page: Int!, $search: String) {
    Page(page: $page, perPage: 24) {
      pageInfo { currentPage hasNextPage }
      characters(search: $search, sort: [FAVOURITES_DESC]) {
        id name { full native alternative } image { large medium }
        description(asHtml: false) gender dateOfBirth { year month day } age bloodType favourites siteUrl
      }
    }
  }`;

  const WORK_LOOKUP_QUERY = `query ($search: String!, $mediaType: MediaType!) {
    Page(page: 1, perPage: 8) {
      media(search: $search, type: $mediaType, isAdult: false) {
        id title { english romaji native }
      }
    }
  }`;

  const WORK_CHARACTERS_QUERY = `query ($mediaId: Int!, $mediaType: MediaType!, $page: Int!) {
    Media(id: $mediaId, type: $mediaType) {
      characters(page: $page, perPage: 24, sort: [ROLE, RELEVANCE]) {
        pageInfo { hasNextPage }
        edges { role node {
          id name { full native alternative } image { large medium }
          description(asHtml: false) gender dateOfBirth { year month day } age bloodType favourites siteUrl
        } }
      }
    }
  }`;

  const CHARACTER_DETAIL_QUERY = `query ($id: Int!) {
    Character(id: $id) {
      id name { full native alternative } image { large medium }
      description(asHtml: false) gender dateOfBirth { year month day } age bloodType favourites siteUrl
      media(sort: [POPULARITY_DESC], perPage: 18) {
        edges { characterRole node { id type title { english romaji native } coverImage { extraLarge large } siteUrl format episodes chapters volumes season seasonYear } }
      }
    }
  }`;

  async function characterDirectory() {
    const host = byId("character-directory");
    if (!host) return;
    const form = byId("character-search");
    const input = byId("character-query");
    const sort = byId("character-sort");
    const pager = byId("character-pages");
    let currentPage = 1;
    let currentSearch = new URLSearchParams(location.search).get("q") || "";
    const workParams = new URLSearchParams(location.search);
    const rawWorkId = workParams.get("workid") || "";
    const workIdParam = /^al-(\d+)$/.test(rawWorkId) ? Number(rawWorkId.slice(3)) : Number(rawWorkId) || null;
    const workTitleParam = workParams.get("worktitle") || "";
    const workTypeParam = workParams.get("worktype") === "manga" ? "MANGA" : "ANIME";
    let hasNext = false;
    let loadToken = 0;
    input.value = currentSearch;
    if (workIdParam || workTitleParam) form.hidden = false;

    const load = async () => {
      const token = ++loadToken;
      host.innerHTML = `<p class="muted">Recherche des personnages…</p>`;
      try {
        let characters = [];
        let pageInfo = null;
        if ((workIdParam || workTitleParam) && !currentSearch) {
          let resolvedWorkId = workIdParam;
          if (!resolvedWorkId && workTitleParam) {
            const lookup = await anilist(WORK_LOOKUP_QUERY, { search: workTitleParam, mediaType: workTypeParam });
            const matches = lookup?.Page?.media || [];
            const wanted = norm(workTitleParam);
            const exact = matches.find(item => [item.title?.english, item.title?.romaji, item.title?.native].filter(Boolean).some(value => norm(value) === wanted));
            resolvedWorkId = Number((exact || matches[0])?.id) || null;
          }
          if (!resolvedWorkId) throw new Error(`AniList ne trouve pas cette œuvre : ${workTitleParam || rawWorkId}`);
          const data = await anilist(WORK_CHARACTERS_QUERY, { mediaId: resolvedWorkId, mediaType: workTypeParam, page: currentPage });
          const connection = data?.Media?.characters;
          characters = (connection?.edges || []).map(edge => ({ ...edge.node, role: edge.role }));
          pageInfo = connection?.pageInfo;
        } else {
          const query = CHARACTER_SEARCH_QUERY.replace("FAVOURITES_DESC", sort.value || "FAVOURITES_DESC");
          const data = await anilist(query, { page: currentPage, search: currentSearch || null });
          const result = data?.Page;
          characters = result?.characters || [];
          pageInfo = result?.pageInfo;
        }
        if (token !== loadToken) return;
        hasNext = Boolean(pageInfo?.hasNextPage);
        byId("character-count").textContent = ((workIdParam || workTitleParam) && !currentSearch) ? `${characters.length} personnage(s) associé(s) à cette œuvre` : currentSearch ? `${characters.length} résultat(s) pour « ${currentSearch} »` : "Personnages populaires";
        host.innerHTML = characters.length ? `<div class="character-directory-grid">${characters.map(character => {
          const image = character.image?.large || character.image?.medium || "no-image.svg";
          const birth = formatFuzzyDate(character.dateOfBirth);
          const bio = tidy((character.description || "").replace(/~!|!~/g, "").replace(/<[^>]+>/g, " "));
          const role = character.role === "MAIN" ? "Personnage principal" : character.role === "SUPPORTING" ? "Personnage secondaire" : character.role === "BACKGROUND" ? "Apparition" : "Personnage";
          return `<a class="directory-character-card" href="personnage.html?id=${Number(character.id)}">
            <img src="${safeText(image)}" alt="Portrait de ${safeText(character.name?.full || "personnage")}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'">
            <span class="directory-character-copy"><strong>${safeText(character.name?.full || "Personnage sans nom")}</strong>
              <small>${birth === "Non renseignée" ? "Date de naissance non renseignée" : `Naissance : ${safeText(birth)}`}</small>
              <small>${safeText(role)}${character.favourites ? ` · ♥ ${Number(character.favourites).toLocaleString("fr-FR")}` : ""}</small>
              <span class="directory-bio">${safeText(bio ? bio.slice(0, 115) + (bio.length > 115 ? "…" : "") : "Ouvre le dossier pour consulter les informations disponibles.")}</span>
              <span class="more-link">Voir le dossier →</span>
            </span>
          </a>`;
        }).join("")}</div>` : `<div class="empty-state"><h2>Aucun personnage trouvé</h2><p class="muted">Essaie un autre nom ou une autre orthographe.</p></div>`;
        pager.innerHTML = `${currentPage > 1 ? `<button type="button" data-char-page="${currentPage - 1}">← Précédent</button>` : ""}<span>Page ${currentPage}</span>${hasNext ? `<button type="button" data-char-page="${currentPage + 1}">Suivant →</button>` : ""}`;
      } catch (error) {
        if (token !== loadToken) return;
        host.innerHTML = `<div class="empty-state"><h2>La recherche des personnages a échoué</h2><p class="muted">Le service de données n'a pas répondu correctement ; cela ne prouve pas que ta connexion est coupée. Détail technique : ${safeText(error?.message || "erreur réseau")}</p><button class="btn" type="button" id="retry-characters">Réessayer</button></div>`;
        byId("retry-characters")?.addEventListener("click", load);
      }
    };
    let searchTimer = null;
    input.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        currentSearch = input.value.trim(); currentPage = 1;
        const url = new URL(location.href); currentSearch ? url.searchParams.set("q", currentSearch) : url.searchParams.delete("q"); history.replaceState({}, "", url);
        load();
      }, 420);
    });
    form.addEventListener("submit", event => {
      event.preventDefault(); clearTimeout(searchTimer); currentSearch = input.value.trim(); currentPage = 1;
      const url = new URL(location.href); currentSearch ? url.searchParams.set("q", currentSearch) : url.searchParams.delete("q"); history.replaceState({}, "", url);
      load();
    });
    sort.addEventListener("change", () => { currentPage = 1; load(); });
    pager.addEventListener("click", event => { const next = Number(event.target.dataset.charPage); if (next > 0) { currentPage = next; load(); window.scrollTo({ top: 0, behavior: "smooth" }); } });
    load();
  }

  const ABILITY_GUIDE = {
    narutouzumaki: { powers: "Techniques de clonage de l’ombre, Rasengan et variantes, grande réserve de chakra et techniques liées au mode ermite selon la période de l’histoire.", note: "Ses compétences évoluent fortement au fil du récit." },
    sasukeuchiha: { powers: "Maîtrise du ninjutsu, techniques liées au Sharingan et au Rinnegan selon la période, Katon et techniques Chidori.", note: "Les capacités exactes dépendent de l’arc consulté." },
    monkeydluffy: { powers: "Combattant élastique lié à son fruit du démon, maîtrise du Haki et techniques de combat qui évoluent au fil de l’œuvre.", note: "Attention aux spoilers des arcs récents du manga." },
    gojosatoru: { powers: "Les Six Yeux et la technique de l’Infini, avec les applications associées comme le Bleu, le Rouge, le Violet et son Extension du territoire.", note: "La fiche décrit les pouvoirs connus dans l’œuvre, sans classement universel." },
    satorugojo: { powers: "Les Six Yeux et la technique de l’Infini, avec les applications associées comme le Bleu, le Rouge, le Violet et son Extension du territoire.", note: "La fiche décrit les pouvoirs connus dans l’œuvre, sans classement universel." },
    itadoriyuji: { powers: "Grande force physique, maîtrise de l’énergie occulte et techniques de combat développées au fil de l’histoire.", note: "Ses capacités évoluent au fil des arcs." },
    yujitadori: { powers: "Grande force physique, maîtrise de l’énergie occulte et techniques de combat développées au fil de l’histoire.", note: "Ses capacités évoluent au fil des arcs." },
    kamadotanjiro: { powers: "Techniques de respiration, sens de l’odorat très développé et adaptation de son style de combat.", note: "Les styles et techniques sont présentés sans détailler les scènes clés." },
    tanjirokamado: { powers: "Techniques de respiration, sens de l’odorat très développé et adaptation de son style de combat.", note: "Les styles et techniques sont présentés sans détailler les scènes clés." },
    nezukokamado: { powers: "Capacités démoniaques, régénération et art démoniaque du sang.", note: "La nature exacte de ses capacités est révélée progressivement." },
    izukumidoriya: { powers: "One For All et les capacités héritées qui deviennent accessibles progressivement au cours de l’histoire.", note: "La progression est liée à plusieurs étapes majeures du récit." },
    katsukibakugo: { powers: "Alter Explosion : il utilise la sueur de ses paumes pour produire des explosions et se déplacer en combat.", note: "Les usages de son alter deviennent plus élaborés avec l’entraînement." },
    erenyeager: { powers: "Pouvoirs liés aux Titans et à plusieurs héritages qui jouent un rôle central dans l’intrigue.", note: "Ce profil contient des éléments révélés tard dans l’histoire : attention aux spoilers." },
    mikasaackerman: { powers: "Compétences physiques et de combat exceptionnelles, maîtrise de l’équipement de manœuvre tridimensionnelle.", note: "Son niveau est présenté dans le contexte de son univers." },
    sungjinwoo: { powers: "Système de progression, amélioration de ses statistiques et capacité à commander une armée d’ombres.", note: "Les compétences se développent au fil de l’œuvre." },
    songoku: { powers: "Maîtrise des arts martiaux, transformations Saiyan et techniques d’énergie comme le Kamehameha.", note: "La puissance varie selon la saga." }
  };

  const CHARACTER_STATUS = {
    jiraiya: { value: "Décédé", spoiler: true }, itachiuchiha: { value: "Décédé", spoiler: true },
    nejihyuga: { value: "Décédé", spoiler: true }, minatonamikaze: { value: "Décédé", spoiler: true },
    hiruzensarutobi: { value: "Décédé", spoiler: true }, ace: { value: "Décédé", spoiler: true },
    portgasdace: { value: "Décédé", spoiler: true }, edwardnewgate: { value: "Décédé", spoiler: true },
    whitebeard: { value: "Décédé", spoiler: true }, kyojurorengoku: { value: "Décédé", spoiler: true },
    erwinsmith: { value: "Décédé", spoiler: true }, sashablouse: { value: "Décédé", spoiler: true },
    maeshughes: { value: "Décédé", spoiler: true },
    narutouzumaki: { value: "Vivant", spoiler: false }, sasukeuchiha: { value: "Vivant", spoiler: false },
    sakuraharuno: { value: "Vivante", spoiler: false }, monkeydluffy: { value: "Vivant", spoiler: false },
    roronoazoro: { value: "Vivant", spoiler: false }, tanjirokamado: { value: "Vivant", spoiler: false },
    nezukokamado: { value: "Vivante", spoiler: false }, izukumidoriya: { value: "Vivant", spoiler: false },
    son_goku: { value: "Vivant", spoiler: false }, songoku: { value: "Vivant", spoiler: false }
  };

  function roleForCharacter(role) {
    if (role === "MAIN") return "Personnage principal";
    if (role === "SUPPORTING") return "Personnage secondaire";
    if (role === "BACKGROUND") return "Apparition / rôle de fond";
    return "Rôle non précisé pour cette œuvre";
  }

  async function characterDetail() {
    const host = byId("character-detail");
    if (!host) return;
    const id = Number(new URLSearchParams(location.search).get("id"));
    if (!Number.isInteger(id) || id <= 0) { host.innerHTML = `<div class="empty-state"><h2>Personnage introuvable</h2><a class="btn" href="personnages.html">Explorer les personnages</a></div>`; return; }
    try {
      const data = await anilist(CHARACTER_DETAIL_QUERY, { id });
      const character = data?.Character;
      if (!character) throw new Error("Personnage absent");
      const name = character.name?.full || "Personnage";
      const works = (character.media?.edges || []).filter(edge => edge.node).slice(0, 18);
      const bio = tidy((character.description || "").replace(/~!|!~/g, "").replace(/<[^>]+>/g, " "));
      const bioFrench = await (window.maglabariTranslateFr ? window.maglabariTranslateFr(bio).catch(() => bio) : Promise.resolve(bio));
      const mainWorkRole = works.some(edge => edge.characterRole === "MAIN") ? "Personnage principal dans au moins une œuvre liée" : works.some(edge => edge.characterRole === "SUPPORTING") ? "Personnage secondaire dans au moins une œuvre liée" : "Rôle global non confirmé";
      const ability = ABILITY_GUIDE[norm(name)] || null;
      const lifeStatus = CHARACTER_STATUS[norm(name)] || { value: "Inconnu / non confirmé", spoiler: false };
      const statusMarkup = lifeStatus.spoiler
        ? `<details class="spoiler-status"><summary>Statut du personnage · spoiler</summary><strong>${safeText(lifeStatus.value)}</strong><small>Cette information peut révéler un événement important de l’histoire.</small></details>`
        : `<div class="fact-card character-status"><span>Statut dans l’œuvre</span><strong>${safeText(lifeStatus.value)}</strong><small>Le statut est indiqué uniquement lorsqu’il est suffisamment documenté dans MAGLABARI.</small></div>`;
      const workCards = works.map(edge => {
        const media = edge.node;
        const workTitle = media.title?.english || media.title?.romaji || "Œuvre sans titre";
        const type = media.type === "MANGA" ? "manga" : "anime";
        const details = [media.format, media.episodes ? `${media.episodes} épisodes` : "", media.chapters ? `${media.chapters} chapitres` : "", media.season && media.seasonYear ? `${media.season} ${media.seasonYear}` : ""].filter(Boolean).join(" · ");
        return `<a class="character-work-card" href="${safeText(media.siteUrl || `fiche.html?type=${type}&id=${media.id}`)}" target="${media.siteUrl ? "_blank" : "_self"}" rel="noopener"><img src="${safeText(media.coverImage?.extraLarge || media.coverImage?.large || "no-image.svg")}" alt="Visuel de ${safeText(workTitle)}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'"><span><strong>${safeText(workTitle)}</strong><small>${type === "manga" ? "Manga" : "Anime"} · ${safeText(roleForCharacter(edge.characterRole))}</small><small>${safeText(details || "Détails non renseignés")}</small></span></a>`;
      }).join("");
      const gallery = [character.image?.large, ...works.slice(0, 7).map(edge => edge.node.coverImage?.extraLarge || edge.node.coverImage?.large)].filter(Boolean);
      const galleryMarkup = gallery.length ? `<div class="character-gallery">${gallery.map((image, index) => `<figure class="character-gallery-item"><img src="${safeText(image)}" alt="${index === 0 ? `Portrait de ${safeText(name)}` : `Visuel d'une œuvre avec ${safeText(name)}`}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'"><figcaption>${index === 0 ? "Portrait du personnage" : "Visuel de l’œuvre associée"}</figcaption></figure>`).join("")}</div>` : `<p class="muted">Aucune image disponible actuellement.</p>`;
      const appearance = `<div class="fact-card"><span>Première apparition</span><strong>Non documentée</strong><small>AniList ne fournit pas de numéro d’épisode ou de chapitre de première apparition.</small></div>`;
      host.innerHTML = `<section class="character-profile-hero"><div class="character-profile-portrait"><img src="${safeText(character.image?.large || character.image?.medium || "no-image.svg")}" alt="Portrait de ${safeText(name)}" onerror="this.onerror=null;this.src='no-image.svg'"></div><div class="character-profile-copy"><p class="eyebrow">DOSSIER PERSONNAGE</p><h1>${safeText(name)}</h1><p class="native-name">${safeText(character.name?.native || "")}</p><p class="character-profile-lead">${safeText(bioFrench ? bioFrench.slice(0, 260) + (bioFrench.length > 260 ? "…" : "") : "Découvre les informations disponibles sur ce personnage et les œuvres dans lesquelles il apparaît.")}</p><div class="detail-tags"><span>${character.gender ? safeText(character.gender) : "Genre non renseigné"}</span><span>${character.age ? `Âge : ${safeText(character.age)}` : "Âge non renseigné"}</span><span>${character.bloodType ? `Groupe sanguin : ${safeText(character.bloodType)}` : "Groupe sanguin non renseigné"}</span></div>${statusMarkup}<a class="quiet-link" href="${safeText(character.siteUrl || `https://anilist.co/character/${id}`)}" target="_blank" rel="noopener">Source et fiche AniList ↗</a></div></section>
        <section class="detail-section"><h2>Informations personnelles</h2><div class="character-fact-grid"><div class="fact-card"><span>Rôle repéré</span><strong>${safeText(mainWorkRole)}</strong></div><div class="fact-card"><span>Victoires documentées</span><strong>Non comptabilisées</strong><small>Aucune statistique officielle et comparable n'est publiée par la source.</small></div><div class="fact-card"><span>Défaites documentées</span><strong>Non comptabilisées</strong><small>Aucune statistique officielle et comparable n'est publiée par la source.</small></div><div class="fact-card"><span>Date de naissance</span><strong>${safeText(formatFuzzyDate(character.dateOfBirth))}</strong></div>${lifeStatus.spoiler ? `<details class="fact-card spoiler-fact"><summary>Statut du personnage · spoiler</summary><strong>${safeText(lifeStatus.value)}</strong><small>Révélation d’intrigue.</small></details>` : `<div class="fact-card"><span>Statut dans l’œuvre</span><strong>${safeText(lifeStatus.value)}</strong></div>`}<div class="fact-card"><span>Âge</span><strong>${safeText(character.age || "Non renseigné")}</strong></div><div class="fact-card"><span>Genre</span><strong>${safeText(character.gender || "Non renseigné")}</strong></div><div class="fact-card"><span>Groupe sanguin</span><strong>${safeText(character.bloodType || "Non renseigné")}</strong></div>${appearance}</div></section>
        <section class="detail-section"><h2>Histoire et personnalité</h2><p>${safeText(bioFrench || "La biographie complète n’est pas renseignée dans la source consultée.")}</p><p class="source-note">Description issue de la base AniList. Certains profils peuvent contenir des révélations sur l’intrigue ; consulte cette partie avec prudence si tu veux éviter les spoilers.</p></section>
        <section class="detail-section"><h2>Pouvoirs et capacités</h2>${ability ? `<p>${safeText(ability.powers)}</p><p class="muted">${safeText(ability.note)}</p>` : `<p>${safeText(bioFrench ? "Les aptitudes disponibles sont décrites dans la biographie ci-dessus, lorsqu'elles y figurent." : "Les pouvoirs et capacités ne sont pas renseignés dans la source consultée pour ce personnage.")}</p>`}<div class="fact-card"><span>Puissance dans son univers</span><strong>Pas de classement officiel universel</strong><small>Les niveaux de puissance dépendent de l’œuvre, des arcs et des versions du personnage. MAGLABARI ne leur attribue pas de score inventé.</small></div></section>
        <section class="detail-section"><h2>Galerie & visuels associés</h2><p class="section-intro">Le portrait provient de la fiche du personnage ; les autres images sont les visuels des anime et mangas dans lesquels il apparaît, pas des photos indépendantes du personnage.</p>${galleryMarkup}</section>
        <section class="detail-section"><h2>Œuvres et apparitions</h2><p class="section-intro">Le rôle principal ou secondaire est indiqué pour chaque œuvre lorsque la base le précise. Les numéros exacts de première apparition ne sont pas fournis par l'API.</p><div class="character-work-grid">${workCards || `<p class="muted">Aucune œuvre associée disponible.</p>`}</div></section>`;
      document.title = `${name} — Personnage | MAGLABARI`;
    } catch (error) {
      host.innerHTML = `<div class="empty-state"><h2>Ce dossier n’a pas pu être chargé</h2><p class="muted">Le service de données n’a pas répondu correctement. Cela ne signifie pas forcément que ta connexion est coupée. Détail : ${safeText(error?.message || "réponse indisponible")}.</p><button class="btn" type="button" id="retry-character-detail">Réessayer</button> <a class="quiet-link" href="personnages.html">Revenir aux personnages</a></div>`;
      byId("retry-character-detail")?.addEventListener("click", characterDetail);
    }
  }

  const q = (question, options, answer, explain) => ({ question, options, answer, explain });
  const QUIZ_BANK = {
    "Naruto": {
      facile: [q("Dans quel village Naruto a-t-il grandi ?", ["Konoha", "Suna", "Kiri", "Iwa"], 0, "Naruto est lié au village caché de Konoha."), q("Quel est le rêve de Naruto ?", ["Devenir Hokage", "Devenir samouraï", "Devenir marchand", "Devenir Kazekage"], 0, "Il veut être reconnu et devenir Hokage.")],
      normal: [q("Qui dirige l'équipe 7 au début de la série ?", ["Kakashi", "Asuma", "Kurenai", "Guy"], 0, "Kakashi Hatake est le premier chef de l'équipe 7."), q("Quel démon est scellé en Naruto ?", ["Shukaku", "Kurama", "Matatabi", "Son Gokû"], 1, "Kurama est le renard à neuf queues.")],
      difficile: [q("Quel est le nom du père de Naruto ?", ["Minato Namikaze", "Fugaku Uchiha", "Jiraiya", "Hiruzen Sarutobi"], 0, "Minato est le quatrième Hokage et le père de Naruto."), q("Qui a formé Naruto au Rasengan avant son retour à Konoha ?", ["Jiraiya", "Iruka", "Neji", "Shikamaru"], 0, "Jiraiya l'entraîne pendant son voyage.")],
      legende: [q("Quel est le nom du clan de Hinata ?", ["Hyûga", "Nara", "Akimichi", "Aburame"], 0, "Hinata appartient au clan Hyûga."), q("Comment s'appelle la technique oculaire du clan Uchiha ?", ["Byakugan", "Sharingan", "Rinnegan", "Tenseigan"], 1, "Le Sharingan est associé au clan Uchiha.")]
    },
    "One Piece": {
      facile: [q("Quel est le rêve de Luffy ?", ["Devenir Roi des Pirates", "Devenir Amiral", "Trouver All Blue", "Devenir médecin"], 0, "Luffy veut devenir le Roi des Pirates."), q("Comment s'appelle le navire principal des Chapeaux de paille après l'ère du Vogue Merry ?", ["Thousand Sunny", "Red Force", "Moby Dick", "Polar Tang"], 0, "Le Thousand Sunny prend la relève du Vogue Merry.")],
      normal: [q("Qui est le cuisinier de l'équipage ?", ["Sanji", "Zoro", "Usopp", "Franky"], 0, "Sanji est le cuisinier des Chapeaux de paille."), q("Quel est le nom de l'épée de Zoro reçue à Loguetown ?", ["Sandai Kitetsu", "Enma", "Wado Ichimonji", "Shusui"], 0, "Zoro obtient la Sandai Kitetsu à Loguetown.")],
      difficile: [q("Quel membre de l'équipage est archéologue ?", ["Nico Robin", "Nami", "Carrot", "Vivi"], 0, "Nico Robin est l'archéologue de l'équipage."), q("Quel est le nom du royaume où se déroule l'arc d'Alabasta ?", ["Alabasta", "Dressrosa", "Wano", "Drum"], 0, "L'arc porte le nom du royaume désertique d'Alabasta.")],
      legende: [q("Quel est le nom du fruit du démon de Chopper ?", ["Hito Hito no Mi", "Bara Bara no Mi", "Mera Mera no Mi", "Yomi Yomi no Mi"], 0, "Chopper a mangé le Hito Hito no Mi, le fruit de l'humain."), q("Qui est le médecin de l'équipage avant l'arrivée de Chopper ?", ["Aucun médecin permanent", "Law", "Hiriluk", "Kureha"], 0, "L'équipage n'avait pas de médecin permanent avant Chopper.")]
    },
    "Jujutsu Kaisen": {
      facile: [q("Quel objet Yuji Itadori avale-t-il au début de l'histoire ?", ["Un doigt maudit", "Un talisman doré", "Une bague", "Un livre ancien"], 0, "Yuji avale un doigt de Sukuna."), q("Quel est le nom de l'école où étudie Yuji ?", ["Lycée d'exorcisme de Tokyo", "Académie U.A.", "Académie Honnôji", "Institut de Konoha"], 0, "Yuji rejoint l'école d'exorcisme de Tokyo.")],
      normal: [q("Qui est le professeur de Yuji, Megumi et Nobara ?", ["Satoru Gojo", "Kento Nanami", "Suguru Geto", "Masamichi Yaga"], 0, "Gojo est leur professeur."), q("Comment appelle-t-on les êtres nés des émotions négatives ?", ["Fléaux", "Titans", "Hollows", "Démons de lune"], 0, "Les fléaux naissent des émotions négatives humaines.")],
      difficile: [q("Quel est le nom de l'Extension du territoire de Gojo ?", ["Sphère de l'espace illimité", "Sanctuaire malveillant", "Jardin des ombres", "Autel de fer"], 0, "La version française varie selon les éditions ; le nom anglais est Unlimited Void."), q("Quel est le nom complet de l'école de Kyoto ?", ["Lycée d'exorcisme de Kyoto", "Académie de Kyoto", "Institut des fléaux", "Université de Tokyo"], 0, "Il s'agit de l'établissement partenaire de l'école de Tokyo.")],
      legende: [q("Quel est le prénom de l'auteur de Jujutsu Kaisen ?", ["Gege", "Tite", "Eiichiro", "Koyoharu"], 0, "Gege Akutami est le nom de plume connu de l'auteur."), q("Quel personnage utilise la technique des Dix Ombres ?", ["Megumi Fushiguro", "Yuji Itadori", "Kento Nanami", "Aoi Todo"], 0, "Megumi utilise la technique des Dix Ombres héritée du clan Zenin.")]
    },
    "Demon Slayer": {
      facile: [q("Comment s'appelle la sœur de Tanjiro ?", ["Nezuko", "Shinobu", "Kanao", "Mitsuri"], 0, "Nezuko est la sœur de Tanjiro."), q("Quelle organisation combat les démons ?", ["Corps des pourfendeurs de démons", "Brigade d'exploration", "Akatsuki", "Ordre des chevaliers"], 0, "Tanjiro rejoint le Corps des pourfendeurs de démons.")],
      normal: [q("Quel est le nom du maître qui entraîne Tanjiro au début ?", ["Sakonji Urokodaki", "Jigoro Kuwajima", "Kagaya Ubuyashiki", "Tengen Uzui"], 0, "Urokodaki prépare Tanjiro à la sélection finale."), q("Comment appelle-t-on les plus hauts gradés du Corps ?", ["Piliers", "Amiraux", "Hokage", "Commandants suprêmes"], 0, "Les Hashira sont souvent traduits par Piliers.")],
      difficile: [q("Quel Pilier est associé au souffle de la Flamme ?", ["Kyojuro Rengoku", "Giyu Tomioka", "Muichiro Tokito", "Obanai Iguro"], 0, "Rengoku est le Pilier de la Flamme."), q("Quel est le nom du chef du Corps des pourfendeurs ?", ["Kagaya Ubuyashiki", "Muzan Kibutsuji", "Sakonji Urokodaki", "Gyomei Himejima"], 0, "Kagaya dirige le Corps pendant une grande partie du récit.")],
      legende: [q("Quel est le nom de la famille de Tanjiro ?", ["Kamado", "Rengoku", "Kocho", "Shinazugawa"], 0, "Tanjiro et Nezuko appartiennent à la famille Kamado."), q("Quel Pilier utilise le souffle de l'Insecte ?", ["Shinobu Kocho", "Mitsuri Kanroji", "Sanemi Shinazugawa", "Tengen Uzui"], 0, "Shinobu est le Pilier de l'Insecte.")]
    },
    "Attack on Titan": {
      facile: [q("Comment s'appelle le personnage principal ?", ["Eren Yeager", "Armin Arlert", "Jean Kirstein", "Reiner Braun"], 0, "L'histoire suit principalement Eren et ses proches."), q("Quel corps militaire mène des expéditions hors des murs ?", ["Bataillon d'exploration", "Police militaire", "Garnison royale", "Corps des exorcistes"], 0, "Le Bataillon d'exploration mène les missions au-delà des murs.")],
      normal: [q("Comment s'appelle l'amie d'enfance d'Eren ?", ["Mikasa Ackerman", "Historia Reiss", "Sasha Blouse", "Pieck Finger"], 0, "Mikasa et Eren grandissent ensemble."), q("Quel équipement permet aux soldats de se déplacer dans les airs ?", ["Équipement de manœuvre tridimensionnelle", "Armure assistée", "Ailes mécaniques", "Cape de vol"], 0, "L'équipement tridimensionnel est essentiel à leur mobilité.")],
      difficile: [q("Quel est le nom du district associé au mur Maria ?", ["Shiganshina", "Trost", "Stohess", "Mitras"], 0, "Shiganshina est situé au bord du mur Maria."), q("Quel personnage est connu pour ses talents de stratège et sa curiosité ?", ["Armin Arlert", "Connie Springer", "Floch Forster", "Daz"], 0, "Armin est reconnu pour son intelligence stratégique.")],
      legende: [q("Quel est le nom de la famille royale liée au pouvoir des murs ?", ["Reiss", "Ackerman", "Braun", "Leonhart"], 0, "La famille Reiss est au centre de cette partie de l'histoire."), q("Quel est le prénom du commandant Erwin ?", ["Erwin Smith", "Erwin Jaeger", "Erwin Arlert", "Erwin Kruger"], 0, "Erwin Smith dirige le Bataillon d'exploration.")]
    },
    "My Hero Academia": {
      facile: [q("Comment s'appelle le héros principal ?", ["Izuku Midoriya", "Shoto Todoroki", "Tenya Iida", "Eijiro Kirishima"], 0, "Izuku Midoriya est aussi appelé Deku."), q("Dans quelle école les élèves apprennent-ils à devenir héros ?", ["U.A.", "Konoha", "Tokyo Jujutsu High", "Shiketsu uniquement"], 0, "L'académie U.A. est le cadre principal de la formation.")],
      normal: [q("Quel héros transmet One For All à Izuku ?", ["All Might", "Endeavor", "Hawks", "Aizawa"], 0, "All Might choisit Izuku comme successeur."), q("Quel est l'alter de Katsuki Bakugo ?", ["Explosion", "Glace", "Zéro gravité", "Création"], 0, "Bakugo produit des explosions grâce à son alter.")],
      difficile: [q("Quel est le nom de héros choisi par Shoto Todoroki ?", ["Shoto", "Red Riot", "Ingenium", "Dynamight"], 0, "Shoto utilise son propre prénom comme nom de héros."), q("Quel enseignant est connu sous le nom d'Eraser Head ?", ["Shota Aizawa", "Hizashi Yamada", "Toshinori Yagi", "Nezu"], 0, "Shota Aizawa est Eraser Head.")],
      legende: [q("Quel est le nom de l'alter d'Ochaco Uraraka ?", ["Zero Gravity", "Creation", "Frog", "Hardening"], 0, "Son alter lui permet de rendre les objets en apesanteur."), q("Quel est le nom de l'agence de héros d'Endeavor ?", ["Endeavor Agency", "Hawks Office", "U.A. Office", "Top Ten Office"], 0, "Endeavor dirige sa propre agence de héros.")]
    },
    "Bleach": {
      facile: [q("Comment s'appelle le héros de Bleach ?", ["Ichigo Kurosaki", "Uryû Ishida", "Renji Abarai", "Sôsuke Aizen"], 0, "Ichigo Kurosaki est le protagoniste de Bleach."), q("Quel personnage transmet ses pouvoirs de Shinigami à Ichigo au début ?", ["Rukia Kuchiki", "Orihime Inoue", "Rangiku Matsumoto", "Yoruichi Shihôin"], 0, "La rencontre avec Rukia lance l'histoire." )],
      normal: [q("Comment s'appelle le Zanpakutô d'Ichigo ?", ["Zangetsu", "Senbonzakura", "Sode no Shirayuki", "Zabimaru"], 0, "Zangetsu est le nom associé au Zanpakutô d'Ichigo."), q("Comment se nomme le monde où vivent les Shinigami ?", ["Soul Society", "Hueco Mundo", "Royaume des Dragons", "District de Rukongai"], 0, "La Soul Society est le monde des Shinigami." )],
      difficile: [q("Qui commande la première division au début de la série ?", ["Genryûsai Yamamoto", "Byakuya Kuchiki", "Shunsui Kyôraku", "Jûshirô Ukitake"], 0, "Genryûsai Yamamoto dirige alors la première division."), q("Quel est le nom du magasin tenu par Kisuke Urahara ?", ["Magasin Urahara", "Boutique des Quincy", "Maison Kuchiki", "Clinique Karakura"], 0, "Kisuke tient un commerce à Karakura qui sert aussi de couverture à ses activités." )],
      legende: [q("Comment s'appelle le père d'Ichigo ?", ["Isshin Kurosaki", "Ryûken Ishida", "Sôken Ishida", "Kaien Shiba"], 0, "Le père d'Ichigo est Isshin Kurosaki."), q("Qui est le chef des Quincy dans l'arc de la Guerre sanglante de mille ans ?", ["Yhwach", "Jugram Haschwalth", "Bazz-B", "Askin Nakk Le Vaar"], 0, "Yhwach est le souverain des Quincy." )]
    },
    "Hunter x Hunter": {
      facile: [q("Quel est le principal objectif de Gon au début de l'histoire ?", ["Retrouver son père", "Devenir roi", "Créer une guilde", "Devenir médecin"], 0, "Gon part sur les traces de son père, Ging."), q("De quelle famille Killua est-il issu ?", ["Zoldyck", "Kurta", "Nostrade", "Freecss"], 0, "Killua appartient à la célèbre famille d'assassins Zoldyck." )],
      normal: [q("Comment s'appelle l'énergie utilisée dans les techniques avancées des Hunters ?", ["Nen", "Chakra", "Énergie occulte", "Mana"], 0, "Le Nen permet de maîtriser son aura."), q("Quel est le prénom du partenaire de voyage le plus proche de Gon ?", ["Killua", "Kurapika", "Leorio", "Hisoka"], 0, "Gon et Killua deviennent rapidement amis." )],
      difficile: [q("Qui dirige l'Association des Hunters avant l'élection du nouveau président ?", ["Isaac Netero", "Beyond Netero", "Pariston Hill", "Cheadle Yorkshire"], 0, "Isaac Netero est le président de l'Association pendant l'arc des Fourmis chimères."), q("Qui dirige la Brigade Fantôme ?", ["Chrollo Lucilfer", "Feitan", "Phinks", "Nobunaga"], 0, "Chrollo Lucilfer est le chef de la Brigade Fantôme." )],
      legende: [q("Quel type de Nen correspond naturellement à Gon ?", ["Renforcement", "Matérialisation", "Manipulation", "Spécialisation"], 0, "Gon est de type Renforcement."), q("Comment s'appelle la chaîne de Kurapika qui peut immobiliser les membres de la Brigade Fantôme ?", ["Chain Jail", "Holy Chain", "Dowsing Chain", "Judgment Chain"], 0, "Chain Jail est réservée aux membres de la Brigade Fantôme." )]
    },
    "Chainsaw Man": {
      facile: [q("Comment s'appelle le démon-chien qui accompagne Denji ?", ["Pochita", "Kon", "Beam", "Miau"], 0, "Pochita est le compagnon de Denji."), q("Quel est le prénom du protagoniste ?", ["Denji", "Aki", "Kishibe", "Katana"], 0, "Denji est le héros de Chainsaw Man." )],
      normal: [q("Quel est le métier de Denji après son recrutement ?", ["Chasseur de démons de la Sécurité publique", "Inspecteur scolaire", "Pompier", "Pilote"], 0, "Denji rejoint les chasseurs de démons de la Sécurité publique."), q("Quel démon est associé au contrat d'Aki au début de l'histoire ?", ["Démon Renard", "Démon des Ombres", "Démon des Oiseaux", "Démon du Vent"], 0, "Aki utilise notamment un contrat avec le Démon Renard." )],
      difficile: [q("Quel démon est lié au contrat d'Himeno ?", ["Démon Fantôme", "Démon Renard", "Démon Requin", "Démon Ange"], 0, "Himeno utilise le pouvoir du Démon Fantôme."), q("Quel est le nom de la division spéciale où travaillent Denji et Power ?", ["Division spéciale 4", "Division 1", "Unité zéro", "Division de Kyoto"], 0, "Denji et Power rejoignent la Division spéciale 4." )],
      legende: [q("Quelle est la véritable nature de Pochita ?", ["Le Démon-Tronçonneuse", "Le Démon-Renard", "Le Démon-Fantôme", "Le Démon-Requin"], 0, "Pochita est lié au Démon-Tronçonneuse."), q("Quel est le nom du démon qui incarne la peur des armes à feu ?", ["Démon-Fusil", "Démon-Bombe", "Démon-Katana", "Démon-Éternité"], 0, "Le Démon-Fusil joue un rôle majeur dans l'univers de la série." )]
    },
    "Spy x Family": {
      facile: [q("Quel pouvoir Anya possède-t-elle ?", ["Lire les pensées", "Voir le futur", "Se téléporter", "Contrôler le feu"], 0, "Anya est télépathe et peut lire les pensées."), q("Quel est le métier secret de Loid Forger ?", ["Espion", "Assassin", "Policier", "Médecin légiste"], 0, "Loid est un espion connu sous le nom de Twilight." )],
      normal: [q("Quelle est l'identité secrète de Yor ?", ["Assassine", "Espionne", "Professeure", "Chasseuse"], 0, "Yor mène une double vie d'assassine."), q("Quel pouvoir le chien Bond possède-t-il ?", ["Voir des événements futurs", "Lire les pensées", "Devenir invisible", "Parler"], 0, "Bond a des visions de l'avenir." )],
      difficile: [q("Quel est le nom de code de Loid ?", ["Twilight", "Nightfall", "Thorn Princess", "Daybreak"], 0, "Loid travaille sous le nom de code Twilight."), q("Comment s'appelle l'opération que Loid doit mener ?", ["Opération Strix", "Opération Eden", "Opération Garden", "Opération Stella"], 0, "L'opération Strix est au cœur de la mission de Loid." )],
      legende: [q("Dans quelle école Anya est-elle inscrite ?", ["Académie Eden", "Académie de Westalis", "Institut Ostania", "École Berlint Nord"], 0, "Anya fréquente l'Académie Eden."), q("Quel est le nom de code de Yor dans son organisation ?", ["Princesse Ibara", "Twilight", "Nightfall", "Handler"], 0, "Yor est connue comme la Princesse Ibara (Thorn Princess)." )]
    },
    "Black Clover": {
      facile: [q("Quelle particularité Asta possède-t-il à sa naissance ?", ["Il n'a pas de magie", "Il contrôle tous les éléments", "Il est déjà Empereur-Mage", "Il peut lire l'avenir"], 0, "Asta ne possède pas de magie, mais utilise l'anti-magie."), q("Quel élément Yuno maîtrise-t-il principalement ?", ["Vent", "Eau", "Foudre", "Terre"], 0, "Yuno utilise principalement la magie du Vent." )],
      normal: [q("Dans quelle compagnie de Chevaliers-Mages Asta entre-t-il ?", ["Taureaux Noirs", "Lions Pourpres", "Aigles d'Argent", "Cerfs Turquoise"], 0, "Asta rejoint les Taureaux Noirs."), q("Qui est le capitaine des Taureaux Noirs ?", ["Yami Sukehiro", "Fuegoleon Vermillion", "Nozel Silva", "William Vangeance"], 0, "Yami Sukehiro est le capitaine de la compagnie." )],
      difficile: [q("Combien de feuilles possède le grimoire d'Asta ?", ["Cinq", "Trois", "Quatre", "Six"], 0, "Le grimoire d'Asta est un grimoire à cinq feuilles."), q("Quel type de magie utilise Noelle Silva ?", ["Magie de l'eau", "Magie du vent", "Magie de la roche", "Magie du feu"], 0, "Noelle est une utilisatrice de magie de l'Eau." )],
      legende: [q("Comment s'appelle le démon lié à l'anti-magie d'Asta ?", ["Liebe", "Zagred", "Lucifero", "Megicula"], 0, "Liebe est le démon associé à l'anti-magie."), q("Dans quel royaume se déroule principalement Black Clover ?", ["Royaume de Clover", "Royaume de Spade", "Royaume de Heart", "Royaume de Diamond"], 0, "Le Royaume de Clover est le cadre principal de l'histoire." )]
    },
    "Dragon Ball": {
      facile: [q("Quel est le nom du héros principal ?", ["Son Goku", "Vegeta", "Piccolo", "Krillin"], 0, "Son Goku est le protagoniste de Dragon Ball."), q("Combien de Dragon Balls faut-il réunir ?", ["Sept", "Cinq", "Six", "Neuf"], 0, "Les sept boules permettent d'invoquer le dragon." )],
      normal: [q("Quel est le nom du dragon invoqué sur Terre ?", ["Shenron", "Porunga", "Beerus", "Kami"], 0, "Shenron répond au rassemblement des sept Dragon Balls terrestres."), q("Quel est le nom de la race de Goku ?", ["Saiyan", "Namek", "Android", "Kaioshin"], 0, "Goku est un Saiyan." )],
      difficile: [q("Qui est le prince des Saiyans ?", ["Vegeta", "Broly", "Raditz", "Nappa"], 0, "Vegeta est le prince des Saiyans."), q("Quelle technique est emblématique de Goku ?", ["Kamehameha", "Getsuga Tensho", "Rasengan", "Detroit Smash"], 0, "Le Kamehameha est une technique signature de la série.")],
      legende: [q("Quel maître entraîne Goku enfant et enseigne le Kamehameha ?", ["Tortue Géniale", "Kaio", "Whis", "Karin"], 0, "Tortue Géniale est aussi appelé Muten Roshi."), q("Quel est le nom du monde associé aux Nameks ?", ["Namek", "Yardrat", "Sadala", "Vampa"], 0, "Namek est la planète d'origine des Nameks.")]
    },
    "Solo Leveling": {
      facile: [q("Quel est le nom du héros de Solo Leveling ?", ["Sung Jinwoo", "Yoo Jinho", "Cha Hae-In", "Go Gunhee"], 0, "Sung Jinwoo est le protagoniste."), q("Quel est le métier des combattants qui entrent dans les portails ?", ["Chasseurs", "Hokage", "Exorcistes", "Pourfendeurs"], 0, "Les chasseurs explorent les donjons apparus avec les portails.")],
      normal: [q("Quel rang possède Jinwoo au début de l'histoire ?", ["E", "A", "S", "B"], 0, "Jinwoo commence comme chasseur de rang E."), q("Quel phénomène permet à Jinwoo de progresser seul ?", ["Le Système", "Le Grimoire", "La Pierre rouge", "Le pacte des ombres"], 0, "Le Système lui propose des quêtes et une progression personnelle.")],
      difficile: [q("Quel est le nom de l'ami proche de Jinwoo qui l'accompagne souvent ?", ["Yoo Jinho", "Woo Jinchul", "Thomas Andre", "Baek Yoonho"], 0, "Yoo Jinho devient un allié proche de Jinwoo."), q("Comment s'appelle la capacité qui permet à Jinwoo de créer une armée à partir d'ombres ?", ["Extraction d'ombre", "Télékinésie", "Invocation de portail", "Transmutation"], 0, "L'extraction d'ombre est une capacité centrale de Jinwoo.")],
      legende: [q("Quel est le nom du père de Sung Jinwoo ?", ["Sung Il-Hwan", "Sung Jinah", "Go Gunhee", "Park Kyung-Hye"], 0, "Sung Il-Hwan est le père de Jinwoo."), q("Quel titre est associé à Jinwoo dans les développements avancés de l'histoire ?", ["Monarque des Ombres", "Roi des Dragons", "Empereur du Feu", "Maître des Portails"], 0, "Le Monarque des Ombres est le titre associé à son pouvoir majeur.")]
    }
  };

  const QUIZ_EXTRA = {
    "Naruto": {
      facile: [q("Qui enseigne à Naruto à l'Académie avant son équipe de genin ?", ["Iruka", "Kakashi", "Asuma", "Jiraiya"], 0, "Iruka Umino est l'un des premiers enseignants qui reconnaissent Naruto.")],
      normal: [q("Quel est le prénom de la mère de Naruto ?", ["Kushina", "Mikoto", "Mito", "Tsunade"], 0, "Kushina Uzumaki est la mère de Naruto.")],
      difficile: [q("Quel bijû était scellé en Gaara lorsqu'il était enfant ?", ["Shukaku", "Kurama", "Matatabi", "Isobu"], 0, "Shukaku est le démon à une queue associé à Gaara.")],
      legende: [q("Avec qui Hashirama Senju a-t-il fondé Konoha ?", ["Madara Uchiha", "Tobirama Senju", "Hiruzen Sarutobi", "Danzo Shimura"], 0, "Hashirama et Madara sont les fondateurs historiques de Konoha.")]
    },
    "One Piece": {
      facile: [q("Quel membre de l'équipage est le médecin ?", ["Tony Tony Chopper", "Usopp", "Brook", "Franky"], 0, "Chopper est le médecin des Chapeaux de paille.")],
      normal: [q("De quelle mer vient Luffy ?", ["East Blue", "West Blue", "North Blue", "South Blue"], 0, "Luffy grandit dans le village de Fuchsia, dans l'East Blue.")],
      difficile: [q("Quel est le surnom de Roronoa Zoro avant et pendant son aventure ?", ["Chasseur de pirates", "Chevalier du vent", "Roi du désert", "Tireur des mers"], 0, "Zoro est connu comme le Chasseur de pirates.")],
      legende: [q("Comment s'appelle le navire de l'équipage de Gol D. Roger ?", ["Oro Jackson", "Thousand Sunny", "Red Force", "Moby Dick"], 0, "L'Oro Jackson est le navire associé à Roger et à son équipage.")]
    },
    "Jujutsu Kaisen": {
      facile: [q("Quel personnage utilise un marteau et des clous comme outils de combat ?", ["Nobara Kugisaki", "Maki Zenin", "Mai Zenin", "Shoko Ieiri"], 0, "Nobara utilise sa technique avec un marteau, des clous et des poupées de paille.")],
      normal: [q("Quel est le prénom de Fushiguro ?", ["Megumi", "Toji", "Noritoshi", "Atsuya"], 0, "Megumi Fushiguro est un élève de l'école d'exorcisme de Tokyo.")],
      difficile: [q("Quel grade d'exorciste possède Kento Nanami ?", ["Grade 1", "Grade 4", "Grade spécial", "Grade 3"], 0, "Nanami est reconnu comme un exorciste de grade 1.")],
      legende: [q("Quel est le nom de la technique innée de Megumi ?", ["Technique des Dix Ombres", "Technique de la Manipulation des Esprits", "Technique de Projection", "Technique de Ratio"], 0, "Megumi hérite de la technique des Dix Ombres de sa famille.")]
    },
    "Demon Slayer": {
      facile: [q("Quel est le prénom du jeune pourfendeur qui utilise le souffle de la Foudre ?", ["Zenitsu", "Inosuke", "Genya", "Muichiro"], 0, "Zenitsu Agatsuma est associé au souffle de la Foudre.")],
      normal: [q("Quel souffle Inosuke utilise-t-il ?", ["Souffle de la Bête", "Souffle de l'Eau", "Souffle de la Flamme", "Souffle de l'Insecte"], 0, "Inosuke a développé le Souffle de la Bête.")],
      difficile: [q("Qui entraîne Tanjiro avant la Sélection finale ?", ["Sakonji Urokodaki", "Tengen Uzui", "Shinobu Kocho", "Gyomei Himejima"], 0, "Urokodaki prépare Tanjiro pendant son entraînement à la montagne.")],
      legende: [q("Quel est le nom du démon à l'origine de la plupart des démons de l'histoire ?", ["Muzan Kibutsuji", "Akaza", "Kokushibo", "Doma"], 0, "Muzan Kibutsuji est à l'origine de la transformation de nombreux démons.")]
    },
    "Attack on Titan": {
      facile: [q("Quel est le nom du caporal souvent considéré comme le soldat le plus fort de l'humanité ?", ["Levi Ackerman", "Jean Kirstein", "Connie Springer", "Hange Zoë"], 0, "Levi Ackerman est célèbre pour ses capacités de combattant.")],
      normal: [q("Comment s'appelle la mère d'Eren ?", ["Carla Yeager", "Dina Fritz", "Karla Reiss", "Mina Carolina"], 0, "Carla Yeager est la mère d'Eren.")],
      difficile: [q("Quel est le prénom du commandant Erwin ?", ["Erwin Smith", "Erwin Braun", "Erwin Fritz", "Erwin Ackerman"], 0, "Erwin Smith dirige le Bataillon d'exploration.")],
      legende: [q("Quelle famille royale est liée au Titan Originel et aux murs ?", ["Famille Reiss", "Famille Ackerman", "Famille Braun", "Famille Leonhart"], 0, "La famille Reiss est étroitement liée au pouvoir du Titan Originel.")]
    },
    "My Hero Academia": {
      facile: [q("Quel est le surnom de héros d'Izuku Midoriya ?", ["Deku", "Dynamight", "Red Riot", "Ingenium"], 0, "Deku devient le nom de héros d'Izuku.")],
      normal: [q("Quel est l'alter de Tenya Iida ?", ["Moteur", "Explosion", "Création", "Rubber"], 0, "L'alter Moteur de Tenya lui donne une grande vitesse.")],
      difficile: [q("Quel héros est le père de Shoto Todoroki ?", ["Endeavor", "All Might", "Hawks", "Best Jeanist"], 0, "Endeavor est le père de Shoto et un héros professionnel.")],
      legende: [q("Quel est le nom civil d'All Might ?", ["Toshinori Yagi", "Shota Aizawa", "Hizashi Yamada", "Enji Todoroki"], 0, "All Might est le nom de héros de Toshinori Yagi.")]
    },
    "Bleach": {
      facile: [q("Quel est le prénom de la sœur de Rukia ?", ["Hisana", "Orihime", "Yoruichi", "Rangiku"], 0, "Hisana Kuchiki est la sœur aînée de Rukia.")],
      normal: [q("Quel peuple représente Uryû Ishida ?", ["Les Quincy", "Les Shinigami", "Les Arrancar", "Les Fullbringers"], 0, "Uryû est un Quincy, héritier d'une tradition de chasseurs de Hollows.")],
      difficile: [q("Quel est le nom du Zanpakutô de Byakuya Kuchiki ?", ["Senbonzakura", "Zangetsu", "Hyorinmaru", "Benihime"], 0, "Senbonzakura est le Zanpakutô de Byakuya.")],
      legende: [q("Quel est le nom de la forme finale du Bankai de Renji ?", ["Sôô Zabimaru", "Tensa Zangetsu", "Kannonbiraki Benihime Aratame", "Daiguren Hyôrinmaru"], 0, "Sôô Zabimaru est le nom révélé pour le Bankai de Renji.")]
    },
    "Hunter x Hunter": {
      facile: [q("Quel est le prénom du père de Gon ?", ["Ging", "Leorio", "Silva", "Isaac"], 0, "Ging Freecss est le père de Gon.")],
      normal: [q("Quel est le nom de la famille d'assassins de Killua ?", ["Zoldyck", "Freecss", "Kurta", "Nostrade"], 0, "Killua est né dans la famille Zoldyck.")],
      difficile: [q("Quel est le nom de la troupe criminelle dirigée par Chrollo ?", ["Brigade Fantôme", "Association des Hunters", "Famille Zoldyck", "Brigade des Ombres"], 0, "Chrollo dirige la Brigade Fantôme.")],
      legende: [q("Quelle est la catégorie de Nen de Kurapika lorsqu'il active ses yeux écarlates ?", ["Spécialisation", "Renforcement", "Émission", "Transformation"], 0, "Les yeux écarlates font passer Kurapika dans la catégorie Spécialisation.")]
    },
    "Chainsaw Man": {
      facile: [q("Quel est le nom du démon qui prend la forme d'un petit chien-tronçonneuse ?", ["Pochita", "Beam", "Kon", "Miau"], 0, "Pochita devient le compagnon et le cœur de Denji.")],
      normal: [q("Quel est le prénom de la chasseuse connue comme Blood Fiend ?", ["Power", "Kobeni", "Himeno", "Reze"], 0, "Power est une Blood Fiend qui rejoint l'équipe de Denji.")],
      difficile: [q("Quel est le nom du supérieur qui dirige l'équipe de Denji au début ?", ["Makima", "Kishibe", "Aki", "Kurose"], 0, "Makima recrute Denji au sein de la Sécurité publique.")],
      legende: [q("Quel est le nom de l'arc du manga où Denji rencontre Reze ?", ["Arc de la Bombe", "Arc des Assassins", "Arc du Katana", "Arc de l'Éternité"], 0, "La partie consacrée à Reze est généralement appelée l'arc de la Bombe.")]
    },
    "Spy x Family": {
      facile: [q("Quel est le nom de famille de la famille d'opération de Loid ?", ["Forger", "Desmond", "Blackbell", "Briar"], 0, "Loid, Yor et Anya utilisent le nom Forger pour leur famille.")],
      normal: [q("Quel est le nom de code de Yor dans son travail secret ?", ["Thorn Princess", "Twilight", "Nightfall", "Handler"], 0, "Yor est connue sous le nom de Thorn Princess.")],
      difficile: [q("Quel est le nom du chien de la famille Forger ?", ["Bond", "Max", "Franky", "Bill"], 0, "Bond est le chien adopté par la famille Forger.")],
      legende: [q("Quel est le nom de code de Fiona Frost ?", ["Nightfall", "Twilight", "Thorn Princess", "Daybreak"], 0, "Fiona Frost travaille sous le nom de code Nightfall.")]
    },
    "Black Clover": {
      facile: [q("Quel est le nom du grimoire reçu par Asta ?", ["Grimoire à cinq feuilles", "Grimoire à trois feuilles", "Grimoire à quatre feuilles", "Grimoire sans feuilles"], 0, "Asta reçoit un grimoire à cinq feuilles.")],
      normal: [q("Quel est le prénom du capitaine des Taureaux Noirs ?", ["Yami", "Julius", "Fuegoleon", "Nozel"], 0, "Yami Sukehiro est le capitaine des Taureaux Noirs.")],
      difficile: [q("Quel est le nom du royaume voisin dirigé par les Zogratis ?", ["Royaume de Spade", "Royaume de Clover", "Royaume de Heart", "Royaume de Diamond"], 0, "Le Royaume de Spade est gouverné par la famille Zogratis.")],
      legende: [q("Quel est le nom du démon lié à Asta ?", ["Liebe", "Zagred", "Lucifero", "Megicula"], 0, "Liebe est le démon associé à l'anti-magie d'Asta.")]
    },
    "Dragon Ball": {
      facile: [q("Quel est le nom du fils aîné de Goku ?", ["Gohan", "Goten", "Trunks", "Bardock"], 0, "Son Gohan est le fils aîné de Goku et Chi-Chi.")],
      normal: [q("Quelle est la planète d'origine de Piccolo ?", ["Namek", "Terre", "Végéta", "Yardrat"], 0, "Piccolo est lié au peuple Namek.")],
      difficile: [q("Quel dieu de la destruction est associé à l'univers 7 ?", ["Beerus", "Champa", "Bills Kai", "Zeno"], 0, "Beerus est le dieu de la destruction de l'univers 7.")],
      legende: [q("Quel est le nom du père de Goku ?", ["Bardock", "Raditz", "Nappa", "Paragus"], 0, "Bardock est le père de Goku et Raditz.")]
    },
    "Solo Leveling": {
      facile: [q("Quel est le prénom de la sœur de Sung Jinwoo ?", ["Jinah", "Hae-In", "Joohee", "Soo-Hyun"], 0, "Sung Jinah est la sœur cadette de Jinwoo.")],
      normal: [q("Quel est le nom du chasseur de rang S qui dirige l'association coréenne au début ?", ["Go Gunhee", "Yoo Jinho", "Baek Yoonho", "Choi Jong-In"], 0, "Go Gunhee est le président de l'Association coréenne des chasseurs.")],
      difficile: [q("Quel est le nom de l'ombre chevalier fidèle à Jinwoo ?", ["Igris", "Jinho", "Kargalgan", "Tusk"], 0, "Igris est l'une des ombres les plus reconnaissables de Jinwoo.")],
      legende: [q("Quel est le nom du père de Sung Jinwoo ?", ["Sung Il-Hwan", "Go Gunhee", "Sung Jinah", "Hwang Dongsoo"], 0, "Sung Il-Hwan est le père de Jinwoo.")]
    }
  };
  Object.entries(QUIZ_EXTRA).forEach(([universe, levels]) => Object.entries(levels).forEach(([level, items]) => QUIZ_BANK[universe][level].push(...items)));

  const NEW_UNIVERSES = {
    "Fire Force": {
      facile: [q("Quel est le prénom du héros qui veut devenir un héros ?", ["Shinra", "Arthur", "Obi", "Vulcan"], 0, "Shinra Kusakabe est le protagoniste de Fire Force."), q("Comment s'appelle l'organisation qui combat les combustions humaines spontanées ?", ["Force spéciale de pompiers", "Brigade d'exploration", "Corps des pourfendeurs", "Association des Hunters"], 0, "Les brigades de la Force spéciale de pompiers combattent les Infernaux."), q("Quel est le nom de famille de Shinra ?", ["Kusakabe", "Boyle", "Obi", "Shinmon"], 0, "Le héros de Fire Force se nomme Shinra Kusakabe.")],
      normal: [q("Qui commande la 8e brigade ?", ["Akitaru Obi", "Benimaru Shinmon", "Joker", "Leonard Burns"], 0, "Akitaru Obi est le capitaine de la 8e brigade."), q("Quel est le rêve d'Arthur Boyle ?", ["Devenir un chevalier", "Devenir empereur", "Devenir médecin", "Devenir capitaine de la 8e brigade"], 0, "Arthur se voit comme un chevalier et combat avec cette identité."), q("Quel est le pouvoir d'Arthur ?", ["Plasma et épée Excalibur", "Contrôle de l'eau", "Télépathie", "Glace"], 0, "Arthur façonne son plasma en une épée qu'il appelle Excalibur.")],
      difficile: [q("Qui est le capitaine de la 7e brigade ?", ["Benimaru Shinmon", "Akitaru Obi", "Joker", "Konro Sagamiya"], 0, "Benimaru dirige la 7e brigade à Asakusa."), q("Quel personnage est connu comme le Pilier de la 8e brigade ?", ["Shinra Kusakabe", "Arthur Boyle", "Vulcan Joseph", "Takehisa Hinawa"], 0, "Shinra est l'un des Piliers liés à l'Adolla Burst."), q("Quel est le métier de Vulcan Joseph avant son engagement avec la 8e brigade ?", ["Ingénieur et mécanicien", "Médecin", "Enquêteur", "Professeur"], 0, "Vulcan est un ingénieur spécialisé dans la mécanique.")],
      legende: [q("Comment s'appelle le phénomène reliant certaines personnes à Adolla ?", ["Adolla Link", "Soul Resonance", "Mana Link", "Ether Drive"], 0, "L'Adolla Link est un lien entre les personnes connectées à Adolla."), q("Quel est le prénom du frère cadet de Shinra ?", ["Shô", "Maki", "Tamaki", "Iris"], 0, "Shô Kusakabe est le frère cadet de Shinra ; il est souvent présenté comme son petit frère."), q("Quel membre de la 8e brigade est spécialiste du tir et du réglage des armes ?", ["Takehisa Hinawa", "Akitaru Obi", "Vulcan Joseph", "Arthur Boyle"], 0, "Takehisa Hinawa est un spécialiste du tir qui règle les armes pour moduler la puissance des flammes.")]
    },
    "Tokyo Revengers": {
      facile: [q("Qui est le héros qui voyage dans le temps ?", ["Takemichi Hanagaki", "Manjiro Sano", "Ken Ryuguji", "Keisuke Baji"], 0, "Takemichi est le protagoniste qui tente de changer le futur."), q("Quel est le nom du gang de Mikey ?", ["Tokyo Manji Gang", "Black Bulls", "Bonten Academy", "Valhalla Hunters"], 0, "Mikey dirige le Tokyo Manji Gang, aussi appelé Toman."), q("Qui est l'amie d'enfance que Takemichi veut sauver ?", ["Hinata Tachibana", "Emma Sano", "Yuzuha Shiba", "Senju Kawaragi"], 0, "Hinata est au cœur de la motivation de Takemichi.")],
      normal: [q("Quel est le vrai prénom de Mikey ?", ["Manjiro", "Ken", "Takashi", "Keisuke"], 0, "Mikey est le surnom de Manjiro Sano."), q("Quel est le surnom de Ken Ryuguji ?", ["Draken", "Mikey", "Baji", "Smiley"], 0, "Ken Ryuguji est connu sous le nom de Draken."), q("Quel est le rôle de Draken dans Toman au début ?", ["Vice-président", "Trésorier", "Médecin", "Fondateur unique"], 0, "Draken est le vice-président du Tokyo Manji Gang.")],
      difficile: [q("Quel membre de Toman dirige la première division de Toman à cette période ?", ["Keisuke Baji", "Takemichi", "Chifuyu", "Mitsuya"], 0, "Keisuke Baji dirige la première division de Toman à cette période."), q("Quel est le prénom de Baji ?", ["Keisuke", "Kazutora", "Takashi", "Nahoya"], 0, "Keisuke Baji est l'un des membres fondateurs de Toman."), q("Quel est le prénom de Mitsuya ?", ["Takashi", "Hakkai", "Shuji", "Rindou"], 0, "Takashi Mitsuya est un membre fondateur et un pilier de Toman.")],
      legende: [q("Quel est le nom du gang lié à Shinichiro Sano ?", ["Black Dragon", "Valhalla", "Tenjiku", "Moebius"], 0, "Shinichiro est associé à la fondation du gang Black Dragon."), q("Quel est le lien familial entre Emma et Mikey ?", ["Demi-sœur", "Cousine", "Sœur jumelle", "Aucun lien familial"], 0, "Emma Sano est la demi-sœur de Manjiro Sano, surnommé Mikey."), q("Quel est le prénom du frère aîné de Mikey ?", ["Shinichiro", "Izana", "Senju", "Taiju"], 0, "Shinichiro Sano est le frère aîné de Mikey.")]
    },
    "Blue Lock": {
      facile: [q("Quel sport est au centre de Blue Lock ?", ["Football", "Basketball", "Baseball", "Rugby"], 0, "Blue Lock est un projet centré sur la création d'un attaquant de football."), q("Quel est le prénom du protagoniste Isagi ?", ["Yoichi", "Rin", "Seishiro", "Meguru"], 0, "Yoichi Isagi est le personnage principal."), q("Qui dirige le projet Blue Lock ?", ["Jinpachi Ego", "Anri Teieri", "Noel Noa", "Lavinho"], 0, "Jinpachi Ego conçoit et dirige le programme Blue Lock.")],
      normal: [q("Quel est le prénom de Bachira ?", ["Meguru", "Rin", "Hyoma", "Reo"], 0, "Meguru Bachira est connu pour son dribble créatif."), q("Quel est le prénom de Nagi ?", ["Seishiro", "Yoichi", "Shoei", "Rensuke"], 0, "Seishiro Nagi est un joueur naturellement doué."), q("Qui est le coéquipier et ami de Nagi au début ?", ["Reo Mikage", "Rin Itoshi", "Barou Shoei", "Kunigami Rensuke"], 0, "Reo Mikage découvre le football avec Nagi.")],
      difficile: [q("Quel est le prénom de Rin Itoshi ?", ["Rin", "Sae", "Ryusei", "Oliver"], 0, "Rin Itoshi est le jeune frère de Sae Itoshi."), q("Quel est le prénom de Barou ?", ["Shoei", "Hyoma", "Jingo", "Aoshi"], 0, "Shoei Barou est souvent surnommé le Roi."), q("Quel poste Isagi veut-il devenir au plus haut niveau ?", ["Attaquant", "Gardien", "Défenseur central", "Arbitre"], 0, "Le but du programme est de former l'attaquant ultime.")],
      legende: [q("Quel joueur est connu comme le meilleur attaquant du monde au début du projet ?", ["Noel Noa", "Jinpachi Ego", "Eita Otoya", "Anri Teieri"], 0, "Noel Noa est présenté comme le meilleur attaquant du monde."), q("Quel est le prénom de l'aîné des frères Itoshi ?", ["Sae", "Rin", "Ryusei", "Kaiser"], 0, "Sae Itoshi est le grand frère de Rin."), q("Quel joueur est surnommé le génie du football par son entourage ?", ["Seishiro Nagi", "Gurimu Igarashi", "Jingo Raichi", "Okuhito Iemon"], 0, "Nagi se distingue par son talent naturel et son contrôle de balle.")]
    },
    "Frieren": {
      facile: [q("Quelle est la nature de Frieren ?", ["Elfe", "Humaine", "Naine", "Démon"], 0, "Frieren est une mage elfe dont la vie est très longue."), q("Quel est le métier principal de Frieren ?", ["Mage", "Guerrière", "Forgeronne", "Prêtresse"], 0, "Frieren est une mage spécialisée dans la magie."), q("Qui accompagne Frieren après la première grande aventure ?", ["Fern", "Aura", "Serie", "Flamme"], 0, "Fern devient l'apprentie de Frieren.")],
      normal: [q("Quel est le nom du héros humain du groupe originel ?", ["Himmel", "Heiter", "Eisen", "Stark"], 0, "Himmel était le héros du groupe qui a vaincu le Roi des démons."), q("Quel est le rôle de Stark ?", ["Guerrier", "Mage", "Prêtre", "Marchand"], 0, "Stark est un guerrier entraîné par Eisen."), q("Qui est le maître de Fern ?", ["Frieren", "Serie", "Flamme", "Heiter"], 0, "Fern apprend la magie auprès de Frieren.")],
      difficile: [q("Quel est le nom du maître de Frieren ?", ["Flamme", "Serie", "Heiter", "Himmel"], 0, "Flamme est la grande mage qui a formé Frieren."), q("Quel est le nom du prêtre qui accompagne le groupe de Himmel ?", ["Heiter", "Eisen", "Stark", "Sein"], 0, "Heiter est le prêtre du groupe originel."), q("Quel est le nom du nain guerrier du groupe de Himmel ?", ["Eisen", "Heiter", "Himmel", "Kraft"], 0, "Eisen est le guerrier nain du groupe de héros.")],
      legende: [q("Quel rang Fern obtient-elle à l'issue de l'examen des mages ?", ["Mage de première classe", "Mage de deuxième classe", "Mage suprême", "Apprentie mage"], 0, "Fern réussit l'examen et obtient le rang de mage de première classe."), q("Quel est le nom de la grande mage qui dirige l'association des mages ?", ["Serie", "Flamme", "Frieren", "Fern"], 0, "Serie est une figure majeure de l'association des mages."), q("Quel est le nom du groupe de héros qui a vaincu le Roi des démons ?", ["Groupe de Himmel", "Groupe de Frieren", "Ordre de Serie", "Guilde du Nord"], 0, "Le groupe de Himmel comprend Himmel, Frieren, Heiter et Eisen.")]
    },
    "Fairy Tail": {
      facile: [q("Quel est le nom de la guilde de Natsu ?", ["Fairy Tail", "Blue Pegasus", "Lamia Scale", "Sabertooth"], 0, "Natsu et ses amis appartiennent à Fairy Tail."), q("Quel type de magie Natsu utilise-t-il ?", ["Dragon Slayer du feu", "Magie de glace", "Magie céleste", "Magie des cartes"], 0, "Natsu est un Dragon Slayer du feu."), q("Quel est le nom de la partenaire Exceed de Natsu ?", ["Happy", "Carla", "Panther Lily", "Frosch"], 0, "Happy accompagne Natsu dans ses aventures.")],
      normal: [q("Quel est le prénom de la mage céleste de l'équipe de Natsu ?", ["Lucy", "Erza", "Juvia", "Levy"], 0, "Lucy Heartfilia utilise la magie des esprits célestes."), q("Quel surnom est associé à Erza Scarlet ?", ["Titania", "Salamander", "Loup blanc", "Dragon noir"], 0, "Erza est connue comme Titania, la reine des fées."), q("Quel élément Gray Fullbuster maîtrise-t-il ?", ["Glace", "Feu", "Foudre", "Terre"], 0, "Gray utilise la magie de création de glace.")],
      difficile: [q("Quel est le nom du maître de guilde pendant une grande partie de l'histoire ?", ["Makarov Dreyar", "Gildarts Clive", "Laxus Dreyar", "Jellal Fernandes"], 0, "Makarov dirige Fairy Tail pendant plusieurs arcs."), q("Quel Dragon Slayer est lié à la magie céleste des dragons ?", ["Wendy Marvell", "Cobra", "Sting", "Rogue"], 0, "Wendy est une Dragon Slayer du ciel."), q("Quel est le prénom du père de Lucy ?", ["Jude", "Layla", "Makarov", "Zeref"], 0, "Jude Heartfilia est le père de Lucy.")],
      legende: [q("Quel dragon a élevé Natsu ?", ["Igneel", "Metalicana", "Grandeeney", "Weisslogia"], 0, "Igneel a élevé Natsu et lui a enseigné la magie Dragon Slayer."), q("Quel mage est connu sous le nom de Spriggan 12 et règne sur l'empire Alvarez ?", ["Zeref", "Mavis", "Makarov", "Hades"], 0, "Zeref est l'empereur de l'empire Alvarez."), q("Quel est le nom de la première maîtresse de guilde de Fairy Tail ?", ["Mavis Vermillion", "Erza Scarlet", "Porlyusica", "Irene Belserion"], 0, "Mavis est la première maîtresse de Fairy Tail.")]
    },
    "Fullmetal Alchemist: Brotherhood": {
      facile: [q("Quel est le prénom du frère cadet d'Edward ?", ["Alphonse", "Roy", "Ling", "Scar"], 0, "Alphonse Elric est le frère cadet d'Edward."), q("Quel art les frères Elric pratiquent-ils ?", ["Alchimie", "Ninjutsu", "Nen", "Magie céleste"], 0, "Edward et Alphonse sont des alchimistes."), q("Quel est le surnom d'Edward ?", ["Fullmetal Alchemist", "Flame Alchemist", "Scarlet Alchemist", "Crystal Alchemist"], 0, "Edward est connu comme le Fullmetal Alchemist.")],
      normal: [q("Quel est le nom de l'amie d'enfance mécanicienne des frères ?", ["Winry Rockbell", "Riza Hawkeye", "Lan Fan", "Olivier Armstrong"], 0, "Winry est mécanicienne d'automail et une amie proche des Elric."), q("Quel alchimiste d'État maîtrise les flammes ?", ["Roy Mustang", "Alex Louis Armstrong", "Shou Tucker", "Tim Marcoh"], 0, "Roy Mustang est l'Alchimiste de Flamme."), q("Quel est le nom du pays où se déroule l'histoire ?", ["Amestris", "Xing", "Drachma", "Creta"], 0, "Amestris est le pays central de Fullmetal Alchemist.")],
      difficile: [q("Quel principe fondamental gouverne l'alchimie dans l'œuvre ?", ["Échange équivalent", "Énergie infinie", "Loi du plus fort", "Pacte des esprits"], 0, "L'alchimie repose sur le principe de l'échange équivalent."), q("Quel est le nom du père d'Edward et Alphonse ?", ["Van Hohenheim", "King Bradley", "Roy Mustang", "Scar"], 0, "Van Hohenheim est le père des frères Elric."), q("Quel grade militaire Roy Mustang souhaite-t-il atteindre ?", ["Fuhrer", "Général de brigade", "Colonel général du Nord", "Commandant de la garde"], 0, "Roy nourrit l'ambition de devenir Fuhrer pour réformer le pays.")],
      legende: [q("Quel est le nom du premier Homunculus créé dans l'histoire ancienne ?", ["Pride", "Lust", "Envy", "Gluttony"], 0, "Pride est le premier Homunculus selon les révélations de Brotherhood."), q("Quel personnage est connu comme le Fuhrer King Bradley ?", ["Wrath", "Greed", "Pride", "Sloth"], 0, "King Bradley est l'homunculus Wrath."), q("Quel est le nom de la porte liée à la connaissance alchimique ?", ["Porte de la Vérité", "Porte d'Amestris", "Porte du Nord", "Porte du Dragon"], 0, "La Porte de la Vérité apparaît lors des transmutations humaines interdites.")]
    },
    "Mob Psycho 100": {
      facile: [q("Quel est le vrai prénom de Mob ?", ["Shigeo", "Ritsu", "Teruki", "Arataka"], 0, "Mob est le surnom de Shigeo Kageyama."), q("Quel type de pouvoir Shigeo possède-t-il ?", ["Pouvoirs psychiques", "Magie du feu", "Alchimie", "Nen"], 0, "Shigeo est un puissant esper aux capacités psychiques."), q("Quel est le surnom de Reigen ?", ["Maître de Mob", "Roi des esprits", "Chef des espers", "Professeur de magie"], 0, "Reigen se présente comme le mentor de Mob.")],
      normal: [q("Quel est le prénom du petit frère de Shigeo ?", ["Ritsu", "Teruki", "Dimple", "Sho"], 0, "Ritsu Kageyama est le petit frère de Shigeo."), q("Quel est le nom de l'esprit qui accompagne souvent Mob et Reigen ?", ["Dimple", "Tenga", "Musashi", "Koyama"], 0, "Dimple est un esprit qui évolue au fil de la série."), q("Quel club scolaire accueille Shigeo pour l'aider à se développer physiquement ?", ["Club d'amélioration physique", "Club de télépathie", "Club d'alchimie", "Club de théâtre"], 0, "Le club d'amélioration physique soutient Shigeo sans juger ses pouvoirs.")],
      difficile: [q("Quel est le prénom de l'esper connu sous le nom de Teru ?", ["Teruki", "Tenga", "Sho", "Ritsu"], 0, "Teruki Hanazawa est souvent appelé Teru."), q("Quel est le nom de l'organisation de Reigen ?", ["Bureau des esprits et autres choses", "Société des psychiques", "Club des exorcistes", "Agence des médiums"], 0, "Reigen dirige le Bureau des esprits et autres choses."), q("Quel est le nom du père de Shigeo et Ritsu ?", ["Kageyama", "Reigen", "Suzuki", "Koyama"], 0, "Les frères portent le nom de famille Kageyama.")],
      legende: [q("Quel est le nom du chef de la Griffe ?", ["Toichiro Suzuki", "Sho Suzuki", "Keiji Mogami", "Dimple"], 0, "Toichiro Suzuki dirige l'organisation Claw, appelée la Griffe."), q("Quel est le nom de l'esprit qui met Mob à l'épreuve dans cette partie ?", ["Keiji Mogami", "Toichiro Suzuki", "Dimple", "Sho Suzuki"], 0, "Keiji Mogami est l'esprit puissant qui met Mob à l'épreuve."), q("Quel est le nom de la capacité de Shigeo lorsqu'il atteint un état émotionnel extrême ?", ["Explosion à 100 %", "Mode Sage", "Bankai", "Domaine"], 0, "La série représente les émotions de Mob par un compteur qui atteint 100 %.")]
    }
  };
  Object.entries(NEW_UNIVERSES).forEach(([name, levels]) => { QUIZ_BANK[name] = levels; });

  // V10 : nouveaux univers et questions supplémentaires pour étoffer les niveaux.
  const QUIZ_EXTRA_V10 = {
    "Naruto": {
      facile:[q("Quel est le nom du coéquipier de Naruto dans l'équipe 7 ?",["Sasuke Uchiha","Kiba Inuzuka","Shino Aburame","Neji Hyuga"],0,"Sasuke est le deuxième élève de l'équipe 7 au départ.")],
      normal:[q("Quel est le nom du sensei de Sakura après la première grande partie de l'histoire ?",["Tsunade","Kurenai","Anko","Kushina"],0,"Sakura est entraînée par la cinquième Hokage.")],
      difficile:[q("Quel est le nom du père de Kakashi ?",["Sakumo Hatake","Fugaku Uchiha","Danzo Shimura","Hiruzen Sarutobi"],0,"Sakumo est connu sous le surnom de Croc blanc de Konoha.")],
      legende:[q("Quel est le nom de la technique de téléportation spatio-temporelle de Minato ?",["Hiraishin no Jutsu","Chidori","Amaterasu","Kage Bunshin"],0,"Le Hiraishin permet à Minato de se déplacer vers des marques préalablement posées.")]
    },
    "One Piece": {
      facile:[q("Quel est le nom du renne médecin de l'équipage ?",["Tony Tony Chopper","Brook","Franky","Jinbe"],0,"Chopper est le médecin des Chapeaux de paille.")],
      normal:[q("Quel est le nom de l'île natale de Sanji ?",["Germa","Drum","Cocoyashi","Ohara"],0,"Sanji est lié au royaume de Germa.")],
      difficile:[q("Quel est le nom du royaume où Vivi est princesse ?",["Alabasta","Dressrosa","Wano","Sakura"],0,"Nefertari Vivi est la princesse d'Alabasta.")],
      legende:[q("Quel est le nom du navire de Gol D. Roger ?",["Oro Jackson","Red Force","Moby Dick","Thousand Sunny"],0,"L'Oro Jackson est le navire de l'équipage de Roger.")]
    },
    "Jujutsu Kaisen": {
      facile:[q("Quel est le nom de famille de Nobara ?",["Kugisaki","Zenin","Fushiguro","Ieiri"],0,"Nobara Kugisaki est une élève de première année.")],
      normal:[q("Quel est le nom de l'outil utilisé par Nobara ?",["Marteau et clous","Éventail","Katana","Arc"],0,"Nobara se sert d'un marteau, de clous et d'une poupée de paille.")],
      difficile:[q("Quel est le nom de la technique de Kento Nanami ?",["Technique du Ratio","Dix Ombres","Discours maudit","Boogie Woogie"],0,"Nanami exploite un point faible selon un ratio de sept à trois.")],
      legende:[q("Quel est le nom de l'ancien corps utilisé par Kenjaku dans une partie majeure du récit ?",["Suguru Geto","Satoru Gojo","Toji Fushiguro","Kento Nanami"],0,"Kenjaku utilise le corps de Suguru Geto.")]
    },
    "Demon Slayer": {
      facile:[q("Quel est le nom du père de Tanjiro ?",["Tanjuro Kamado","Sakonji Urokodaki","Kagaya Ubuyashiki","Shinjuro Rengoku"],0,"Tanjuro est le père de Tanjiro.")],
      normal:[q("Quel Pilier utilise le souffle de l'Eau ?",["Giyu Tomioka","Tengen Uzui","Mitsuri Kanroji","Sanemi Shinazugawa"],0,"Giyu est le Pilier de l'Eau.")],
      difficile:[q("Quel est le nom du maître de Zenitsu ?",["Jigoro Kuwajima","Sakonji Urokodaki","Kagaya Ubuyashiki","Shinjuro Rengoku"],0,"Jigoro entraîne Zenitsu au souffle de la Foudre.")],
      legende:[q("Quel est le nom du souffle originel mentionné dans l'histoire ?",["Souffle du Soleil","Souffle de la Brume","Souffle de l'Amour","Souffle de la Bête"],0,"Le Souffle du Soleil est à l'origine des autres styles de respiration.")]
    },
    "Attack on Titan": {
      facile:[q("Quel personnage est recueilli par la famille Yeager ?",["Mikasa","Historia","Sasha","Pieck"],0,"Mikasa est recueillie par la famille Yeager.")],
      normal:[q("Quel est le nom du chevalier connu pour sa cuisine et son humour ?",["Sasha Blouse","Levi Ackerman","Armin Arlert","Marco Bott"],0,"Sasha est souvent associée à son amour de la nourriture.")],
      difficile:[q("Quel est le prénom du commandant Hange ?",["Hange Zoë","Hange Braun","Hange Reiss","Hange Smith"],0,"Hange Zoë est une chercheuse et commandante du Bataillon d'exploration.")],
      legende:[q("Quel est le nom du Titan lié à la capacité de durcir son corps ?",["Titan Cuirassé","Titan Bestial","Titan Charrette","Titan Mâchoire"],0,"Le Titan Cuirassé se distingue par sa protection corporelle.")]
    },
    "My Hero Academia": {
      facile:[q("Quel est le nom du héros numéro un au début de la série ?",["All Might","Endeavor","Hawks","Best Jeanist"],0,"All Might est le symbole de la paix au début du récit.")],
      normal:[q("Quel est le nom du pouvoir de Shoto Todoroki ?",["Mi-froid mi-chaud","Explosion","Zéro gravité","Fibres"],0,"Son Alter lui permet de produire de la glace et du feu.")],
      difficile:[q("Quel est le prénom du directeur de l'académie U.A. ?",["Nezu","Aizawa","Present Mic","Power Loader"],0,"Nezu dirige l'académie U.A.")],
      legende:[q("Quel est le nom de l'Alter de Hawks ?",["Ailes féroces","Hellflame","Rembobinage","Création"],0,"L'Alter de Hawks est connu sous le nom de Fierce Wings en anglais.")]
    },
    "Bleach": {
      facile:[q("Quel est le nom du Zanpakutō d'Ichigo ?",["Zangetsu","Sode no Shirayuki","Senbonzakura","Hyorinmaru"],0,"Zangetsu est le Zanpakutō d'Ichigo.")],
      normal:[q("Quel est le nom du Zanpakutō de Rukia ?",["Sode no Shirayuki","Zangetsu","Senbonzakura","Hyorinmaru"],0,"Sode no Shirayuki est le Zanpakutō de Rukia.")],
      difficile:[q("Quel capitaine dirige la 6e division ?",["Byakuya Kuchiki","Kenpachi Zaraki","Shunsui Kyoraku","Toshiro Hitsugaya"],0,"Byakuya est le capitaine de la sixième division.")],
      legende:[q("Quel est le nom de la résidence du Roi des âmes ?",["Palais royal","Seireitei","Las Noches","Rukongai"],0,"Le Palais royal abrite le Roi des âmes.")]
    },
    "Hunter x Hunter": {
      facile:[q("Quel est le nom du père de Gon ?",["Ging Freecss","Silva Zoldyck","Isaac Netero","Maha Zoldyck"],0,"Ging est le père de Gon.")],
      normal:[q("Quel est le nom de la technique de base permettant de contrôler son aura ?",["Nen","Chakra","Reiatsu","Mana"],0,"Le Nen est le système de pouvoir central de Hunter x Hunter.")],
      difficile:[q("Quel est le nom de l'ami de Gon issu de la famille Zoldyck ?",["Killua","Illumi","Kalluto","Milluki"],0,"Killua quitte sa famille pour accompagner Gon.")],
      legende:[q("Quel est le nom du président de l'Association des Hunters pendant l'arc des Fourmis Chimères ?",["Isaac Netero","Ging Freecss","Pariston Hill","Cheadle Yorkshire"],0,"Isaac Netero est le président de l'Association à cette période.")]
    },
    "Chainsaw Man": {
      facile:[q("Quel est le nom du démon qui devient le compagnon de Denji ?",["Pochita","Kon","Beam","Angel"],0,"Pochita est le démon-tronçonneuse qui accompagne Denji.")],
      normal:[q("Quelle organisation emploie Denji ?",["Sécurité publique","Brigade d'exploration","Corps des exorcistes","Guilde des Hunters"],0,"Denji rejoint les chasseurs de démons de la Sécurité publique.")],
      difficile:[q("Quel est le nom de famille d'Aki ?",["Hayakawa","Kishibe","Higashiyama","Kobeni"],0,"Aki Hayakawa travaille avec Denji et Power.")],
      legende:[q("Quel personnage est connu comme le démon Ange ?",["Angel Devil","Beam","Violence Fiend","Galgali"],0,"Angel Devil est un personnage de la division spéciale.")]
    },
    "Spy x Family": {
      facile:[q("Quel est le nom de code du père dans la famille Forger ?",["Loid","Twilight","Nightfall","Handler"],1,"Loid Forger utilise le nom de code Twilight.")],
      normal:[q("Quel est le nom de code de Yor ?",["Thorn Princess","Nightfall","Handler","Agent Penguin"],0,"Yor travaille comme tueuse sous le nom de Thorn Princess.")],
      difficile:[q("Quel est le nom de l'école fréquentée par Anya ?",["Éden Academy","U.A.","Konoha Academy","Hogwarts"],0,"Anya est élève à l'Éden Academy.")],
      legende:[q("Quel est le nom du chien de la famille Forger ?",["Bond","Max","Scruffy","Biscuit"],0,"Bond est le chien de la famille et possède une capacité particulière.")]
    },
    "Black Clover": {
      facile:[q("Quel est le rêve d'Asta ?",["Devenir Empereur-Mage","Devenir roi des pirates","Devenir Hokage","Devenir capitaine de l'équipe nationale"],0,"Asta veut devenir Empereur-Mage.")],
      normal:[q("Quel est le nom de l'escouade de Yami ?",["Taureaux Noirs","Aigles d'Argent","Lions Flamboyants","Cerfs Turquoise"],0,"Yami dirige les Taureaux Noirs.")],
      difficile:[q("Quel est le nom du grimoire d'Asta ?",["Grimoire à cinq feuilles","Grimoire à trois feuilles","Grimoire royal","Grimoire sans feuille"],0,"Asta obtient un grimoire à cinq feuilles.")],
      legende:[q("Quel est le nom du démon lié au pouvoir anti-magie d'Asta ?",["Liebe","Lucifero","Zagred","Megicula"],0,"Liebe est lié au grimoire et au pouvoir anti-magie d'Asta.")]
    },
    "Dragon Ball": {
      facile:[q("Quel est le nom du fils aîné de Goku ?",["Gohan","Goten","Trunks","Bardock"],0,"Gohan est le premier fils de Goku.")],
      normal:[q("Quel est le nom de la planète d'origine des Saiyans ?",["Planète Vegeta","Namek","Terre","Yardrat"],0,"La planète Vegeta est associée au peuple Saiyan.")],
      difficile:[q("Quel est le nom du maître de Goku dans son enfance ?",["Son Gohan","Roshi","Kaio","Korin"],0,"Son Gohan élève Goku lorsqu'il est enfant.")],
      legende:[q("Quel est le nom de la transformation divine rouge de Goku ?",["Super Saiyan God","Super Saiyan Blue","Ultra Instinct","Kaioken"],0,"Super Saiyan God est la transformation à aura rouge.")]
    },
    "Solo Leveling": {
      facile:[q("Quel est le nom de la sœur de Sung Jinwoo ?",["Sung Jinah","Cha Hae-In","Lee Joohee","Yoo Soohyun"],0,"Sung Jinah est la sœur cadette de Jinwoo.")],
      normal:[q("Quel est le nom de l'association qui gère les chasseurs en Corée ?",["Association des chasseurs","Guilde des pirates","Bureau des exorcistes","Académie des mages"],0,"L'Association des chasseurs encadre les chasseurs coréens.")],
      difficile:[q("Quel est le nom de l'ombre chevalier de Jinwoo ?",["Igris","Tusk","Iron","Tank"],0,"Igris est l'un des premiers soldats d'ombre marquants de Jinwoo.")],
      legende:[q("Quel est le titre du pouvoir qui permet à Jinwoo de diriger une armée d'ombres ?",["Monarque des Ombres","Monarque des Glaces","Roi des Dragons","Souverain des Portails"],0,"Jinwoo hérite du pouvoir du Monarque des Ombres.")]
    },
    "Fire Force": {
      facile:[q("Quel est le nom de l'organisation de pompiers de Shinra ?",["Force spéciale de pompiers","Bataillon d'exploration","Ordre des Hunters","Guilde magique"],0,"La Force spéciale combat les combustions humaines spontanées.")],
      normal:[q("Quel est le capitaine de la 8e brigade ?",["Akitaru Obi","Benimaru Shinmon","Joker","Leonard Burns"],0,"Obi dirige la 8e brigade.")],
      difficile:[q("Quel est le nom de l'ami d'enfance d'Arthur ?",["Shinra Kusakabe","Vulcan Joseph","Takehisa Hinawa","Konro"],0,"Arthur et Shinra rejoignent tous deux la 8e brigade.")],
      legende:[q("Quel est le nom de la dimension liée à l'origine des phénomènes surnaturels ?",["Adolla","Soul Society","Grand Line","Néo-Terre"],0,"Adolla est un plan central dans les mystères de Fire Force.")]
    },
    "Tokyo Revengers": {
      facile:[q("Quel est le prénom de Mikey ?",["Manjiro","Ken","Takashi","Keisuke"],0,"Mikey est le surnom de Manjiro Sano.")],
      normal:[q("Quel est le nom du vice-président de Toman au début ?",["Draken","Baji","Mitsuya","Chifuyu"],0,"Draken est le vice-président du Tokyo Manji Gang.")],
      difficile:[q("Quel est le nom du frère aîné de Mikey ?",["Shinichiro","Izana","Taiju","Hakkai"],0,"Shinichiro Sano est le frère aîné de Mikey.")],
      legende:[q("Quel est le nom du gang créé par Izana dans cette partie ?",["Tenjiku","Black Dragon","Valhalla","Moebius"],0,"Tenjiku est le gang associé à Izana Kurokawa.")]
    },
    "Blue Lock": {
      facile:[q("Quel sport les joueurs pratiquent-ils ?",["Football","Basketball","Tennis","Rugby"],0,"Blue Lock est centré sur le football.")],
      normal:[q("Qui est le responsable du programme Blue Lock ?",["Jinpachi Ego","Noel Noa","Anri Teieri","Lavinho"],0,"Jinpachi Ego a conçu le programme.")],
      difficile:[q("Quel est le prénom de Nagi ?",["Seishiro","Yoichi","Rin","Hyoma"],0,"Nagi se nomme Seishiro Nagi.")],
      legende:[q("Quel joueur est présenté comme le meilleur attaquant du monde ?",["Noel Noa","Chris Prince","Lavinho","Marc Snuffy"],0,"Noel Noa est présenté comme le meilleur attaquant du monde.")]
    },
    "Frieren": {
      facile:[q("Quelle espèce est Frieren ?",["Elfe","Humaine","Naine","Démon"],0,"Frieren est une elfe mage.")],
      normal:[q("Qui devient l'apprentie de Frieren ?",["Fern","Stark","Himmel","Heiter"],0,"Fern apprend la magie auprès de Frieren.")],
      difficile:[q("Quel est le nom de l'ancienne maîtresse de Frieren ?",["Flamme","Serie","Heiter","Eisen"],0,"Flamme est la maîtresse de Frieren.")],
      legende:[q("Quel rang Fern obtient-elle à l'examen des mages ?",["Mage de première classe","Mage de deuxième classe","Mage suprême","Apprentie"],0,"Fern réussit l'examen de mage de première classe.")]
    },
    "Fairy Tail": {
      facile:[q("Quelle guilde accueille Natsu ?",["Fairy Tail","Blue Pegasus","Sabertooth","Lamia Scale"],0,"Natsu est membre de Fairy Tail.")],
      normal:[q("Quel type de magie Natsu utilise-t-il ?",["Dragon Slayer du feu","Magie céleste","Magie de glace","Magie des cartes"],0,"Natsu est un Dragon Slayer du feu.")],
      difficile:[q("Quel est le nom de la première maîtresse de guilde ?",["Mavis Vermillion","Erza Scarlet","Irene Belserion","Porlyusica"],0,"Mavis est la première maîtresse de Fairy Tail.")],
      legende:[q("Quel est le nom de l'empire dirigé par Zeref ?",["Alvarez","Fiore","Ishgar","Edolas"],0,"Zeref dirige l'empire d'Alvarez.")]
    },
    "Fullmetal Alchemist: Brotherhood": {
      facile:[q("Quel art Edward et Alphonse pratiquent-ils ?",["Alchimie","Ninjutsu","Nen","Magie des esprits"],0,"Les frères Elric sont des alchimistes.")],
      normal:[q("Quel est le pays principal de l'histoire ?",["Amestris","Xing","Drachma","Creta"],0,"Amestris est le décor principal de l'histoire.")],
      difficile:[q("Quel principe gouverne l'alchimie ?",["Échange équivalent","Énergie illimitée","Loi du hasard","Pacte du dragon"],0,"L'échange équivalent est le principe fondamental de l'alchimie.")],
      legende:[q("Comment s'appelle la porte liée à la connaissance alchimique ?",["Porte de la Vérité","Porte du Nord","Porte d'Amestris","Porte du Dragon"],0,"La Porte de la Vérité est un élément central de la mythologie.")]
    },
    "Mob Psycho 100": {
      facile:[q("Quel est le vrai prénom de Mob ?",["Shigeo","Ritsu","Teruki","Arataka"],0,"Mob est le surnom de Shigeo Kageyama.")],
      normal:[q("Quel est le nom du mentor de Mob ?",["Reigen Arataka","Toichiro Suzuki","Sho Suzuki","Keiji Mogami"],0,"Reigen se présente comme le mentor de Mob.")],
      difficile:[q("Quel est le prénom du frère de Mob ?",["Ritsu","Teruki","Sho","Tenga"],0,"Ritsu est le petit frère de Shigeo.")],
      legende:[q("Quel est le nom du chef de la Griffe ?",["Toichiro Suzuki","Sho Suzuki","Keiji Mogami","Dimple"],0,"Toichiro dirige l'organisation Claw.")]
    },
    "Death Note": {
      facile:[q("Comment s'appelle le cahier au centre de l'histoire ?",["Death Note","Black Book","Soul Diary","Kira Files"],0,"Le Death Note est un cahier aux règles surnaturelles.")],
      normal:[q("Quel est le nom du détective qui enquête sur Kira ?",["L","Near","Mello","Watari"],0,"L mène l'enquête contre Kira.")],
      difficile:[q("Quel est le nom du dieu de la mort lié à Light ?",["Ryuk","Rem","Sidoh","Gelus"],0,"Ryuk laisse tomber son Death Note dans le monde humain.")],
      legende:[q("Quel est le nom de famille de Misa ?",["Amane","Yagami","Aizawa","Mikami"],0,"Misa Amane est une artiste et détentrice d'un Death Note.")]
    },
    "Haikyuu!!": {
      facile:[q("Quel sport est au centre de Haikyuu!! ?",["Volleyball","Basketball","Football","Tennis"],0,"L'histoire suit une équipe de volleyball.")],
      normal:[q("Quel est le prénom de Kageyama ?",["Tobio","Shoyo","Kei","Yu"],0,"Tobio Kageyama est le passeur de Karasuno.")],
      difficile:[q("Quel est le surnom de l'équipe de Karasuno ?",["Les corbeaux","Les renards","Les chats","Les aigles"],0,"Karasuno est associé aux corbeaux.")],
      legende:[q("Quel est le prénom du capitaine de Karasuno au début ?",["Daichi","Asahi","Sugawara","Nishinoya"],0,"Daichi Sawamura est le capitaine au début de l'histoire.")]
    },
    "Dr. Stone": {
      facile:[q("Quel est le prénom du scientifique principal ?",["Senku","Taiju","Chrome","Gen"],0,"Senku Ishigami veut reconstruire la civilisation grâce à la science.")],
      normal:[q("Quel est le nom de l'ami d'enfance de Senku ?",["Taiju Oki","Tsukasa","Ukyo","Ryusui"],0,"Taiju est l'ami de Senku.")],
      difficile:[q("Quel est le nom du royaume fondé autour de la science ?",["Royaume de la Science","Empire de Tsukasa","Royaume de la Lune","Village des Mages"],0,"Senku rassemble des alliés pour bâtir le Royaume de la Science.")],
      legende:[q("Quel est le prénom du magicien et mentaliste qui rejoint Senku ?",["Gen","Chrome","Kohaku","Kinro"],0,"Gen Asagiri est un mentaliste qui apporte son aide à Senku.")]
    },
    "JoJo's Bizarre Adventure": {
      facile:[q("Quel est le nom de famille commun à plusieurs protagonistes ?",["Joestar","Brando","Zeppeli","Higashikata"],0,"La lignée Joestar traverse plusieurs parties.")],
      normal:[q("Quel est le nom de la première partie de la série ?",["Phantom Blood","Battle Tendency","Stardust Crusaders","Diamond Is Unbreakable"],0,"Phantom Blood introduit Jonathan Joestar et Dio.")],
      difficile:[q("Quel pouvoir surnaturel est central à partir de Stardust Crusaders ?",["Stand","Nen","Quirk","Alchimie"],0,"Les Stands deviennent le système de pouvoir de plusieurs parties.")],
      legende:[q("Quel est le prénom du Joestar de Stardust Crusaders ?",["Jotaro","Joseph","Josuke","Giorno"],0,"Jotaro Kujo est le protagoniste principal de la troisième partie.")]
    },
    "Tokyo Ghoul": {
      facile:[q("Quel est le nom du personnage principal ?",["Ken Kaneki","Hide Nagachika","Koutarou Amon","Nishiki Nishio"],0,"Ken Kaneki est au centre de l'histoire.")],
      normal:[q("Quel est le nom du café fréquenté par les goules alliées ?",["Anteiku","Cochlea","CCG Café","Aogiri"],0,"Anteiku sert de refuge et de lieu de rencontre.")],
      difficile:[q("Quel est le nom de l'organisation qui enquête sur les goules ?",["CCG","Aogiri","Anteiku","V"],0,"La Commission de contre-mesures contre les goules est appelée CCG.")],
      legende:[q("Quel est le nom du kagune de type tentaculaire utilisé par Rize ?",["Rinkaku","Ukaku","Koukaku","Bikaku"],0,"Rize possède un kagune de type rinkaku.")]
    },
    "Les Carnets de l'Apothicaire": {
      facile:[q("Quel est le prénom de l'apothicaire héroïne ?",["Maomao","Jinshi","Gyokuyou","Lihua"],0,"Maomao travaille au palais et connaît les remèdes.")],
      normal:[q("Dans quel lieu Maomao travaille-t-elle principalement au début ?",["Palais impérial","Académie U.A.","Village ninja","Guilde des Hunters"],0,"Maomao est employée dans le palais impérial.")],
      difficile:[q("Quel est le nom de l'eunuque influent qui remarque Maomao ?",["Jinshi","Gaoshun","Lakan","Lihaku"],0,"Jinshi joue un rôle important à la cour.")],
      legende:[q("Quelle compétence distingue particulièrement Maomao ?",["Connaissances en médecine et poisons","Magie élémentaire","Maîtrise du sabre","Capacité de téléportation"],0,"Maomao utilise son savoir d'apothicaire pour résoudre des problèmes.")]
    },
    "Re:Zero": {
      facile:[q("Quel est le nom du protagoniste ?",["Subaru Natsuki","Emilia","Reinhard","Roswaal"],0,"Subaru est transporté dans un autre monde.")],
      normal:[q("Quel personnage est une demi-elfe aux cheveux argentés ?",["Emilia","Rem","Ram","Beatrice"],0,"Emilia est une demi-elfe.")],
      difficile:[q("Quel est le nom de la petite sœur jumelle de Rem ?",["Ram","Emilia","Crusch","Anastasia"],0,"Ram est la sœur jumelle de Rem.")],
      legende:[q("Quel esprit est surtout associé à Emilia ?",["Puck","Beatrice","Roswaal","Julius"],0,"Puck est l'esprit lié à Emilia.")]
    },
    "Vinland Saga": {
      facile:[q("Quel est le nom du héros au début de l'histoire ?",["Thorfinn","Canute","Askeladd","Thorkell"],0,"Thorfinn est le personnage central de Vinland Saga.")],
      normal:[q("Quel est le nom du père de Thorfinn ?",["Thors","Thorkell","Leif","Floki"],0,"Thors est le père de Thorfinn.")],
      difficile:[q("Quel explorateur accompagne et conseille Thorfinn ?",["Leif Erikson","Canute","Einar","Ragnar"],0,"Leif raconte ses voyages et parle de Vinland.")],
      legende:[q("Quel est le nom du prince qui devient roi ?",["Canute","Askeladd","Bjorn","Garm"],0,"Canute est un prince danois qui prend une place politique majeure.")]
    },
    "Blue Exorcist": {
      facile:[q("Quel est le prénom du héros ?",["Rin","Yukio","Shiemi","Mephisto"],0,"Rin Okumura est le protagoniste.")],
      normal:[q("Quel est le nom du frère jumeau de Rin ?",["Yukio","Shura","Bon","Konekomaru"],0,"Yukio est le frère jumeau de Rin.")],
      difficile:[q("Quel est le nom de l'école d'exorcisme fréquentée par Rin ?",["Académie de la Croix-Vraie","U.A.","Académie de Konoha","Lycée d'exorcisme de Tokyo"],0,"Rin étudie à l'Académie de la Croix-Vraie.")],
      legende:[q("Quel est le nom du père démoniaque de Rin ?",["Satan","Mephisto","Amaimon","Lucifer"],0,"Rin est le fils de Satan.")]
    },
    "Assassination Classroom": {
      facile:[q("Quel est le nom du professeur de la classe 3-E ?",["Koro-sensei","Karasuma","Karma","Nagisa"],0,"Koro-sensei enseigne à la classe 3-E.")],
      normal:[q("Quel est le nom de l'école ?",["Kunugigaoka","U.A.","Shuchiin","Tokyo Jujutsu High"],0,"Les élèves fréquentent le collège Kunugigaoka.")],
      difficile:[q("Quel est le prénom du personnage qui raconte souvent l'histoire ?",["Nagisa","Karma","Itona","Ritsu"],0,"Nagisa Shiota est un personnage central et observateur.")],
      legende:[q("Quel est le nom de l'assassin professionnel chargé d'assister la classe ?",["Tadaomi Karasuma","Koro-sensei","Gakuho Asano","Terasaka"],0,"Karasuma supervise l'entraînement des élèves.")]
    }
  };
  Object.entries(QUIZ_EXTRA_V10).forEach(([universe, levels]) => {
    if (!QUIZ_BANK[universe]) QUIZ_BANK[universe] = { facile:[], normal:[], difficile:[], legende:[] };
    Object.entries(levels).forEach(([level, questions]) => { QUIZ_BANK[universe][level] ||= []; QUIZ_BANK[universe][level].push(...questions); });
  });
  const QUIZ_EXTRA_V10B = {
    "Death Note": {
      facile:[q("Quel est le prénom de Yagami ?",["Light","Teru","Soichiro","Touta"],0,"Light Yagami découvre le cahier au début de l'histoire.")],
      normal:[q("Quel est le nom du père de Light ?",["Soichiro Yagami","Touta Matsuda","Shuichi Aizawa","Watari"],0,"Soichiro est le père de Light et travaille dans la police.")],
      difficile:[q("Quel personnage utilise le nom de Kira pour poursuivre son propre objectif ?",["Light Yagami","Matsuda","Near","Mello"],0,"Light adopte l'identité de Kira.")],
      legende:[q("Quel est le nom du successeur de L qui dirige le SPK ?",["Near","Mello","Matsuda","Aizawa"],0,"Near est l'un des successeurs de L.")]
    },
    "Haikyuu!!": {
      facile:[q("Quel est le prénom du petit joueur surnommé le Petit Géant par Hinata ?",["Tenma Udai","Tobio Kageyama","Toru Oikawa","Kei Tsukishima"],0,"Tenma Udai inspire Hinata dans son enfance.")],
      normal:[q("Quel poste joue Nishinoya ?",["Libéro","Passeur","Central","Opposé"],0,"Yū Nishinoya est le libéro de Karasuno.")],
      difficile:[q("Quel est le nom du lycée rival de Karasuno dirigé par Oikawa ?",["Aoba Johsai","Nekoma","Fukurōdani","Shiratorizawa"],0,"Aoba Johsai est l'équipe d'Oikawa.")],
      legende:[q("Quel est le prénom du bloqueur central de Karasuno surnommé Tsukki ?",["Kei","Tadashi","Ryunosuke","Hisashi"],0,"Kei Tsukishima joue au centre.")]
    },
    "Dr. Stone": {
      facile:[q("Quel est le nom de famille de Senku ?",["Ishigami","Oki","Shishio","Asagiri"],0,"Senku se nomme Senku Ishigami.")],
      normal:[q("Quel personnage est un artisan du village et un ami de Senku ?",["Chrome","Gen","Tsukasa","Hyoga"],0,"Chrome s'intéresse aux expériences et rejoint le Royaume de la Science.")],
      difficile:[q("Quel est le nom de la sœur de Kohaku ?",["Ruri","Yuzuriha","Luna","Maya"],0,"Ruri est la sœur aînée de Kohaku.")],
      legende:[q("Quel est le prénom du navigateur et financier qui rejoint le Royaume de la Science ?",["Ryusui","Ukyo","Kinro","Kaseki"],0,"Ryusui apporte son expertise maritime et commerciale.")]
    },
    "JoJo's Bizarre Adventure": {
      facile:[q("Quel est le prénom du protagoniste de Phantom Blood ?",["Jonathan","Joseph","Jotaro","Josuke"],0,"Jonathan Joestar est le héros de Phantom Blood.")],
      normal:[q("Quel est le prénom de Dio avant qu'il ne devienne un vampire ?",["Dio Brando","Dio Joestar","Dio Zeppeli","Dio Kujo"],0,"Dio Brando est le rival de Jonathan.")],
      difficile:[q("Quel est le nom du Stand de Jotaro ?",["Star Platinum","The World","Crazy Diamond","Gold Experience"],0,"Star Platinum est le Stand de Jotaro Kujo.")],
      legende:[q("Quel est le nom du Stand de Giorno Giovanna ?",["Gold Experience","Stone Free","Killer Queen","King Crimson"],0,"Giorno utilise Gold Experience.")]
    },
    "Tokyo Ghoul": {
      facile:[q("Quel personnage est l'amie de Kaneki à l'université ?",["Hide Nagachika","Juuzou Suzuya","Koutarou Amon","Naki"],0,"Hide est l'ami proche de Kaneki.")],
      normal:[q("Quel est le prénom de Kirishima ?",["Touka","Rize","Hinami","Akira"],0,"Touka Kirishima travaille à Anteiku.")],
      difficile:[q("Quel est le nom de l'enquêteur surnommé le Faucheur du CCG ?",["Kishou Arima","Koutarou Amon","Kureo Mado","Take Hirako"],0,"Kishou Arima est réputé pour ses talents d'enquêteur.")],
      legende:[q("Quel est le prénom de l'enquêteuse qui devient importante après le saut temporel ?",["Akira","Touka","Rize","Hinami"],0,"Akira Mado est une enquêtrice du CCG.")]
    },
    "Les Carnets de l'Apothicaire": {
      facile:[q("Quel est le nom de l'héroïne ?",["Maomao","Lihua","Gyokuyou","Suirei"],0,"Maomao est l'apothicaire au centre de l'histoire.")],
      normal:[q("Quel est le nom de la dame de cour qui devient une alliée importante de Maomao ?",["Gyokuyou","Lishu","Ah-Duo","Loulan"],0,"Gyokuyou est l'une des concubines impériales.")],
      difficile:[q("Quel est le nom du père adoptif de Maomao ?",["Luomen","Lakan","Gaoshun","Jinshi"],0,"Luomen est l'apothicaire qui l'a élevée.")],
      legende:[q("Quelle fonction Maomao occupe-t-elle après son retour au palais ?",["Apothicaire / dame de cour","Générale","Gardienne du trésor","Prêtresse"],0,"Maomao met son expertise médicale au service du palais.")]
    },
    "Re:Zero": {
      facile:[q("Quel est le nom de la demi-elfe rencontrée par Subaru ?",["Emilia","Ram","Rem","Crusch"],0,"Emilia devient une personne centrale pour Subaru.")],
      normal:[q("Quel est le nom de l'esprit qui accompagne Emilia ?",["Puck","Beatrice","Petelgeuse","Roswaal"],0,"Puck est l'esprit lié à Emilia.")],
      difficile:[q("Quel personnage devient un compagnon de voyage de Subaru ?",["Otto Suwen","Regulus Corneas","Petelgeuse","Elsa Granhiert"],0,"Otto Suwen devient un allié de Subaru.")],
      legende:[q("Quel est le nom du chevalier connu pour sa force exceptionnelle ?",["Reinhard van Astrea","Julius Juukulius","Felix Argyle","Wilhelm van Astrea"],0,"Reinhard est le chevalier sacré et un combattant exceptionnel.")]
    },
    "Vinland Saga": {
      facile:[q("Quel est le prénom du jeune guerrier de l'histoire ?",["Thorfinn","Canute","Einar","Bjorn"],0,"Thorfinn est le personnage principal.")],
      normal:[q("Quel est le nom du chef mercenaire qui accompagne Thorfinn au début ?",["Askeladd","Thors","Leif","Floki"],0,"Askeladd dirige la bande de mercenaires.")],
      difficile:[q("Quel est le nom du compagnon de travail de Thorfinn dans la deuxième grande partie ?",["Einar","Canute","Thorkell","Ragnar"],0,"Einar devient un ami proche de Thorfinn.")],
      legende:[q("Quel est le nom de l'explorateur qui raconte l'existence du Vinland ?",["Leif Erikson","Askeladd","Canute","Floki"],0,"Leif partage ses récits de voyage et sa connaissance du Vinland.")]
    },
    "Blue Exorcist": {
      facile:[q("Quel est le prénom du frère de Rin ?",["Yukio","Shiemi","Bon","Shura"],0,"Yukio est le frère de Rin.")],
      normal:[q("Quel est le nom de la camarade qui maîtrise les plantes ?",["Shiemi Moriyama","Izumo Kamiki","Shura Kirigakure","Paku"],0,"Shiemi est associée aux plantes et à l'invocation.")],
      difficile:[q("Quel est le surnom du père adoptif de Rin et Yukio ?",["Père Fujimoto","Père Shiro","Père Mephisto","Père Arthur"],0,"Shiro Fujimoto élève les deux frères.")],
      legende:[q("Quel est le nom du directeur de l'Académie de la Croix-Vraie ?",["Mephisto Pheles","Shiro Fujimoto","Yukio Okumura","Arthur Auguste Angel"],0,"Mephisto Pheles dirige l'académie.")]
    },
    "Assassination Classroom": {
      facile:[q("Quelle classe reçoit les cours de Koro-sensei ?",["3-E","3-A","2-B","1-C"],0,"Koro-sensei enseigne à la classe 3-E.")],
      normal:[q("Quel élève est connu pour son intelligence tactique et son calme ?",["Nagisa Shiota","Terasaka","Sugino","Okuda"],0,"Nagisa observe soigneusement son environnement et réfléchit aux situations.")],
      difficile:[q("Quel est le prénom de Karma ?",["Karma","Tadaomi","Gakushu","Itona"],0,"Karma Akabane est un élève de la classe 3-E.")],
      legende:[q("Quel est le nom du directeur du collège Kunugigaoka ?",["Gakuho Asano","Tadaomi Karasuma","Koro-sensei","Takaoka"],0,"Gakuho Asano dirige le collège Kunugigaoka.")]
    }
  };
  Object.entries(QUIZ_EXTRA_V10B).forEach(([universe, levels]) => Object.entries(levels).forEach(([level, questions]) => QUIZ_BANK[universe][level].push(...questions)));


  // V12 : questions supplémentaires. Les réponses restent rangées par univers et difficulté.
  const QUIZ_MORE_V12 = {
    "Naruto": {
      facile: [q("Comment s'appelle le maître de Naruto à l'Académie au début de l'histoire ?", ["Iruka Umino", "Kakashi Hatake", "Asuma Sarutobi", "Jiraiya"], 0, "Iruka est l'un des premiers adultes à reconnaître Naruto."), q("Quel est le nom de la mère de Naruto ?", ["Kushina Uzumaki", "Mikoto Uchiha", "Tsunade", "Konan"], 0, "La mère de Naruto est Kushina Uzumaki.")],
      normal: [q("Qui apprend le mode ermite à Naruto ?", ["Fukasaku", "Orochimaru", "Killer B", "Hiruzen"], 0, "Fukasaku l'aide à s'entraîner au mont Myôboku."), q("Quel est le prénom du frère d'Itachi ?", ["Sasuke", "Shisui", "Fugaku", "Madara"], 0, "Sasuke est le frère cadet d'Itachi.")],
      difficile: [q("Qui est le Premier Hokage de Konoha ?", ["Hashirama Senju", "Tobirama Senju", "Hiruzen Sarutobi", "Minato Namikaze"], 0, "Hashirama Senju est le Premier Hokage."), q("Quelle technique est associée à Minato Namikaze ?", ["Hiraishin", "Amaterasu", "Kirin", "Chidori"], 0, "Minato est célèbre pour la technique du Dieu du Tonnerre Volant.")],
      legende: [q("Quel personnage est le père de Naruto ?", ["Minato Namikaze", "Hashirama Senju", "Jiraiya", "Hiruzen Sarutobi"], 0, "Minato est le père de Naruto et le quatrième Hokage."), q("Quel membre du clan Nara devient conseiller stratégique de Naruto ?", ["Shikamaru Nara", "Shikaku Nara", "Choza Akimichi", "Inoichi Yamanaka"], 0, "Shikamaru devient un conseiller proche de Naruto.")]
    },
    "One Piece": {
      facile: [q("Qui est le navigateur de l'équipage de Luffy ?", ["Nami", "Robin", "Vivi", "Carrot"], 0, "Nami est la navigatrice des Chapeaux de paille."), q("Quel membre de l'équipage est le musicien ?", ["Brook", "Franky", "Usopp", "Jinbe"], 0, "Brook rejoint l'équipage comme musicien.")],
      normal: [q("Quel est le nom du père de Luffy ?", ["Monkey D. Dragon", "Gol D. Roger", "Shanks", "Edward Newgate"], 0, "Monkey D. Dragon est le père de Luffy."), q("Quel est le rôle de Nico Robin dans l'équipage ?", ["Archéologue", "Médecin", "Navigatrice", "Charpentière"], 0, "Nico Robin est l'archéologue de l'équipage." )],
      difficile: [q("Quel est le nom du royaume lié à l'arc de Dressrosa ?", ["Dressrosa", "Alabasta", "Wano", "Drum"], 0, "L'arc de Dressrosa se déroule dans le royaume du même nom."), q("Qui a construit le Thousand Sunny ?", ["Franky", "Iceburg", "Usopp", "Tom"], 0, "Franky construit le Thousand Sunny avec l'aide de l'équipe." )],
      legende: [q("Quel est le véritable nom du fruit de Luffy révélé dans le récit ?", ["Hito Hito no Mi, modèle Nika", "Mera Mera no Mi", "Gomu Gomu no Mi uniquement", "Yami Yami no Mi"], 0, "Le pouvoir de Luffy est révélé comme le Hito Hito no Mi, modèle Nika."), q("Quel objet permet de lire les inscriptions des Ponéglyphes ?", ["La capacité de lecture de Nico Robin", "Une Log Pose", "Un Eternal Pose", "Le vivre card"], 0, "Nico Robin est capable de déchiffrer les Ponéglyphes.")]
    },
    "Jujutsu Kaisen": {
      facile: [q("Quel est le prénom de Fushiguro ?", ["Megumi", "Yuji", "Satoru", "Kento"], 0, "Fushiguro s'appelle Megumi."), q("Quel objet utilise Nobara comme outil de combat ?", ["Un marteau et des clous", "Un arc", "Une épée à deux mains", "Un éventail"], 0, "Nobara utilise notamment un marteau et des clous dans sa technique." )],
      normal: [q("Quel est le nom de la technique de Megumi liée aux shikigami ?", ["Technique des Dix Ombres", "Discours maudit", "Manipulation du sang", "Technique de ratio"], 0, "Megumi hérite de la Technique des Dix Ombres."), q("Quel est le prénom de Nanami ?", ["Kento", "Suguru", "Aoi", "Masamichi"], 0, "Nanami se prénomme Kento.")],
      difficile: [q("Quel rang est attribué à Yuta Okkotsu dans l'univers de l'école d'exorcisme ?", ["Exorciste de classe spéciale", "Classe 2", "Classe 1", "Apprenti sans grade"], 0, "Yuta est reconnu comme exorciste de classe spéciale."), q("Quel est le nom de la technique de Nanami ?", ["Technique du ratio", "Technique des Dix Ombres", "Discours maudit", "Manipulation des marionnettes"], 0, "La technique de Nanami repose sur un ratio de sept à trois.")],
      legende: [q("Quel est le nom de l'ancien maître du corps de l'école de Tokyo ?", ["Masamichi Yaga", "Yoshinobu Gakuganji", "Kento Nanami", "Atsuya Kusakabe"], 0, "Masamichi Yaga est le directeur de l'école de Tokyo."), q("Quel être ancien est au centre des barrières majeures du monde des exorcistes ?", ["Tengen", "Mahito", "Jogo", "Hanami"], 0, "Tengen est associé aux barrières qui protègent plusieurs lieux importants.")]
    },
    "Demon Slayer": {
      facile: [q("Quelle couleur prend généralement la lame de Tanjiro après la sélection finale ?", ["Noire", "Verte", "Jaune", "Rose"], 0, "La lame de Tanjiro devient noire."), q("Comment s'appelle le corbeau messager des pourfendeurs ?", ["Kasugai-garasu", "Chuntaro", "Kaburamaru", "Matsumushi"], 0, "Les pourfendeurs reçoivent leurs missions par des corbeaux Kasugai." )],
      normal: [q("Quel est le nom du Pilier de l'Eau ?", ["Giyu Tomioka", "Kyojuro Rengoku", "Tengen Uzui", "Sanemi Shinazugawa"], 0, "Giyu est le Pilier de l'Eau."), q("Quel est le nom de l'oiseau de Zenitsu ?", ["Chuntaro", "Kaburamaru", "Ukogi", "Kasugai"], 0, "Zenitsu reçoit ses messages par un moineau qu'il appelle Chuntaro.")],
      difficile: [q("Quel est le nom du sabreur qui a développé le Souffle du Soleil ?", ["Yoriichi Tsugikuni", "Michikatsu Tsugikuni", "Kagaya Ubuyashiki", "Sakonji Urokodaki"], 0, "Yoriichi Tsugikuni est associé à la création du Souffle du Soleil."), q("Quel Pilier est connu comme le Pilier du Son ?", ["Tengen Uzui", "Muichiro Tokito", "Obanai Iguro", "Gyomei Himejima"], 0, "Tengen Uzui est le Pilier du Son.")],
      legende: [q("Quel est le nom du frère de Yoriichi ?", ["Michikatsu Tsugikuni", "Kagaya Ubuyashiki", "Muzan Kibutsuji", "Kokushibo"], 0, "Michikatsu est le frère jumeau de Yoriichi et devient Kokushibo."), q("Quelle famille dirige le Corps des pourfendeurs ?", ["Ubuyashiki", "Kamado", "Rengoku", "Kocho"], 0, "La famille Ubuyashiki dirige le Corps.")]
    },
    "My Hero Academia": {
      facile: [q("Comment s'appelle l'école de héros fréquentée par Deku ?", ["U.A.", "Shiketsu", "Ketsubutsu", "Yuuei"], 0, "Izuku étudie au lycée U.A."), q("Quel est le nom de héros d'Izuku Midoriya ?", ["Deku", "Red Riot", "Dynamight", "Ingenium"], 0, "Izuku choisit le nom de héros Deku.")],
      normal: [q("Comment s'appelle l'Alter de Katsuki Bakugo ?", ["Explosion", "Zéro gravité", "Durcissement", "Mi-chaud mi-froid"], 0, "L'Alter de Bakugo lui permet de produire des explosions."), q("Quel est le prénom d'All Might ?", ["Toshinori", "Enji", "Shota", "Hizashi"], 0, "All Might s'appelle Toshinori Yagi.")],
      difficile: [q("Quel est le nom civil d'Endeavor ?", ["Enji Todoroki", "Toshinori Yagi", "Keigo Takami", "Shota Aizawa"], 0, "Endeavor est Enji Todoroki."), q("Quel est l'Alter de Shoto Todoroki ?", ["Mi-chaud mi-froid", "Explosion", "Lavage cérébral", "Création"], 0, "Shoto combine les pouvoirs de glace et de feu.")],
      legende: [q("Qui a transmis le One For All à Izuku ?", ["All Might", "Endeavor", "Gran Torino", "Aizawa"], 0, "All Might choisit Izuku comme successeur."), q("Quel est le nom du directeur de l'U.A. ?", ["Nezu", "Present Mic", "Recovery Girl", "Power Loader"], 0, "Nezu dirige le lycée U.A.")]
    },
    "Attack on Titan": {
      facile: [q("Quel est le nom de famille de Mikasa ?", ["Ackerman", "Yeager", "Arlert", "Braun"], 0, "Mikasa appartient à la famille Ackerman."), q("Quel est le rêve d'Eren au début de l'histoire ?", ["Voir le monde extérieur et être libre", "Devenir roi", "Devenir médecin", "Quitter l'armée pour commercer"], 0, "Eren veut découvrir le monde extérieur et obtenir la liberté.")],
      normal: [q("Quel personnage devient le Titan Colossal après Bertholdt ?", ["Armin Arlert", "Jean Kirstein", "Connie Springer", "Reiner Braun"], 0, "Armin hérite du pouvoir du Titan Colossal."), q("Quel est le grade le plus associé à Levi dans le Bataillon d'exploration ?", ["Caporal-chef", "Commandant", "Major", "Général"], 0, "Levi est souvent présenté comme caporal-chef du Bataillon d'exploration.")],
      difficile: [q("Quel est le nom du père d'Eren ?", ["Grisha Yeager", "Zeke Yeager", "Kenny Ackerman", "Theo Magath"], 0, "Grisha est le père d'Eren."), q("Quel est le nom de la sœur adoptive de Levi ?", ["Kuchel Ackerman est sa mère", "Mikasa Ackerman", "Petra Ral", "Hange Zoë"], 0, "Kuchel est la mère de Levi ; il n'a pas de sœur adoptive connue dans le canon.")],
      legende: [q("Quel est le nom du premier roi lié à la construction des murs ?", ["Karl Fritz", "Uri Reiss", "Rod Reiss", "Frieda Reiss"], 0, "Karl Fritz est le roi associé à la création des murs."), q("Quel membre de la famille royale possède le Titan Bestial pendant une grande partie de l'histoire ?", ["Zeke Yeager", "Eren Yeager", "Porco Galliard", "Reiner Braun"], 0, "Zeke détient le Titan Bestial.")]
    }
  };
  Object.entries(QUIZ_MORE_V12).forEach(([universe, levels]) => Object.entries(levels).forEach(([level, questions]) => { if (QUIZ_BANK[universe]?.[level]) QUIZ_BANK[universe][level].push(...questions); }));

  // V12.1 : une question supplémentaire par difficulté pour les univers les moins fournis.
  const QUIZ_MORE_V12B = {
    "Death Note": {
      facile:[q("Quel Shinigami laisse son carnet à Light Yagami ?",["Ryuk","Rem","Gelus","Sidoh"],0,"Ryuk laisse tomber son Death Note dans le monde des humains.")],
      normal:[q("Quel est le véritable nom du détective surnommé L ?",["L Lawliet","Light Yagami","Nate River","Mihael Keehl"],0,"L est connu sous le nom de L Lawliet.")],
      difficile:[q("Quel Shinigami accompagne Misa Amane ?",["Rem","Ryuk","Gelus","Sidoh"],0,"Rem accompagne Misa et intervient dans son histoire.")],
      legende:[q("Quel est le véritable nom de Near ?",["Nate River","Mihael Keehl","Teru Mikami","Touta Matsuda"],0,"Near est le nom d'enquêteur de Nate River.")]
    },
    "Haikyuu!!": {
      facile:[q("Quel est le nom du protagoniste de Haikyuu!! ?",["Shoyo Hinata","Tobio Kageyama","Toru Oikawa","Kenma Kozume"],0,"Shoyo Hinata est au centre de l'histoire.")],
      normal:[q("Qui est le passeur titulaire de Karasuno au début de la série ?",["Tobio Kageyama","Shoyo Hinata","Daichi Sawamura","Kei Tsukishima"],0,"Tobio Kageyama occupe le poste de passeur.")],
      difficile:[q("Qui est le capitaine de l'équipe de volley de Karasuno au début de la série ?",["Daichi Sawamura","Koshi Sugawara","Asahi Azumane","Tadashi Yamaguchi"],0,"Daichi Sawamura est le capitaine de Karasuno.")],
      legende:[q("Quel joueur est le capitaine de Shiratorizawa ?",["Wakatoshi Ushijima","Satori Tendo","Eita Semi","Tsutomu Goshiki"],0,"Wakatoshi Ushijima est le capitaine et as de Shiratorizawa.")]
    },
    "Dr. Stone": {
      facile:[q("Quel est le prénom du jeune scientifique au cœur de l'histoire ?",["Senku","Taiju","Chrome","Gen"],0,"Senku Ishigami veut reconstruire la civilisation grâce à la science.")],
      normal:[q("Quel ami d'enfance de Senku se réveille lui aussi après la pétrification ?",["Taiju Oki","Gen Asagiri","Byakuya Ishigami","Tsukasa Shishio"],0,"Taiju est l'ami d'enfance de Senku.")],
      difficile:[q("Quel personnage est connu pour son talent de mentaliste ?",["Gen Asagiri","Chrome","Kohaku","Kaseki"],0,"Gen Asagiri utilise ses talents de mentaliste et de persuasion.")],
      legende:[q("Quel personnage est le père adoptif de Senku ?",["Byakuya Ishigami","Taiju Oki","Tsukasa Shishio","Ryuusui Nanami"],0,"Byakuya Ishigami a élevé Senku comme son fils.")]
    },
    "JoJo's Bizarre Adventure": {
      facile:[q("Quel est le prénom du héros de Stardust Crusaders ?",["Jotaro Kujo","Joseph Joestar","Josuke Higashikata","Giorno Giovanna"],0,"Jotaro Kujo est le protagoniste de la troisième partie.")],
      normal:[q("Comment s'appelle le Stand de Jotaro Kujo ?",["Star Platinum","Crazy Diamond","Gold Experience","Stone Free"],0,"Star Platinum est le Stand de Jotaro.")],
      difficile:[q("Quel personnage est le protagoniste de Golden Wind ?",["Giorno Giovanna","Jolyne Cujoh","Jonathan Joestar","Josuke Higashikata"],0,"Giorno Giovanna est le héros de la cinquième partie.")],
      legende:[q("Quel est le prénom de l'héroïne de Stone Ocean ?",["Jolyne Cujoh","Erina Pendleton","Lisa Lisa","Trish Una"],0,"Jolyne Cujoh est la protagoniste de la sixième partie.")]
    },
    "Tokyo Ghoul": {
      facile:[q("Quel est le prénom de l'ami d'enfance de Ken Kaneki ?",["Hide Nagachika","Kishou Arima","Juuzou Suzuya","Koutarou Amon"],0,"Hide Nagachika est l'ami de longue date de Kaneki.")],
      normal:[q("Quel personnage dirige le café Anteiku ?",["Yoshimura","Renji Yomo","Nishiki Nishio","Koutarou Amon"],0,"Yoshimura est le gérant d'Anteiku.")],
      difficile:[q("Quel enquêteur du CCG est surnommé le Faucheur blanc ?",["Kishou Arima","Kureo Mado","Koutarou Amon","Take Hirako"],0,"Kishou Arima est réputé pour ses capacités exceptionnelles.")],
      legende:[q("Quel personnage est connu comme la Chouette borgne ?",["Eto Yoshimura","Touka Kirishima","Rize Kamishiro","Akira Mado"],0,"Eto Yoshimura porte l'identité de la Chouette borgne.")]
    },
    "Les Carnets de l'Apothicaire": {
      facile:[q("Quel est le nom du haut fonctionnaire qui sollicite souvent Maomao ?",["Jinshi","Gaoshun","Lakan","Luomen"],0,"Jinshi fait régulièrement appel aux connaissances de Maomao.")],
      normal:[q("Quel personnage est le père biologique de Maomao ?",["Lakan","Luomen","Jinshi","Basen"],0,"Lakan est le père biologique de Maomao ; Luomen l'a élevée.")],
      difficile:[q("Quel médecin a élevé Maomao ?",["Luomen","Lakan","Gaoshun","Jinshi"],0,"Luomen est le père adoptif de Maomao et un médecin expérimenté.")],
      legende:[q("Quel personnage est la concubine connue sous le nom de Lishu ?",["Lishu","Gyokuyou","Ah-Duo","Loulan"],0,"Lishu est l'une des consorts impériales.")]
    },
    "Re:Zero": {
      facile:[q("Quel personnage est transporté dans un autre monde au début de Re:Zero ?",["Subaru Natsuki","Reinhard van Astrea","Otto Suwen","Julius Juukulius"],0,"Subaru est transporté dans un monde fantastique.")],
      normal:[q("Quelle demi-elfe est une candidate à la royauté de Lugunica ?",["Emilia","Rem","Ram","Crusch Karsten"],0,"Emilia participe à la sélection royale.")],
      difficile:[q("Quel esprit accompagne Emilia ?",["Puck","Beatrice","Roswaal","Petelgeuse"],0,"Puck est l'esprit lié à Emilia.")],
      legende:[q("Quel chevalier est réputé comme le plus puissant de Lugunica ?",["Reinhard van Astrea","Julius Juukulius","Wilhelm van Astrea","Felix Argyle"],0,"Reinhard van Astrea est le Chevalier sacré, doté de nombreuses bénédictions.")]
    },
    "Vinland Saga": {
      facile:[q("Quel est le prénom du père de Thorfinn ?",["Thors","Askeladd","Einar","Canute"],0,"Thors est le père de Thorfinn.")],
      normal:[q("Quel personnage devient le compagnon de travail de Thorfinn à la ferme ?",["Einar","Thorkell","Floki","Ragnar"],0,"Einar devient l'ami et le compagnon de Thorfinn.")],
      difficile:[q("Quel personnage porte le surnom de Troll de Jom ?",["Thors","Askeladd","Thorkell","Floki"],0,"Thors est connu sous le nom de Troll de Jom.")],
      legende:[q("Quel chef dirige la bande de mercenaires qui accompagne Thorfinn au début ?",["Askeladd","Canute","Leif Erikson","Einar"],0,"Askeladd dirige la bande de mercenaires dans la première partie.")]
    },
    "Blue Exorcist": {
      facile:[q("Quel est le prénom du frère jumeau de Yukio Okumura ?",["Rin","Shiemi","Ryuji","Mephisto"],0,"Rin et Yukio sont frères jumeaux.")],
      normal:[q("Quel sabre permet à Rin de contenir ses flammes démoniaques ?",["Kurikara","Caliburn","Excalibur","Kusanagi"],0,"Kurikara est le sabre qui scelle les flammes de Rin.")],
      difficile:[q("Quel personnage dirige l'Académie de la Croix-Vraie ?",["Mephisto Pheles","Shiro Fujimoto","Yukio Okumura","Arthur Auguste Angel"],0,"Mephisto Pheles est le directeur de l'académie.")],
      legende:[q("Quel personnage porte le titre de Paladin parmi les exorcistes ?",["Arthur Auguste Angel","Shura Kirigakure","Ryuji Suguro","Shiemi Moriyama"],0,"Arthur Auguste Angel est présenté comme Paladin.")]
    },
    "Assassination Classroom": {
      facile:[q("Quel personnage est le professeur de la classe 3-E ?",["Koro-sensei","Nagisa Shiota","Karma Akabane","Tadaomi Karasuma"],0,"Koro-sensei enseigne à la classe 3-E.")],
      normal:[q("Quel personnage entraîne les élèves au combat et à l'assassinat ?",["Tadaomi Karasuma","Irina Jelavic","Gakuho Asano","Nagisa Shiota"],0,"Karasuma est chargé de leur entraînement physique et tactique.")],
      difficile:[q("Quel élève est particulièrement doué pour observer et analyser ses adversaires ?",["Nagisa Shiota","Ryosuke Terasaka","Taiga Okajima","Yuma Isogai"],0,"Nagisa est attentif et possède un talent naturel pour l'observation.")],
      legende:[q("Quel personnage est le directeur du collège Kunugigaoka ?",["Gakuho Asano","Tadaomi Karasuma","Koro-sensei","Kotaro Yanagisawa"],0,"Gakuho Asano dirige le collège Kunugigaoka.")]
    }
  };
  Object.entries(QUIZ_MORE_V12B).forEach(([universe,levels])=>Object.entries(levels).forEach(([level,questions])=>{if(QUIZ_BANK[universe]?.[level])QUIZ_BANK[universe][level].push(...questions);}));

  const difficultyLabels = { facile: "Facile", normal: "Normal", difficile: "Difficile", legende: "Légende" };
  const QUIZ_CHARACTER_INDEX = [
    ["Naruto", ["Naruto Uzumaki", "Sasuke Uchiha", "Sakura Haruno", "Kakashi Hatake", "Itachi Uchiha", "Madara Uchiha", "Hinata Hyuga", "Gaara", "Jiraiya"]],
    ["One Piece", ["Monkey D. Luffy", "Luffy", "Roronoa Zoro", "Zoro", "Nami", "Sanji", "Nico Robin", "Shanks", "Portgas D. Ace", "Chopper"]],
    ["Jujutsu Kaisen", ["Yuji Itadori", "Satoru Gojo", "Gojo", "Megumi Fushiguro", "Nobara Kugisaki", "Ryomen Sukuna", "Yuta Okkotsu", "Maki Zenin"]],
    ["Demon Slayer", ["Tanjiro Kamado", "Nezuko Kamado", "Zenitsu Agatsuma", "Inosuke Hashibira", "Kyojuro Rengoku", "Muzan Kibutsuji", "Shinobu Kocho"]],
    ["Attack on Titan", ["Eren Yeager", "Mikasa Ackerman", "Armin Arlert", "Levi Ackerman", "Erwin Smith", "Reiner Braun", "Annie Leonhart"]],
    ["My Hero Academia", ["Izuku Midoriya", "Deku", "Katsuki Bakugo", "Shoto Todoroki", "All Might", "Ochaco Uraraka", "Tomura Shigaraki"]],
    ["Bleach", ["Ichigo Kurosaki", "Rukia Kuchiki", "Sosuke Aizen", "Byakuya Kuchiki", "Kenpachi Zaraki", "Uryu Ishida", "Orihime Inoue"]],
    ["Hunter x Hunter", ["Gon Freecss", "Killua Zoldyck", "Kurapika", "Leorio", "Hisoka", "Chrollo Lucilfer"]],
    ["Chainsaw Man", ["Denji", "Power", "Aki Hayakawa", "Makima", "Pochita", "Himeno", "Reze"]],
    ["Spy x Family", ["Anya Forger", "Loid Forger", "Yor Forger", "Bond Forger", "Yuri Briar", "Fiona Frost"]],
    ["Black Clover", ["Asta", "Yuno", "Noelle Silva", "Yami Sukehiro", "Liebe", "Julius Novachrono"]],
    ["Dragon Ball", ["Son Goku", "Goku", "Vegeta", "Gohan", "Piccolo", "Frieza", "Trunks", "Broly"]],
    ["Solo Leveling", ["Sung Jinwoo", "Jinwoo", "Cha Hae-In", "Yoo Jinho", "Igris", "Beru", "Go Gunhee"]],
    ["Fire Force", ["Shinra Kusakabe", "Shinra", "Arthur Boyle", "Tamaki Kotatsu", "Benimaru Shinmon", "Maki Oze", "Akitaru Obi"]],
    ["Tokyo Revengers", ["Takemichi Hanagaki", "Takemichi", "Mikey", "Manjiro Sano", "Draken", "Ken Ryuguji", "Chifuyu Matsuno", "Hinata Tachibana"]],
    ["Blue Lock", ["Yoichi Isagi", "Isagi", "Meguru Bachira", "Rin Itoshi", "Seishiro Nagi", "Reo Mikage", "Shoei Barou"]],
    ["Frieren", ["Frieren", "Fern", "Stark", "Himmel", "Heiter", "Eisen", "Flamme", "Serie"]],
    ["Fairy Tail", ["Natsu Dragneel", "Natsu", "Lucy Heartfilia", "Erza Scarlet", "Gray Fullbuster", "Happy", "Wendy Marvell", "Zeref"]],
    ["Fullmetal Alchemist: Brotherhood", ["Edward Elric", "Alphonse Elric", "Roy Mustang", "Winry Rockbell", "Riza Hawkeye", "Scar", "King Bradley"]],
    ["Mob Psycho 100", ["Shigeo Kageyama", "Mob", "Reigen Arataka", "Ritsu Kageyama", "Teruki Hanazawa", "Dimple", "Toichiro Suzuki"]],
    ["Death Note", ["Light Yagami", "L", "L Lawliet", "Ryuk", "Misa Amane", "Near", "Mello"]],
    ["Haikyuu!!", ["Shoyo Hinata", "Tobio Kageyama", "Kei Tsukishima", "Daichi Sawamura", "Toru Oikawa", "Kenma Kozume", "Koshi Sugawara"]],
    ["Dr. Stone", ["Senku Ishigami", "Taiju Oki", "Yuzuriha Ogawa", "Chrome", "Gen Asagiri", "Kohaku", "Tsukasa Shishio"]],
    ["JoJo's Bizarre Adventure", ["Jonathan Joestar", "Joseph Joestar", "Jotaro Kujo", "Josuke Higashikata", "Giorno Giovanna", "Dio Brando", "Jolyne Cujoh"]],
    ["Tokyo Ghoul", ["Ken Kaneki", "Touka Kirishima", "Rize Kamishiro", "Hide Nagachika", "Juuzou Suzuya", "Kishou Arima"]],
    ["Les Carnets de l'Apothicaire", ["Maomao", "Jinshi", "Gyokuyou", "Gaoshun", "Lihua", "Lakan"]],
    ["Re:Zero", ["Subaru Natsuki", "Emilia", "Rem", "Ram", "Beatrice", "Roswaal", "Reinhard"]],
    ["Vinland Saga", ["Thorfinn", "Thors", "Canute", "Askeladd", "Thorkell", "Einar", "Leif Erikson"]],
    ["Blue Exorcist", ["Rin Okumura", "Yukio Okumura", "Shiemi Moriyama", "Mephisto Pheles", "Shura Kirigakure", "Ryuji Suguro"]],
    ["Assassination Classroom", ["Koro-sensei", "Nagisa Shiota", "Karma Akabane", "Tadaomi Karasuma", "Irina Jelavic", "Kaede Kayano"]]
  ];
  const quizNorm = value => norm(value);
  function universeForCharacter(value) {
    const wanted = quizNorm(value);
    for (const [universe, names] of QUIZ_CHARACTER_INDEX) {
      if (names.some(name => quizNorm(name) === wanted || (wanted.length > 3 && quizNorm(name).includes(wanted)))) return universe;
    }
    return null;
  }
  // V11 : questions supplémentaires (la 1re réponse est la bonne, l'ordre est mélangé au lancement).
  [["Naruto","facile","Quel est le plat préféré de Naruto ?",["Les ramen","Les sushis","Les dango","Le curry"],"Naruto adore les ramen d'Ichiraku."],
   ["Naruto","normal","Quel membre de l'équipe 7 appartient au clan Uchiha ?",["Sasuke","Sai","Sakura","Yamato"],"Sasuke est un Uchiha."],
   ["One Piece","facile","Quel est le rêve de Luffy ?",["Devenir le roi des pirates","Devenir amiral","Devenir médecin","Dessiner des cartes"],"Luffy veut devenir le roi des pirates."],
   ["One Piece","normal","Qui est le médecin de l'équipage au chapeau de paille ?",["Chopper","Usopp","Franky","Brook"],"Tony Tony Chopper est le médecin."],
   ["Jujutsu Kaisen","facile","De qui Yuji Itadori avale-t-il un doigt ?",["Sukuna","Mahito","Jogo","Geto"],"Il devient l'hôte de Ryomen Sukuna."],
   ["Demon Slayer","facile","Comment s'appelle la sœur de Tanjiro ?",["Nezuko","Kanao","Shinobu","Mitsuri"],"Nezuko a été transformée en démon."],
   ["Attack on Titan","normal","Quel est le mur le plus extérieur ?",["Maria","Rose","Sina","Shiganshina"],"Maria est le mur extérieur, puis Rose et Sina."],
   ["Death Note","facile","Quel Shinigami laisse tomber le cahier que Light trouve ?",["Ryuk","Rem","Gelus","Sidoh"],"Ryuk fait tomber son Death Note."],
   ["Dragon Ball","facile","Combien y a-t-il de Dragon Balls sur Terre ?",["Sept","Cinq","Neuf","Douze"],"Il faut réunir les sept boules."],
   ["Frieren","facile","De quel peuple Frieren fait-elle partie ?",["Les elfes","Les nains","Les démons","Les géants"],"Frieren est une elfe."],
   ["Haikyuu!!","facile","Quel sport pratique Shoyo Hinata ?",["Le volley-ball","Le basket","Le football","Le tennis"],"Haikyuu!! est centré sur le volley."],
   ["Solo Leveling","facile","Comment s'appelle le héros ?",["Sung Jinwoo","Baek Yoonho","Choi Jong-In","Yoo Jinho"],"Sung Jinwoo est le protagoniste."]
  ].forEach(([universe, level, question, options, explain]) => { const bank = QUIZ_BANK[universe]?.[level]; if (bank && !bank.some(item => item.question === question)) bank.push(q(question, options, 0, explain)); });

  function universeForTitle(value) {
    const wanted = quizNorm(value);
    const aliases = {
      "attackontitan": "Attack on Titan", "shingekinokyojin": "Attack on Titan", "bokunoheroacademia": "My Hero Academia",
      "kimetsunoyaiba": "Demon Slayer", "fireforce": "Fire Force", "fullmetalalchemist": "Fullmetal Alchemist: Brotherhood",
      "fullmetalalchemistbrotherhood": "Fullmetal Alchemist: Brotherhood", "mobpsycho": "Mob Psycho 100", "frierenbeyondjourneysend": "Frieren"
    };
    if (aliases[wanted]) return aliases[wanted];
    return Object.keys(QUIZ_BANK).find(name => quizNorm(name) === wanted || wanted.includes(quizNorm(name)) || quizNorm(name).includes(wanted)) || null;
  }

  const QUIZ_CHARACTER_QUERY = `query ($search: String) {
    Character(search: $search) {
      id name { full } image { large medium }
      media(sort: [POPULARITY_DESC], perPage: 10) { edges { node { title { english romaji } } } }
    }
  }`;
  async function searchCharacterFromAniList(value) {
    try {
      const data = await anilist(QUIZ_CHARACTER_QUERY, { search: value });
      const character = data?.Character;
      if (!character) return null;
      const works = (character.media?.edges || []).map(edge => edge.node?.title?.english || edge.node?.title?.romaji).filter(Boolean);
      const universe = works.map(universeForTitle).find(Boolean) || universeForCharacter(character.name?.full || "");
      return universe ? { name: character.name?.full || value, image: character.image?.large || character.image?.medium || "no-image.svg", universe } : null;
    } catch (_) { return null; }
  }

  const characterImageCache = new Map();
  window.MAGLABARI_COVERS = window.MAGLABARI_COVERS || {};
  window.MAGLABARI_CHARACTER_IMAGES = window.MAGLABARI_CHARACTER_IMAGES || {};
  const QUIZ_IMAGE_ALIASES_RAW = {
    hyuga: "Hinata Hyuga", hyuuga: "Hinata Hyuga", "hyûga": "Hinata Hyuga",
    nara: "Shikamaru Nara", akimichi: "Choji Akimichi", aburame: "Shino Aburame",
    uchiha: "Sasuke Uchiha", sharingan: "Sasuke Uchiha", byakugan: "Hinata Hyuga",
    "hito hito no mi": "Tony Tony Chopper", chopper: "Tony Tony Chopper",
    "naruto & sasuke": "Naruto Uzumaki", "luffy & zoro": "Monkey D. Luffy", "gojo & geto": "Satoru Gojo", "tanjiro & nezuko": "Tanjiro Kamado",
    "all blue": "Sanji", "thousand sunny": "Franky", "red force": "Shanks", "moby dick": "Whitebeard",
    "polar tang": "Trafalgar D. Water Law", "sandai kitetsu": "Roronoa Zoro", "wado ichimonji": "Roronoa Zoro",
    "unlimited void": "Satoru Gojo", "sphère de l'espace illimité": "Satoru Gojo",
    "sanctuaire malveillant": "Ryomen Sukuna", "jardin des ombres": "Megumi Fushiguro",
    luffy: "Monkey D. Luffy", zoro: "Roronoa Zoro", sanji: "Sanji", nami: "Nami", robin: "Nico Robin",
    gojo: "Satoru Gojo", yuji: "Yuji Itadori", megumi: "Megumi Fushiguro", nobara: "Nobara Kugisaki", sukuna: "Ryomen Sukuna",
    tanjiro: "Tanjiro Kamado", nezuko: "Nezuko Kamado", zenitsu: "Zenitsu Agatsuma", inosuke: "Inosuke Hashibira",
    bakugo: "Katsuki Bakugo", deku: "Izuku Midoriya", todoroki: "Shoto Todoroki", "all might": "All Might",
    eren: "Eren Yeager", mikasa: "Mikasa Ackerman", armin: "Armin Arlert", levi: "Levi Ackerman",
    naruto: "Naruto Uzumaki", sasuke: "Sasuke Uchiha", sakura: "Sakura Haruno", kakashi: "Kakashi Hatake",
    minato: "Minato Namikaze", jiraiya: "Jiraiya", hinata: "Hinata Hyuga", gaara: "Gaara",
    chopper: "Tony Tony Chopper", brook: "Brook", franky: "Franky", shanks: "Shanks", ace: "Portgas D. Ace",
    "kushina uzumaki": "Kushina Uzumaki", "whitebeard": "Edward Newgate", law: "Trafalgar D. Water Law",
    "bleach": "Ichigo Kurosaki", "hunter x hunter": "Gon Freecss", "hunter hunter": "Gon Freecss",
    "action aventure": "Monkey D. Luffy", "fantasy isekai": "Frieren", romance: "Hori Kyouko",
    "mystere thriller": "L Lawliet", anime: "Naruto Uzumaki", manga: "Monkey D. Luffy",
    "les deux": "Natsu Dragneel", manhwa: "Sung Jinwoo", "naruto uzumaki": "Naruto Uzumaki",
    "sasuke uchiha": "Sasuke Uchiha", "satoru gojo": "Satoru Gojo", "yuji itadori": "Yuji Itadori",
    "tanjiro kamado": "Tanjiro Kamado", "nezuko kamado": "Nezuko Kamado", "levi ackerman": "Levi Ackerman",
    "mikasa ackerman": "Mikasa Ackerman", "izuku midoriya": "Izuku Midoriya", "katsuki bakugo": "Katsuki Bakugo",
    "ichigo kurosaki": "Ichigo Kurosaki", "rukia kuchiki": "Rukia Kuchiki", "gon freecss": "Gon Freecss",
    "killua zoldyck": "Killua Zoldyck", denji: "Denji", power: "Power", "anya forger": "Anya Forger",
    "loid forger": "Loid Forger", asta: "Asta", yuno: "Yuno", "son goku": "Son Goku", vegeta: "Vegeta",
    "sung jinwoo": "Sung Jinwoo", "cha hae in": "Cha Hae-In", "shinra kusakabe": "Shinra Kusakabe",
    "arthur boyle": "Arthur Boyle", "manjiro sano": "Manjiro Sano", "ken ryuguji": "Ken Ryuguji",
    "yoichi isagi": "Yoichi Isagi", "meguru bachira": "Meguru Bachira", frieren: "Frieren", fern: "Fern",
    "natsu dragneel": "Natsu Dragneel", "erza scarlet": "Erza Scarlet", "edward elric": "Edward Elric",
    "roy mustang": "Roy Mustang", "shigeo kageyama": "Shigeo Kageyama", "reigen arataka": "Reigen Arataka",
    "hori kyouko": "Kyouko Hori", "l lawliet": "L Lawliet", "shikamaru nara": "Shikamaru Nara",
    "choji akimichi": "Choji Akimichi", "shino aburame": "Shino Aburame", "minato namikaze": "Minato Namikaze",
    "hashirama senju": "Hashirama Senju", "tobirama senju": "Tobirama Senju", "hiruzen sarutobi": "Hiruzen Sarutobi",
    "shikaku nara": "Shikaku Nara", "choza akimichi": "Choza Akimichi", "inoichi yamanaka": "Inoichi Yamanaka",
    "fukasaku": "Fukasaku", "orochimaru": "Orochimaru", "killer b": "Killer B", "shisui": "Shisui Uchiha",
    "fugaku": "Fugaku Uchiha", "kento nanami": "Kento Nanami", "masamichi yaga": "Masamichi Yaga",
    "yuta okkotsu": "Yuta Okkotsu", "maki zenin": "Maki Zenin", "tengen": "Master Tengen",
    "giyu tomioka": "Giyu Tomioka", "kyojuro rengoku": "Kyojuro Rengoku", "tengen uzui": "Tengen Uzui",
    "sanemi shinazugawa": "Sanemi Shinazugawa", "yoriichi tsugikuni": "Yoriichi Tsugikuni",
    "shoyo hinata": "Shoyo Hinata", "tobio kageyama": "Tobio Kageyama", "kei tsukishima": "Kei Tsukishima", "star platinum": "Jotaro Kujo",
    "senku ishigami": "Senku Ishigami", "taiju oki": "Taiju Oki", "maomao": "Maomao", "jinshi": "Jinshi",
    "thorfinn": "Thorfinn", "askeladd": "Askeladd", "rin okomura": "Rin Okumura", "koro sensei": "Koro-sensei",
    "karma akabane": "Karma Akabane", "nagisa shiota": "Nagisa Shiota", "light yagami": "Light Yagami",
    "ryuk": "Ryuk", "misa amane": "Misa Amane", "dio brando": "Dio Brando", "jotaro kujo": "Jotaro Kujo",
    "ken kaneki": "Ken Kaneki", "touka kirishima": "Touka Kirishima", "subaru natsuki": "Subaru Natsuki",
    "emilia": "Emilia", "rem": "Rem", "ram": "Ram", "rin itoshi": "Rin Itoshi", "seishiro nagi": "Seishiro Nagi",
    "asta": "Asta", "yuno": "Yuno", "noelle silva": "Noelle Silva", "yami sukehiro": "Yami Sukehiro",
    "edward elric": "Edward Elric", "alphonse elric": "Alphonse Elric", "winry rockbell": "Winry Rockbell",
    "shigeo kageyama": "Shigeo Kageyama", "reigen arataka": "Reigen Arataka", "killua zoldyck": "Killua Zoldyck",
    "gon freecss": "Gon Freecss", "kurapika": "Kurapika", "hisoka": "Hisoka", "leorio": "Leorio",
    "yor forger": "Yor Forger", "bond forger": "Bond Forger", "pochita": "Pochita", "aki hayakawa": "Aki Hayakawa",
    "makima": "Makima", "broly": "Broly", "piccolo": "Piccolo", "frieza": "Frieza", "gohan": "Son Gohan"
  };
  // Les clés sont normalisées comme les réponses du quiz (espaces, accents et signes retirés).
  const QUIZ_IMAGE_ALIASES = Object.fromEntries(Object.entries(QUIZ_IMAGE_ALIASES_RAW).map(([key,value]) => [norm(key),value]));
  const quizImageSearchName = value => QUIZ_IMAGE_ALIASES[norm(value)] || tidy(value);

  async function jikanCharacterImage(name) {
    try {
      const response = await fetch(`https://api.jikan.moe/v4/characters?q=${encodeURIComponent(name)}&limit=6`);
      if (!response.ok) return "";
      const payload = await response.json();
      const entries = payload?.data || [];
      const wanted = norm(name);
      const exact = entries.find(item => norm(item.name) === wanted || (item.name_kanji && norm(item.name_kanji) === wanted));
      return exact?.images?.webp?.large_image_url || exact?.images?.jpg?.large_image_url || exact?.images?.webp?.image_url || exact?.images?.jpg?.image_url || "";
    } catch (_) { return ""; }
  }

  async function loadCharacterImages(names) {
    const unique = [...new Set((names || []).map(tidy).filter(Boolean))];
    const missing = unique.filter(name => {
      const key = `mg_character_image_v12_2_${norm(name)}`;
      if (characterImageCache.has(norm(name))) return false;
      try { const cached = localStorage.getItem(key); if (cached) { characterImageCache.set(norm(name), cached); return false; } } catch (_) {}
      return true;
    });
    for (let offset = 0; offset < missing.length; offset += 4) {
      const batch = missing.slice(offset, offset + 4);
      const searches = batch.map(quizImageSearchName);
      const fields = searches.map((name, index) => `c${index}: Character(search: ${JSON.stringify(name)}) { name { full alternative } image { large medium } }`).join("\n");
      let data = null;
      try { data = await anilist(`query CharacterImages { ${fields} }`, {}, 1); } catch (_) {}
      for (let index = 0; index < batch.length; index++) {
        const original = batch[index], searchName = searches[index];
        const character = data?.[`c${index}`];
        const fullName = norm(character?.name?.full);
        const wantedName = norm(searchName);
        const alternatives = (character?.name?.alternative || []).map(norm);
        const exact = Boolean(fullName && (fullName === wantedName || alternatives.includes(wantedName)));
        let image = exact ? (character?.image?.large || character?.image?.medium || "") : "";
        if (!image) {
          // Jikan recommande de limiter les appels : espacement pour éviter les réponses 429.
          await new Promise(resolve => setTimeout(resolve, 360));
          image = await jikanCharacterImage(searchName);
        }
        characterImageCache.set(norm(original), image);
        window.MAGLABARI_CHARACTER_IMAGES[norm(original)] = image;
        if (image) { try { localStorage.setItem(`mg_character_image_v12_2_${norm(original)}`, image); } catch (_) {} }
      }
      if (offset + 4 < missing.length) await new Promise(resolve => setTimeout(resolve, 500));
    }
    return new Map(unique.map(name => [norm(name), characterImageCache.get(norm(name)) || window.MAGLABARI_CHARACTER_IMAGES[norm(name)] || ""]));
  }

  let quizCoversPromise = null;
  async function loadQuizCovers() {
    if (quizCoversPromise) return quizCoversPromise;
    quizCoversPromise = (async () => {
    const cards = [...document.querySelectorAll("[data-quiz-universe]")];
    if (!cards.length) return;
    const universes = [...new Set(cards.map(card => card.dataset.quizUniverse).filter(Boolean))];
    const missing = universes.filter(universe => {
      try {
        const cached = localStorage.getItem(`mg_quiz_cover_${quizNorm(universe)}`);
        if (cached) {
          window.MAGLABARI_COVERS[quizNorm(universe)] = cached;
          cards.filter(card => card.dataset.quizUniverse === universe).forEach(card => { const img=card.querySelector("img"); if(img){img.src=cached;img.hidden=false;} });
          return false;
        }
      } catch (_) {}
      return true;
    });
    for (let offset = 0; offset < missing.length; offset += 6) {
      const batch = missing.slice(offset, offset + 6);
      // La recherche d'un titre passe par Page.media ; les images sont conservées localement après leur premier chargement.
      const fields = batch.map((name, index) => `u${index}: Page(page: 1, perPage: 1) { media(search: ${JSON.stringify(name)}, type: ANIME, isAdult: false, sort: POPULARITY_DESC) { bannerImage coverImage { extraLarge large } title { english romaji } } }`).join("\n");
      try {
        const data = await anilist(`query UniverseCovers { ${fields} }`, {}, 1);
        batch.forEach((universe, index) => {
          const media = data?.[`u${index}`]?.media?.[0];
          const image = media?.bannerImage || media?.coverImage?.extraLarge || media?.coverImage?.large || "";
          if (image) {
            window.MAGLABARI_COVERS[quizNorm(universe)] = image;
            try { localStorage.setItem(`mg_quiz_cover_${quizNorm(universe)}`, image); } catch (_) {}
          }
          cards.filter(card => card.dataset.quizUniverse === universe).forEach(card => {
            const img = card.querySelector("img");
            if (img && image) { img.src = image; img.hidden = false; img.onerror = () => { img.onerror = null; img.src = "no-image.svg"; card.classList.add("quiz-image-fallback"); }; }
            else card.classList.add("quiz-image-fallback");
          });
        });
      } catch (_) { batch.forEach(universe => cards.filter(card => card.dataset.quizUniverse === universe).forEach(card => card.classList.add("quiz-image-fallback"))); }
      if (offset + 6 < missing.length) await new Promise(resolve => setTimeout(resolve, 1300));
    }
    })();
    try { return await quizCoversPromise; }
    finally { quizCoversPromise = null; }
  }

  function quizPage() {
    const host = byId("quiz-app"); if (!host) return;
    const animeOptions = Object.keys(QUIZ_BANK);
    const requestedAnime = new URLSearchParams(location.search).get("anime") || "";
    const initialAnime = universeForTitle(requestedAnime) || (requestedAnime ? "" : animeOptions[0]);
    host.innerHTML = `<div class="quiz-config"><p class="eyebrow">DÉFIE TES CONNAISSANCES</p><h2>Choisis ton univers ou ton personnage</h2>
      <label class="quiz-search-label">Recherche anime, manga ou personnage<input id="quiz-search" type="search" placeholder="Ex. Naruto, Luffy, Gojo, Frieren…" autocomplete="off"></label>
      <div id="quiz-search-results" class="quiz-search-results" aria-live="polite"></div>
      <div class="quiz-fields"><label>Univers sélectionné<select id="quiz-anime">${animeOptions.map(name => `<option value="${safeText(name)}" ${name === initialAnime ? "selected" : ""}>${safeText(name)}</option>`).join("")}</select></label><label>Difficulté<select id="quiz-level">${Object.entries(difficultyLabels).map(([key,label]) => `<option value="${key}">${label}</option>`).join("")}</select></label></div>
      <p class="muted">${animeOptions.length} univers · 4 niveaux · questions mélangées aléatoirement. Les niveaux Difficile et Légende peuvent contenir des spoilers.</p>
      <button type="button" class="btn" id="quiz-start">Commencer le quiz →</button>
      <div class="quiz-universe-grid" id="quiz-universe-grid">${animeOptions.map(name => `<button class="quiz-universe-card" type="button" data-quiz-universe="${safeText(name)}"><img src="no-image.svg" alt="" loading="eager" decoding="async"><span>${safeText(name)}</span><small>Choisir cet univers →</small></button>`).join("")}</div>
    </div><div id="quiz-play"></div>`;
    const play = byId("quiz-play");
    const searchInput = byId("quiz-search");
    const searchResults = byId("quiz-search-results");
    const dedicatedQuizPage = document.body.dataset.page === "quizanime";
    if (dedicatedQuizPage && !initialAnime) {
      host.innerHTML = `<div class="v10-empty"><h2>Quiz non disponible pour cette œuvre</h2><p>Cette œuvre n'a pas encore de banque de questions dans MAGLABARI. Choisis un univers déjà disponible pour jouer.</p><a class="btn" href="quiz-sondages.html">Voir tous les quiz</a></div>`;
      return;
    }
    if (dedicatedQuizPage) {
      byId("quiz-universe-grid").hidden = true;
      searchInput.closest("label")?.setAttribute("hidden", "hidden");
      searchResults.hidden = true;
      byId("quiz-anime").disabled = true;
      const configTitle = host.querySelector(".quiz-config h2");
      if (configTitle) configTitle.textContent = `Quiz dédié : ${initialAnime}`;
      host.querySelector(".quiz-config .eyebrow").textContent = "DÉFI PAR UNIVERS";
    }
    let questions = [], position = 0, score = 0, answered = false, currentAnime = initialAnime, currentLevel = "facile", searchTimer = null, searchRequest = 0, drawSequence = 0;
    const levels = ["facile", "normal", "difficile", "legende"];
    const perfectMessages = {
      facile: "Bravo ! Tu connais déjà très bien les bases de cet univers. Prêt à passer au niveau Normal ?",
      normal: "Excellent ! Tu maîtrises les connaissances intermédiaires. Le niveau Difficile t'attend.",
      difficile: "Impressionnant ! Tu as réussi le défi difficile. Le niveau Légende est le dernier grand test.",
      legende: "Bravo, t'es un vrai Otaku digne de ce nom !"
    };
    function startQuiz(universe, level) {
      if (!QUIZ_BANK[universe]?.[level]?.length) return;
      currentAnime = universe; currentLevel = level;
      byId("quiz-anime").value = universe; byId("quiz-level").value = level;
      questions = mgMix(QUIZ_BANK[universe][level]).map(item => { const options = mgMix(item.options); return { ...item, options, answer: options.indexOf(item.options[item.answer]) }; });
      position = 0; score = 0; answered = false;
      byId("quiz-play").scrollIntoView({ behavior: "smooth", block: "start" });
      draw();
    }
    function draw() {
      answered = false;
      const thisDraw = ++drawSequence;
      const item = questions[position];
      if (!item) { results(); return; }
      play.innerHTML = `<div class="quiz-card"><div class="quiz-progress-top"><span>${safeText(currentAnime)} · ${difficultyLabels[currentLevel]}</span><span>Question ${position + 1}/${questions.length}</span></div><div class="quiz-progress"><span style="width:${((position + 1) / questions.length) * 100}%"></span></div><h3>${safeText(item.question)}</h3><div class="quiz-options">${item.options.map((option,index) => `<button type="button" class="quiz-option" data-answer="${index}"><img class="quiz-option-image" src="no-image.svg" data-option-name="${safeText(option)}" alt="Visuel associé à ${safeText(option)}" loading="eager" decoding="async" onerror="this.onerror=null;this.src='no-image.svg'"><span class="quiz-option-label">${safeText(option)}</span></button>`).join("")}</div><p id="quiz-feedback" class="quiz-feedback" aria-live="polite"></p><button type="button" class="btn" id="quiz-next" disabled>${position === questions.length - 1 ? "Voir mon résultat" : "Question suivante →"}</button></div>`;
      loadCharacterImages(item.options).then(images => {
        if (thisDraw !== drawSequence) return;
        play.querySelectorAll("[data-answer]").forEach((button, index) => {
          const image = images.get(norm(item.options[index])) || "no-image.svg";
          const img = button.querySelector("img");
          if (img && button.querySelector(".quiz-option-label")?.textContent === item.options[index]) {
            img.src = image;
            img.dataset.mgResolved = image !== "no-image.svg" ? "1" : "0";
          }
        });
      }).catch(() => {});
      play.querySelectorAll("[data-answer]").forEach(button => button.addEventListener("click", () => {
        if (answered) return; answered = true;
        const choice = Number(button.dataset.answer), correct = choice === item.answer;
        if (correct) score++;
        play.querySelectorAll("[data-answer]").forEach((option,index) => { option.disabled = true; if (index === item.answer) option.classList.add("correct"); else if (index === choice) option.classList.add("incorrect"); });
        byId("quiz-feedback").textContent = `${correct ? "Bonne réponse !" : "Pas tout à fait."} ${item.explain}`;
        byId("quiz-next").disabled = false;
      }));
      byId("quiz-next").addEventListener("click", () => { if (!answered) return; position++; if (position < questions.length) draw(); else results(); });
    }
    function results() {
      const perfect = score === questions.length;
      const percent = Math.round(score / questions.length * 100);
      const levelIndex = levels.indexOf(currentLevel);
      const nextLevel = levels[levelIndex + 1];
      const title = perfect ? perfectMessages[currentLevel] : percent >= 50 ? "Bien joué ! Tu progresses dans cet univers." : "Continue à t'entraîner, chaque partie te rapproche du rang Otaku.";
      play.innerHTML = `<div class="quiz-result"><p class="eyebrow">RÉSULTAT DU QUIZ</p><div class="quiz-score">${score}/${questions.length}</div><h2>${safeText(title)}</h2><p>${percent}% de bonnes réponses · ${safeText(currentAnime)} · ${difficultyLabels[currentLevel]}</p>
        ${perfect && nextLevel ? `<div class="quiz-level-unlock"><p>Veux-tu passer au niveau suivant ?</p><strong>${difficultyLabels[nextLevel]} est débloqué.</strong><div class="quiz-result-actions"><button class="btn" id="quiz-next-level" type="button">Oui, commencer ${difficultyLabels[nextLevel]} →</button><button class="btn btn-secondary" id="quiz-stay" type="button">Pas maintenant</button></div></div>` : ""}
        ${perfect && !nextLevel ? `<p class="quiz-level-unlock">Tu as terminé les quatre niveaux de cet univers. Félicitations !</p>` : ""}
        <div class="quiz-result-actions"><button class="btn" id="quiz-again" type="button">Rejouer ce niveau</button><button class="btn btn-secondary" id="quiz-back" type="button">Choisir un autre univers</button></div></div>`;
      byId("quiz-again").addEventListener("click", () => startQuiz(currentAnime, currentLevel));
      byId("quiz-back").addEventListener("click", () => { play.innerHTML = ""; byId("quiz-universe-grid").scrollIntoView({ behavior: "smooth", block: "center" }); });
      const nextButton = byId("quiz-next-level");
      if (nextButton) nextButton.addEventListener("click", () => startQuiz(currentAnime, nextLevel));
      const stayButton = byId("quiz-stay");
      if (stayButton) stayButton.addEventListener("click", () => { stayButton.textContent = "Tu pourras continuer plus tard"; stayButton.disabled = true; });
    }
    byId("quiz-start")?.addEventListener("click", () => startQuiz(byId("quiz-anime").value, byId("quiz-level").value));
    byId("quiz-anime").addEventListener("change", () => { currentAnime = byId("quiz-anime").value; });
    byId("quiz-level").addEventListener("change", () => { currentLevel = byId("quiz-level").value; });
    byId("quiz-universe-grid").addEventListener("click", event => {
      const card = event.target.closest("[data-quiz-universe]"); if (card) startQuiz(card.dataset.quizUniverse, byId("quiz-level").value);
    });
    function showCharacterMatch(match) {
      searchResults.innerHTML = `<button type="button" class="quiz-character-match" data-launch-universe="${safeText(match.universe)}">${match.image ? `<img src="${safeText(match.image)}" alt="Portrait de ${safeText(match.name)}" onerror="this.onerror=null;this.src='no-image.svg'">` : ""}<span><strong>${safeText(match.name)}</strong><small>Univers trouvé : ${safeText(match.universe)}</small><b>Lancer le quiz de ${safeText(match.universe)} →</b></span></button>`;
      searchResults.querySelector("[data-launch-universe]").addEventListener("click", () => startQuiz(match.universe, byId("quiz-level").value));
    }
    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      const value = searchInput.value.trim();
      const requestId = ++searchRequest;
      const universe = universeForTitle(value);
      const characterUniverse = universeForCharacter(value);
      const universeMatches = animeOptions.filter(name => quizNorm(name).includes(quizNorm(value)) || quizNorm(value).includes(quizNorm(name)));
      if (value.length < 2) { searchResults.innerHTML = ""; document.querySelectorAll("[data-quiz-universe]").forEach(card => card.hidden = false); return; }
      document.querySelectorAll("[data-quiz-universe]").forEach(card => { card.hidden = !quizNorm(card.dataset.quizUniverse).includes(quizNorm(value)); });
      if (characterUniverse) {
        showCharacterMatch({ name: QUIZ_CHARACTER_INDEX.find(([name, list]) => name === characterUniverse)?.[1].find(item => quizNorm(item) === quizNorm(value)) || value, universe: characterUniverse });
        return;
      }
      if (universe) {
        searchResults.innerHTML = `<button type="button" class="quiz-character-match" data-launch-universe="${safeText(universe)}"><span><strong>${safeText(universe)}</strong><small>Univers de quiz trouvé</small><b>Lancer le quiz →</b></span></button>`;
        searchResults.querySelector("button").addEventListener("click", () => startQuiz(universe, byId("quiz-level").value));
        return;
      }
      if (universeMatches.length) {
        searchResults.innerHTML = universeMatches.map(name => `<button type="button" class="quiz-search-chip" data-launch-universe="${safeText(name)}">${safeText(name)} →</button>`).join("");
        searchResults.querySelectorAll("[data-launch-universe]").forEach(button => button.addEventListener("click", () => startQuiz(button.dataset.launchUniverse, byId("quiz-level").value)));
        return;
      }
      searchTimer = setTimeout(async () => {
        searchResults.innerHTML = `<p class="muted">Recherche du personnage…</p>`;
        const result = await searchCharacterFromAniList(value);
        if (requestId !== searchRequest) return;
        if (result) showCharacterMatch(result);
        else searchResults.innerHTML = `<p class="muted">Aucun anime ou personnage de quiz trouvé. Essaie une autre orthographe.</p>`;
      }, 360);
    });
    loadQuizCovers();
    if (requestedAnime && universeForTitle(requestedAnime)) startQuiz(initialAnime, "facile");
  }

  const DEFAULT_POLLS = [
    { id: "p1", question: "Quel univers mériterait un nouvel arc inédit ?", options: ["Naruto", "One Piece", "Bleach", "Hunter x Hunter"], votes: [0,0,0,0] },
    { id: "p2", question: "Quel type d'anime regardes-tu le plus ?", options: ["Action / aventure", "Fantasy / isekai", "Romance", "Mystère / thriller"], votes: [0,0,0,0] },
    { id: "p3", question: "Quel duo est ton préféré ?", options: ["Naruto & Sasuke", "Luffy & Zoro", "Gojo & Geto", "Tanjiro & Nezuko"], votes: [0,0,0,0] },
    { id: "p4", question: "Quel format préfères-tu ?", options: ["Anime", "Manga", "Les deux", "Manhwa"], votes: [0,0,0,0] }
  ];

  const DEFAULT_UNIVERSE_POLLS = [
    ["Naruto", "Quel personnage choisirais-tu comme partenaire d'aventure ?", ["Naruto Uzumaki", "Sasuke Uchiha"]],
    ["One Piece", "Quel membre des Chapeaux de paille préfères-tu ?", ["Monkey D. Luffy", "Roronoa Zoro"]],
    ["Jujutsu Kaisen", "Quel personnage préfères-tu ?", ["Satoru Gojo", "Yuji Itadori"]],
    ["Demon Slayer", "Quel personnage préfères-tu ?", ["Tanjiro Kamado", "Nezuko Kamado"]],
    ["Attack on Titan", "Quel personnage préfères-tu ?", ["Levi Ackerman", "Mikasa Ackerman"]],
    ["My Hero Academia", "Quel héros préfères-tu ?", ["Izuku Midoriya", "Katsuki Bakugo"]],
    ["Bleach", "Quel Shinigami préfères-tu ?", ["Ichigo Kurosaki", "Rukia Kuchiki"]],
    ["Hunter x Hunter", "Quel personnage préfères-tu ?", ["Gon Freecss", "Killua Zoldyck"]],
    ["Chainsaw Man", "Quel personnage préfères-tu ?", ["Denji", "Power"]],
    ["Spy x Family", "Quel membre de la famille Forger préfères-tu ?", ["Anya Forger", "Loid Forger"]],
    ["Black Clover", "Quel mage préfères-tu ?", ["Asta", "Yuno"]],
    ["Dragon Ball", "Quel Saiyan préfères-tu ?", ["Son Goku", "Vegeta"]],
    ["Solo Leveling", "Quel personnage préfères-tu ?", ["Sung Jinwoo", "Cha Hae-In"]],
    ["Fire Force", "Quel pompier préfères-tu ?", ["Shinra Kusakabe", "Arthur Boyle"]],
    ["Tokyo Revengers", "Quel personnage préfères-tu ?", ["Manjiro Sano", "Ken Ryuguji"]],
    ["Blue Lock", "Quel joueur préfères-tu ?", ["Yoichi Isagi", "Meguru Bachira"]],
    ["Frieren", "Quel personnage préfères-tu ?", ["Frieren", "Fern"]],
    ["Fairy Tail", "Quel mage de Fairy Tail préfères-tu ?", ["Natsu Dragneel", "Erza Scarlet"]],
    ["Fullmetal Alchemist: Brotherhood", "Quel alchimiste préfères-tu ?", ["Edward Elric", "Roy Mustang"]],
    ["Mob Psycho 100", "Quel personnage préfères-tu ?", ["Shigeo Kageyama", "Reigen Arataka"]]
  ].map(([universe, question, options], index) => ({ id: `universe-${index+1}`, universe, question, options: options.map(label => ({ label, image: "" })), votes: [0,0] }));
  DEFAULT_POLLS.push(...DEFAULT_UNIVERSE_POLLS);
  DEFAULT_POLLS.forEach(poll => { poll.options = (poll.options || []).map(option => typeof option === "string" ? { label: option, image: "" } : option); });
  async function loadAnimeCoverImages(titles) {
    const unique = [...new Set((titles || []).map(tidy).filter(Boolean))];
    const result = new Map();
    for (let offset = 0; offset < unique.length; offset += 5) {
      const batch = unique.slice(offset, offset + 5);
      const fields = batch.map((title,index) => `m${index}: Media(search:${JSON.stringify(title)},type:ANIME,isAdult:false){title{english romaji} coverImage{extraLarge large}}`).join("\n");
      try {
        const data = await anilist(`query PollWorkImages { ${fields} }`, {}, 1);
        batch.forEach((title,index) => {
          const media = data?.[`m${index}`];
          const names = [media?.title?.english,media?.title?.romaji].filter(Boolean).map(norm);
          const wanted = norm(title);
          if (names.some(name => name === wanted || name.includes(wanted) || wanted.includes(name))) {
            const image = media?.coverImage?.extraLarge || media?.coverImage?.large || "";
            if (image) result.set(norm(title),image);
          }
        });
      } catch (_) {}
    }
    return result;
  }

  let pollCharacterImagesPromise = null;
  function loadPollCharacterImages() {
    if (pollCharacterImagesPromise) return pollCharacterImagesPromise;
    const storedPolls = read("mg_polls", []);
    const allPolls = [...DEFAULT_POLLS, ...storedPolls.filter(poll => !DEFAULT_POLLS.some(base => base.id === poll.id))];
    const labels = allPolls.flatMap(poll => poll.options || []).map(option => typeof option === "string" ? option : option?.label || "");
    const franchisePollIds = new Set(["p1"]);
    pollCharacterImagesPromise = loadQuizCovers().then(() => loadCharacterImages(labels)).then(async images => {
      // Le sondage qui compare des univers montre les affiches des œuvres ;
      // les autres sondages utilisent le portrait propre à chaque personnage.
      const franchises = allPolls.filter(poll => franchisePollIds.has(poll.id));
      const franchiseNames = franchises.flatMap(poll => (poll.options || []).map(option => typeof option === "string" ? option : option?.label || ""));
      const franchiseImages = await loadAnimeCoverImages(franchiseNames);
      allPolls.forEach(poll => { poll.options = (poll.options || []).map(option => {
        const label = typeof option === "string" ? option : option?.label || "";
        const previousImage = typeof option === "object" ? option?.image || "" : "";
        const uploadedImage = /^data:image\//i.test(previousImage) ? previousImage : "";
        const lookedUpImage = franchisePollIds.has(poll.id) ? franchiseImages.get(norm(label)) : images.get(norm(label));
        // Les anciennes URL peuvent être des images communes erronées : la recherche actuelle passe avant elles.
        const image = uploadedImage || lookedUpImage || window.MAGLABARI_CHARACTER_IMAGES[norm(label)] || "";
        return { label, image };
      }); });
      // Met aussi à jour les sondages déjà sauvegardés, afin de corriger les anciennes images communes.
      const persisted = read("mg_polls", []);
      const byId = new Map(allPolls.map(poll => [poll.id,poll]));
      let changed = false;
      persisted.forEach(poll => {
        const resolved = byId.get(poll.id);
        if (!resolved) return;
        poll.options = resolved.options.map((option,index) => {
          const previous = typeof poll.options?.[index] === "object" ? poll.options[index].image || "" : "";
          return { label:option.label, image:/^data:image\//i.test(previous) ? previous : (option.image || "") };
        });
        changed = true;
      });
      if (changed) write("mg_polls",persisted);
    }).catch(() => { pollCharacterImagesPromise = null; });
    return pollCharacterImagesPromise;
  }

  function pollsPage() {
    const host = byId("polls-app"); if (!host) return;
    const polls = () => {
      const saved = read("mg_polls", []);
      const savedIds = new Set(saved.map(poll => poll.id));
      return [...DEFAULT_POLLS.filter(poll => !savedIds.has(poll.id)), ...saved];
    };
    const votes = () => read("mg_poll_votes", {});
    const universes = Object.keys(QUIZ_BANK);
    function compressImage(file) {
      return new Promise(resolve => {
        if (!file || !file.type.startsWith("image/")) return resolve("");
        const reader = new FileReader();
        reader.onload = () => {
          const image = new Image();
          image.onload = () => {
            const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
            const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
            const ctx = canvas.getContext("2d"); if (!ctx) return resolve("");
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            try { resolve(canvas.toDataURL("image/jpeg", 0.84)); } catch (_) { resolve(""); }
          };
          image.onerror = () => resolve(""); image.src = String(reader.result || "");
        };
        reader.onerror = () => resolve(""); reader.readAsDataURL(file);
      });
    }
    function render() {
      const createPage = document.body.dataset.page === "creersondage";
      const dedicatedPollPage = document.body.dataset.page === "sondagesanime" || createPage;
      const requestedPollUniverse = new URLSearchParams(location.search).get("universe") || "";
      const extraUniverseOption = requestedPollUniverse && !universes.includes(requestedPollUniverse) ? `<option value="${safeText(requestedPollUniverse)}">${safeText(requestedPollUniverse)}</option>` : "";
      const createForm = `<div class="poll-create"><p class="eyebrow">À TOI DE CHOISIR</p><h2>Créer un sondage</h2><form id="poll-create-form">
        <label>Univers concerné<select id="poll-universe"><option value="Tous les univers">Tous les univers</option>${extraUniverseOption}${universes.map(name => `<option value="${safeText(name)}">${safeText(name)}</option>`).join("")}</select></label>
        <label>Ta question<input id="poll-question" required maxlength="120" placeholder="Ex. Quel personnage est le plus marquant ?"></label>
        <p class="muted">Ajoute entre 2 et 4 choix. Tu peux joindre une image à chaque proposition.</p>
        <div class="poll-create-options">${[1,2,3,4].map(index => `<label>Option ${index}<input ${index <= 2 ? "required" : ""} maxlength="55" class="poll-option-input" placeholder="${index === 1 ? "Première réponse" : index === 2 ? "Deuxième réponse" : "Option facultative"}"><input type="file" class="poll-image-input" accept="image/*" aria-label="Image de l'option ${index}"><small class="muted">Image facultative</small></label>`).join("")}</div>
        <button class="btn" type="submit">Publier le sondage sur cet appareil</button><p class="muted">Les sondages et votes sont enregistrés dans ce navigateur. Pour partager les votes entre visiteurs, MAGLABARI devra être relié à un serveur.</p></form></div>`;
      const createCta = `<div class="poll-create-cta"><div><p class="eyebrow">TON IDÉE, TON SONDAGE</p><h2>Propose un nouveau sondage</h2><p class="muted">Choisis un univers, écris ta question et ajoute les images des propositions.</p></div><a class="btn" href="creer-sondage.html${requestedPollUniverse ? `?universe=${encodeURIComponent(requestedPollUniverse)}` : ""}">Créer un sondage →</a></div>`;
      host.innerHTML = `${createPage ? createForm : createCta}
        <section class="poll-universe-section"><div class="section-heading"><div><p class="eyebrow">PAR UNIVERS</p><h2>Explorer les sondages</h2></div></div><input id="poll-search" type="search" placeholder="Rechercher un anime, un univers ou une question…"><div class="poll-universe-grid">${["Tous les univers", ...universes].map((name,index) => `<button type="button" class="poll-universe-card ${index === 0 ? "active" : ""}" data-poll-universe="${safeText(name)}" ${name === "Tous les univers" ? "" : `data-quiz-universe="${safeText(name)}"`}><img src="no-image.svg" alt="" loading="eager" decoding="async"><span>${name === "Tous les univers" ? "✦" : safeText(name.slice(0,1))}</span><strong>${safeText(name)}</strong></button>`).join("")}</div></section>
        <div class="poll-list" id="poll-list"></div>`;
      let selectedUniverse = requestedPollUniverse || "Tous les univers";
      const listHost = byId("poll-list");
      if (createPage) { const section=host.querySelector(".poll-universe-section"); if(section)section.hidden=true; if(listHost)listHost.hidden=true; }
      if (dedicatedPollPage) {
        const universeSelect = byId("poll-universe");
        if (universeSelect) { universeSelect.value = selectedUniverse; universeSelect.disabled = true; }
        const universeSection = host.querySelector(".poll-universe-section");
        if (universeSection) universeSection.hidden = true;
        const title = host.querySelector(".poll-create h2");
        if (title) title.textContent = `Créer un sondage · ${selectedUniverse}`;
      }
      function renderList() {
        const all = polls();
        const myVotes = votes();
        const query = norm(byId("poll-search")?.value || "");
        const filtered = all.filter(poll => {
          const category = poll.universe || "Tous les univers";
          const byUniverse = selectedUniverse === "Tous les univers" || category === selectedUniverse;
          const optionText = (poll.options || []).map(option => typeof option === "string" ? option : option?.label || "").join(" ");
          const textMatches = !query || norm(`${poll.universe || ""} ${poll.question} ${optionText}`).includes(query);
          return byUniverse && textMatches;
        });
        listHost.innerHTML = filtered.length ? filtered.map(poll => {
          const safeVotes = Array.isArray(poll.votes) ? poll.votes : (poll.options || []).map(() => 0);
          const total = safeVotes.reduce((sum,value) => sum + (Number(value) || 0), 0); const chosen = myVotes[poll.id];
          return `<article class="poll-card"><div class="poll-card-head"><span class="eyebrow">${safeText(poll.universe || "TOUS LES UNIVERS")}</span><small>${total} vote(s) sur cet appareil</small></div><h3>${safeText(poll.question)}</h3><div class="poll-choices">${(poll.options || []).map((option,index) => { const percent = total ? Math.round((safeVotes[index] / total) * 100) : 0; const label = typeof option === "string" ? option : option.label; const image = typeof option === "object" ? option.image : ""; const backdrop = image || window.MAGLABARI_CHARACTER_IMAGES[norm(label)] || "no-image.svg"; return `<button type="button" class="poll-choice ${chosen === index ? "selected" : ""}" data-poll="${safeText(poll.id)}" data-choice="${index}" ${chosen !== undefined ? "disabled" : ""}><img class="poll-option-image" src="${safeText(backdrop)}" alt="" loading="eager" decoding="async" onerror="this.onerror=null;this.src='no-image.svg'"><span class="poll-choice-label">${safeText(label)}</span>${chosen !== undefined ? `<span class="poll-bar"><i style="width:${percent}%"></i></span><strong class="poll-percent">${percent}%</strong>` : `<span class="poll-vote-hint">Voter →</span>`}</button>`; }).join("")}</div>${chosen !== undefined ? `<p class="muted">Merci pour ton vote !</p>` : ""}</article>`;
        }).join("") : `<div class="empty-state"><h3>Aucun sondage trouvé</h3><p class="muted">Essaie un autre univers ou un autre mot-clé.</p></div>`;
        listHost.querySelectorAll("[data-poll]").forEach(button => button.addEventListener("click", () => {
          const id = button.dataset.poll, choice = Number(button.dataset.choice); const latest = polls(); const poll = latest.find(item => item.id === id); const mine = votes();
          if (!poll || mine[id] !== undefined) return;
          poll.votes[choice] = (poll.votes[choice] || 0) + 1; mine[id] = choice; write("mg_polls", latest); write("mg_poll_votes", mine); renderList();
        }));
      }
      host.querySelectorAll("[data-poll-universe]").forEach(button => button.addEventListener("click", () => {
        const chosenUniverse = button.dataset.pollUniverse;
        if (!dedicatedPollPage && chosenUniverse !== "Tous les univers") {
          location.href = `sondages-anime.html?universe=${encodeURIComponent(chosenUniverse)}`;
          return;
        }
        selectedUniverse = chosenUniverse;
        host.querySelectorAll("[data-poll-universe]").forEach(item => item.classList.toggle("active", item === button));
        renderList();
      }));
      byId("poll-search").addEventListener("input", renderList);
      byId("poll-create-form").addEventListener("submit", async event => {
        event.preventDefault();
        const question = byId("poll-question").value.trim();
        const inputs = [...host.querySelectorAll(".poll-option-input")];
        const files = [...host.querySelectorAll(".poll-image-input")];
        const options = [];
        for (let index = 0; index < inputs.length; index++) {
          const label = inputs[index].value.trim();
          if (!label) continue;
          const image = files[index].files?.[0] ? await compressImage(files[index].files[0]) : "";
          options.push({ label, image });
        }
        if (options.length < 2) return;
        const latest = polls();
        const newPollId = `custom-${Date.now()}`;
        latest.unshift({ id: newPollId, universe: byId("poll-universe").value, question, options, votes: options.map(() => 0), createdBy: "local" });
        write("mg_polls", latest); render();
        const imageLabels = options.map(option => option.label);
        loadCharacterImages(imageLabels).then(images => {
          const savedPolls = read("mg_polls", []);
          const saved = savedPolls.find(item => item.id === newPollId);
          if (saved) { saved.options = saved.options.map(option => ({ ...option, image: option.image || images.get(norm(option.label)) || "" })); write("mg_polls", savedPolls); }
          render();
        });
      });
      renderList();
      loadPollCharacterImages().then(renderList);
      loadQuizCovers().then(renderList);
    }
    render();
  }

  const NEWS_ANNOUNCEMENTS = [
    { date: "19 décembre 2026", category: "Nouvelle saison", title: "JUJUTSU KAISEN — saison 4 : The Culling Game Part 2", description: "La saison 4 est annoncée pour octobre 2027 au Japon. La première bande-annonce a été dévoilée lors de Jump Festa 2027.", trailer: "https://www.youtube.com/watch?v=p8uEJBTwXoc", source: "https://jujutsukaisen.jp/en/news/20261219_01.php", status: "Octobre 2027" },
    { date: "19 décembre 2026", category: "Nouvel anime", title: "KAGURABACHI — première adaptation animée", description: "Le site officiel annonce un lancement au Japon le 3 avril 2027 et dévoile le premier trailer.", trailer: "https://www.youtube.com/watch?v=h3oz5l1aq2I", source: "https://www.crunchyroll.com/fr/news/latest/2026/12/19/kagurabachi-date-diffusion-trailer-visuel-casting", status: "3 avril 2027" },
    { date: "19 décembre 2026", category: "Nouveau manga", title: "NARUTO — une nouvelle série signée Masashi Kishimoto", description: "Le site officiel Naruto confirme une nouvelle série limitée prévue dans Weekly Shonen Jump en 2027. Le titre définitif et la date exacte de début ne sont pas encore annoncés.", source: "https://naruto-official.com/en/news/01_2750?existence=1&nolangsuggestion=1", status: "2027 · date précise non annoncée" },
    { date: "21 décembre 2026", category: "Sortie manga annoncée", title: "NIPPON SANGOKU — premier volume en anglais", description: "Seven Seas annonce la publication anglaise imprimée du volume 1 pour octobre 2027. La disponibilité dans les autres régions reste à vérifier.", source: "https://sevenseasentertainment.com/2026/12/21/seven-seas-licenses-nippon-sangoku-manga-series/", status: "Octobre 2027 · édition anglaise" },
    { date: "16 juin 2026", category: "Sortie manga annoncée", title: "JUJUTSU KAISEN MODULO — volume 1", description: "VIZ annonce le premier volume de Jujutsu Kaisen Modulo pour le printemps 2027. Le jour exact n'est pas indiqué dans le programme consulté.", source: "https://www.viz.com/blog/posts/viz-spring-2027-publishing-announcements", status: "Printemps 2027 · date précise non annoncée" }
  ];

  const AWARD_YEARS = {
    2020: { aoty: "Demon Slayer: Kimetsu no Yaiba", opening: "99.9 — MOB CHOIR feat. sajou no hana (Mob Psycho 100 II)", ending: "Chikatto Chika Chikaa♡ — Konomi Kohara (Kaguya-sama: Love is War)", source: "https://www.crunchyroll.com/fr/news/latest/2020/2/16/crunchyroll-annonce-les-gagnants-des-anime-awards" },
    2021: { aoty: "JUJUTSU KAISEN", opening: "Wild Side — ALI (BEASTARS)", ending: "LOST IN PARADISE — ALI feat. AKLO (JUJUTSU KAISEN)", source: "https://www.crunchyroll.com/fr/news/latest/2021/2/19/crunchyroll-annonce-les-gagnants-des-anime-awards-2021" },
    2022: { aoty: "L’Attaque des Titans — Saison finale, partie 1", opening: "Boku no sensou — Shinsei Kamattechan (L’Attaque des Titans)", ending: "Shirogane — LiSA (Demon Slayer : Le Train de l’Infini)", source: "https://www.crunchyroll.com/fr/news/latest/2022/2/9/crunchyroll-annonce-les-gagnants-des-anime-awards-2022" },
    2023: { aoty: "Cyberpunk: Edgerunners", opening: "The Rumbling — SiM (Attack on Titan Final Season Part 2)", ending: "Comedy — Gen Hoshino (SPY x FAMILY)", source: "https://www.crunchyroll.com/news/latest/2023/3/3/anime-awards-2023-winners-anime-of-the-year" },
    2024: { aoty: "JUJUTSU KAISEN Saison 2", opening: "Where Our Blue Is — Tatsuya Kitani (JUJUTSU KAISEN Saison 2)", ending: "Akari — Soshi Sakiyama (JUJUTSU KAISEN Saison 2)", source: "https://www.crunchyroll.com/news/latest/2024/3/2/anime-awards-2024-winners-anime-of-the-year" },
    2025: { aoty: "Solo Leveling", opening: "Otonoke — Creepy Nuts (DAN DA DAN)", ending: "request — krage (Solo Leveling)", source: "https://www.crunchyroll.com/news/latest/2025/5/24/anime-awards-2025-winners-list" },
    2026: { aoty: "My Hero Academia FINAL SEASON", film: "Demon Slayer: Kimetsu no Yaiba — Infinity Castle", opening: "On The Way — AiNA THE END (DAN DA DAN Saison 2)", ending: "I — BUMP OF CHICKEN (My Hero Academia FINAL SEASON)", source: "https://www.crunchyroll.com/news/latest/2026/5/22/anime-awards-2026-winners-list" }
  };

  function renderAnnouncements() {
    const host = byId("announcement-results"); if (!host) return;
    host.innerHTML = `<p class="eyebrow">ANNONCES RÉCENTES · MISE À JOUR DÉCEMBRE 2026</p><h2>Les nouveautés confirmées</h2><div class="announcement-grid">${NEWS_ANNOUNCEMENTS.map(item => `<article class="announcement-card"><div class="announcement-meta"><span>${safeText(item.category)}</span><time>${safeText(item.date)}</time></div><h3>${safeText(item.title)}</h3><p>${safeText(item.description)}</p><strong class="announcement-status">${safeText(item.status)}</strong><div class="announcement-links">${item.trailer ? `<a class="btn" href="${safeText(item.trailer)}" target="_blank" rel="noopener">Voir la bande-annonce ↗</a>` : ""}<a href="${safeText(item.source)}" target="_blank" rel="noopener">Lire la source ↗</a></div></article>`).join("")}</div><p class="source-note">Les dates et statuts reprennent les annonces des sources liées. Lorsqu’aucun jour précis n’a été communiqué, MAGLABARI l’indique clairement au lieu d’inventer une date. Les fenêtres de sortie peuvent varier selon les pays et les éditeurs.</p>`;
  }

  function renderAwards() {
    const host = byId("awards-results"); if (!host) return;
    const years = Object.keys(AWARD_YEARS).sort((a,b) => Number(b) - Number(a));
    const renderYear = year => {
      const item = AWARD_YEARS[year];
      const entries = [
        ["01", "Anime de l'année", item.aoty],
        ...(item.film ? [["02", "Film de l'année", item.film]] : []),
        [item.film ? "03" : "02", "Meilleure séquence d'ouverture", item.opening],
        [item.film ? "04" : "03", "Meilleure séquence de fin", item.ending]
      ];
      host.querySelector("#award-year-results").innerHTML = `<div class="award-grid">${entries.map(([rank,category,winner]) => `<article class="award-card"><span class="award-number">${rank}</span><div><small>${safeText(category)}</small><strong>${safeText(winner)}</strong></div><span class="award-trophy">✦</span></article>`).join("")}</div><a class="source-link" href="${safeText(item.source)}" target="_blank" rel="noopener">Consulter le palmarès officiel ${year} ↗</a><p class="source-note">Ces distinctions reprennent les gagnants des catégories sélectionnées des Crunchyroll Anime Awards. Elles ne constituent pas un classement interne de MAGLABARI.</p>`;
    };
    host.innerHTML = `<p class="eyebrow">PALMARÈS ANNUELS VÉRIFIÉS</p><h2>Crunchyroll Anime Awards</h2><p class="muted">Choisis une année pour consulter les principales distinctions : anime de l'année, opening et ending gagnants.</p><label class="award-year-label" for="award-year">Année de la cérémonie</label><select id="award-year">${years.map(year => `<option value="${year}" ${year === years[0] ? "selected" : ""}>${year}</option>`).join("")}</select><div id="award-year-results"></div>`;
    const select = byId("award-year");
    select.addEventListener("change", () => renderYear(select.value));
    renderYear(years[0]);
  }

  const SCHEDULE_QUERY = `query ($page: Int!, $start: Int!, $end: Int!) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, notYetAired: true, sort: TIME) {
        id airingAt episode media { id isAdult title { romaji english } coverImage { large extraLarge } siteUrl format season seasonYear }
      }
    }
  }`;

  const PREMIERE_QUERY = `query ($page: Int!, $year: Int!) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      media(type: ANIME, seasonYear: $year, status: NOT_YET_RELEASED, sort: START_DATE, isAdult: false) {
        id title { english romaji } coverImage { large extraLarge } siteUrl format season seasonYear startDate { year month day } episodes
      }
    }
  }`;

  function abidjanTime(ts, options) { return new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Abidjan", ...options }).format(new Date(ts * 1000)); }
  function newsRange(range, month) {
    const now = new Date(); const startToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    if (range === "week") { const monday = new Date(startToday); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7)); return { start: Math.max(Math.floor(now.getTime()/1000), Math.floor(monday.getTime()/1000)), end: Math.floor((monday.getTime() + 7*86400000)/1000), title: "Sorties de la semaine" }; }
    if (range === "month") { const m = Number(month); const first = new Date(Date.UTC(now.getUTCFullYear(), m, 1)); const next = new Date(Date.UTC(now.getUTCFullYear(), m + 1, 1)); return { start: Math.max(Math.floor(now.getTime()/1000), Math.floor(first.getTime()/1000)), end: Math.floor(next.getTime()/1000), title: `Sorties de ${new Intl.DateTimeFormat("fr-FR", {month:"long"}).format(first)} ${now.getUTCFullYear()}` }; }
    const first = new Date(Date.UTC(now.getUTCFullYear(), 0, 1)); const next = new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1)); return { start: Math.max(Math.floor(now.getTime()/1000), Math.floor(first.getTime()/1000)), end: Math.floor(next.getTime()/1000), title: `Sorties de l’année ${now.getUTCFullYear()}` };
  }

  function downloadCalendarAlarm(item) {
    const start = new Date(item.airingAt * 1000), end = new Date(start.getTime() + 30 * 60000);
    const ics = date => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const clean = text => String(text || "").replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\r?\n/g,"\\n");
    const title = item.media?.title?.english || item.media?.title?.romaji || "Sortie anime";
    const summary = `${title} — épisode ${item.episode}`;
    const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//MAGLABARI//Anime Releases//FR","CALSCALE:GREGORIAN","BEGIN:VEVENT",`UID:maglabari-v7-${item.id}@maglabari`,`DTSTAMP:${ics(new Date())}`,`DTSTART:${ics(start)}`,`DTEND:${ics(end)}`,`SUMMARY:${clean(summary)}`,"BEGIN:VALARM","TRIGGER:-PT10M","ACTION:DISPLAY",`DESCRIPTION:${clean(`Dans 10 minutes : ${summary}`)}`,"END:VALARM","END:VEVENT","END:VCALENDAR"];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], {type:"text/calendar;charset=utf-8"}));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `maglabari-rappel-${item.id}.ics`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function loadReleaseSchedule() {
    const host = byId("schedule-results"); if (!host) return;
    const range = byId("schedule-range")?.value || "week"; const month = byId("schedule-month")?.value || String(new Date().getUTCMonth());
    const window = newsRange(range, month);
    if (window.end <= window.start) { host.innerHTML = `<div class="empty-state"><h3>Cette période est déjà passée</h3><p class="muted">Choisis un mois futur ou consulte l'année complète.</p></div>`; return; }
    host.innerHTML = `<p class="muted">Recherche des épisodes annoncés pour cette période…</p>`;
    try {
      const pages = range === "year" ? [1,2,3,4,5] : range === "month" ? [1,2,3] : [1];
      const all = await Promise.all(pages.map(page => anilist(SCHEDULE_QUERY, { page, start: window.start, end: window.end }).then(result => result?.Page?.airingSchedules || []).catch(() => [])));
      const releases = all.flat().filter(item => item.media && !item.media.isAdult).filter(item => item.airingAt >= window.start && item.airingAt < window.end).sort((a,b) => a.airingAt - b.airingAt);
      const unique = [...new Map(releases.map(item => [String(item.id), item])).values()];
      let premieres = [];
      if (range !== "week") {
        const year = new Date().getUTCFullYear();
        const premierePages = await Promise.all([1,2,3].map(page => anilist(PREMIERE_QUERY, { page, year }).then(result => result?.Page?.media || []).catch(() => [])));
        premieres = premierePages.flat().filter(media => {
          if (!media.startDate?.year || !media.startDate?.month) return false;
          const stamp = Date.UTC(media.startDate.year, media.startDate.month - 1, media.startDate.day || 1) / 1000;
          return stamp >= window.start && stamp < window.end && !unique.some(item => String(item.media?.id) === String(media.id));
        });
      }
      if (!unique.length && !premieres.length) { host.innerHTML = `<div class="empty-state"><h3>Aucune sortie future trouvée</h3><p class="muted">AniList ne publie pas toujours les horaires très longtemps à l'avance. Les programmes peuvent être complétés à mesure que les diffuseurs annoncent leurs dates.</p></div><p class="source-note">Calendrier dynamique basé sur AniList. Les saisons éloignées peuvent ne pas encore être référencées.</p>`; return; }
      const groups = new Map(); unique.forEach(item => { const key = abidjanTime(item.airingAt,{year:"numeric",month:"2-digit",day:"2-digit"}); if (!groups.has(key)) groups.set(key,[]); groups.get(key).push(item); });
      const episodeMarkup = unique.length ? [...groups.values()].map(items => `<section class="release-day"><h3>${safeText(abidjanTime(items[0].airingAt,{weekday:"long",day:"numeric",month:"long",year:"numeric"}))}</h3><div class="release-list">${items.map(item => { const media=item.media; const name=media.title?.english||media.title?.romaji||"Anime"; const image=media.coverImage?.extraLarge||media.coverImage?.large||"no-image.svg"; const date=abidjanTime(item.airingAt,{day:"2-digit",month:"2-digit",year:"numeric"}); const time=abidjanTime(item.airingAt,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}); const season=media.season&&media.seasonYear?`${media.season} ${media.seasonYear}`:media.seasonYear?String(media.seasonYear):"Saison non renseignée"; return `<article class="release-card"><img src="${safeText(image)}" alt="Affiche de ${safeText(name)}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'"><div class="release-info"><strong>${safeText(name)}</strong><span>${safeText(season)} · Épisode ${Number(item.episode)||"—"} · ${safeText(media.format||"Anime")}</span><span class="release-time">${safeText(date)} à ${safeText(time)} (Côte d’Ivoire)</span><a href="${safeText(media.siteUrl||"https://anilist.co/")}" target="_blank" rel="noopener">Détails ↗</a></div><button class="reminder-button" type="button" data-v7-reminder="${Number(item.id)}">⏰ Rappel 10 min avant</button></article>`; }).join("")}</div></section>`).join("") : `<p class="muted">Aucun horaire d’épisode confirmé pour le moment.</p>`;
      const premiereMarkup = premieres.length ? `<section class="premiere-list"><h3>Premières diffusions annoncées · horaire à confirmer</h3><div class="release-list">${premieres.slice(0,60).map(media => { const name=media.title?.english||media.title?.romaji||"Anime"; const image=media.coverImage?.extraLarge||media.coverImage?.large||"no-image.svg"; const date=media.startDate; const dateLabel=date?.day?`${String(date.day).padStart(2,"0")}/${String(date.month).padStart(2,"0")}/${date.year}`:`${String(date.month).padStart(2,"0")}/${date.year}`; const season=media.season&&media.seasonYear?`${media.season} ${media.seasonYear}`:"Saison non annoncée"; return `<article class="release-card"><img src="${safeText(image)}" alt="Affiche de ${safeText(name)}" loading="lazy" onerror="this.onerror=null;this.src='no-image.svg'"><div class="release-info"><strong>${safeText(name)}</strong><span>${safeText(season)} · ${safeText(media.format||"Anime")}</span><span class="release-time">Première diffusion : ${safeText(dateLabel)} · Heure à confirmer</span><a href="${safeText(media.siteUrl||"https://anilist.co/")}" target="_blank" rel="noopener">Détails ↗</a></div></article>`; }).join("")}</div></section>` : "";
      host.innerHTML = `<div class="section-heading"><div><p class="eyebrow">CALENDRIER · ${unique.length} ÉPISODE(S) · ${premieres.length} PREMIÈRE(S)</p><h2>${safeText(window.title)}</h2></div><span class="timezone-note">Côte d’Ivoire · GMT</span></div>${episodeMarkup}${premiereMarkup}<p class="source-note">Horaires d’épisodes fournis par AniList ; les diffuseurs peuvent modifier les programmes. Les premières diffusions affichent seulement la date connue : l'heure reste « à confirmer » lorsqu'elle n'est pas publiée. Pour recevoir une alarme quand le site est fermé, télécharge l'événement puis enregistre-le dans l'application Agenda du téléphone.</p>`;
      const byScheduleId = new Map(unique.map(item => [String(item.id),item]));
      host.querySelectorAll("[data-v7-reminder]").forEach(button => button.addEventListener("click", () => { const item = byScheduleId.get(button.dataset.v7Reminder); if (!item) return; downloadCalendarAlarm(item); button.textContent = "✓ Fichier calendrier créé"; button.classList.add("is-done"); }));
    } catch (error) { host.innerHTML = `<div class="empty-state"><h3>Calendrier indisponible</h3><p class="muted">La source d'horaires ne répond pas. Essaie à nouveau plus tard.</p></div>`; }
  }

  function actualitesPage() {
    const controls = byId("schedule-controls"); if (!controls) return;
    controls.className = "schedule-controls";
    const filterHost = document.createElement("div");
    filterHost.className = "news-search-wrap";
    filterHost.innerHTML = `<label>Filtrer les actualités par œuvre<input id="news-search" type="search" placeholder="Nom d'un anime ou manga…"></label><p id="news-search-empty" class="muted" hidden>Aucune nouvelle annonce disponible pour le moment.</p>`;
    controls.before(filterHost);
    controls.innerHTML = `<label>Afficher <select id="schedule-range"><option value="week">Cette semaine</option><option value="month">Un mois</option><option value="year">Toute l'année</option></select></label><label id="schedule-month-wrap" hidden>Mois <select id="schedule-month">${Array.from({length:12},(_,month)=>`<option value="${month}">${new Intl.DateTimeFormat("fr-FR",{month:"long"}).format(new Date(2026,month,1))}</option>`).join("")}</select></label><span class="muted">Les horaires sont affichés en heure de Côte d’Ivoire.</span>`;
    const range = byId("schedule-range"), monthWrap = byId("schedule-month-wrap");
    byId("schedule-month").value = String(new Date().getUTCMonth());
    const update = () => { monthWrap.hidden = range.value !== "month"; loadReleaseSchedule(); };
    range.addEventListener("change", update); byId("schedule-month").addEventListener("change", loadReleaseSchedule); update();
    /* Les cartes d’annonces V10 sont générées par v10-addon.js ; éviter un double rendu concurrent. */
    renderAwards();
    const tabs = [...document.querySelectorAll("[data-news]")];
    tabs.forEach(tab => tab.addEventListener("click", () => {
      const value = tab.dataset.news;
      tabs.forEach(button => { const active = button === tab; button.classList.toggle("active",active); button.setAttribute("aria-selected",String(active)); });
      ["releases","announcements","awards"].forEach(name => { byId(`news-${name}`).hidden = name !== value; });
      applyNewsSearch();
    }));
    const search = byId("news-search");
    const applyNewsSearch = () => {
      const wanted = norm(search?.value || "");
      const activePanel = document.querySelector(".news-panel:not([hidden])");
      if (!activePanel) return;
      const entries = [...activePanel.querySelectorAll(".release-card, .announcement-card, .award-card")];
      let visible = 0;
      entries.forEach(entry => { const show = !wanted || norm(entry.textContent).includes(wanted); entry.hidden = !show; if (show) visible++; });
      const empty = byId("news-search-empty");
      if (empty) { empty.hidden = !wanted || visible > 0; }
    };
    search?.addEventListener("input", applyNewsSearch);
    const requested = new URLSearchParams(location.search).get("search") || "";
    if (search && requested) { search.value = requested; setTimeout(applyNewsSearch, 1200); }
    const observer = new MutationObserver(() => applyNewsSearch());
    ["schedule-results", "announcement-results", "awards-results"].forEach(id => { const node = byId(id); if (node) observer.observe(node, { childList: true, subtree: true }); });
  }

  function communityPage() {
    quizPage(); pollsPage();
    const tabs = [...document.querySelectorAll("[data-community]")];
    tabs.forEach(tab => tab.addEventListener("click", () => {
      const value = tab.dataset.community;
      tabs.forEach(button => { const active = button === tab; button.classList.toggle("active",active); button.setAttribute("aria-selected",String(active)); });
      byId("quiz-view").hidden = value !== "quiz"; byId("polls-view").hidden = value !== "polls";
    }));
  }


  const WORK_GUIDES = {
    naruto: { arcs: ["Pays des Vagues", "Examen Chûnin", "Invasion de Konoha", "Recherche de Tsunade", "Mission de récupération de Sasuke", "Sauvetage du Kazekage", "Assaut de Pain", "Sommet des cinq Kage", "Quatrième Grande Guerre Ninja"] },
    narutoshippuden: { arcs: ["Sauvetage du Kazekage", "Pont Tenchi", "Hidan et Kakuzu", "Assaut de Pain", "Sommet des cinq Kage", "Quatrième Grande Guerre Ninja", "Épilogue"] },
    onepiece: { arcs: ["East Blue", "Alabasta", "Skypiea", "Water Seven et Enies Lobby", "Thriller Bark", "Guerre au sommet / Marineford", "Île des Hommes-Poissons", "Dressrosa", "Whole Cake Island", "Pays des Wa", "Egghead"] },
    jujutsukaisen: { arcs: ["Lycée d'exorcisme", "Peintures de la mort", "Passé de Gojo", "Incident de Shibuya", "Préparation à l'extermination", "Jeu de l'abattage"] },
    kimetsunoyaiba: { arcs: ["Sélection finale", "Asakusa", "Maison aux tambours", "Mont Natagumo", "Train de l'Infini", "Quartier des plaisirs", "Village des forgerons", "Entraînement des Piliers", "Forteresse dimensionnelle"] },
    demonslayer: { arcs: ["Sélection finale", "Asakusa", "Mont Natagumo", "Train de l'Infini", "Quartier des plaisirs", "Village des forgerons", "Entraînement des Piliers", "Forteresse dimensionnelle"] },
    shingekinokyojin: { arcs: ["Chute de Shiganshina", "Bataille de Trost", "Titan féminin", "Choc des Titans", "Retour à Shiganshina", "Révélation du sous-sol", "Marley", "Guerre pour Paradis"] },
    attackontitan: { arcs: ["Chute de Shiganshina", "Bataille de Trost", "Titan féminin", "Choc des Titans", "Retour à Shiganshina", "Révélation du sous-sol", "Marley", "Guerre pour Paradis"] },
    bokunoheroacademia: { arcs: ["Examen d'entrée à U.A.", "Invasion du S.J.U.", "Festival sportif", "Stage et Stain", "Raid contre l'Alliance des super-vilains", "Entraînement commun", "Guerre de libération paranormale", "Guerre finale"] },
    myheroacademia: { arcs: ["Examen d'entrée à U.A.", "Invasion du S.J.U.", "Festival sportif", "Stage et Stain", "Raid contre l'Alliance des super-vilains", "Entraînement commun", "Guerre de libération paranormale", "Guerre finale"] },
    dragonball: { arcs: ["Recherche des Dragon Balls", "Tournoi mondial", "Armée du Ruban rouge", "Piccolo Daimaô", "Saiyans", "Freezer", "Cell", "Majin Boo"] },
    dragonballz: { arcs: ["Saiyans", "Namek et Freezer", "Cyborgs et Cell", "Majin Boo"] },
    sololeveling: { arcs: ["Double donjon", "Réévaluation du rang", "Château des démons", "Porte rouge", "Île de Jeju", "Guerre des monarques"] },
    bleach: { arcs: ["Agent du Shinigami", "Soul Society", "Arrancar", "Hueco Mundo", "Bataille de Karakura", "Substitute Shinigami perdu", "Guerre sanglante de mille ans"] },
    hunterxhunter: { arcs: ["Examen Hunter", "Famille Zoldyck", "Tour céleste", "Yorknew City", "Greed Island", "Fourmis chimères", "Élection du 13e président"] },
    chainsawman: { arcs: ["Chasseur de démons débutant", "Bat Devil", "Katana Man", "Reze", "Assassins internationaux", "Gun Devil", "Control Devil", "Académie / Part 2"] },
    blackclover: { arcs: ["Entrée à l'ordre du Taureau noir", "Donjon", "Capitale royale", "Œil du soleil de minuit", "Royaume de Heart", "Royaume de Spade"] },
    spyxfamily: { arcs: ["Opération Strix", "Admission à Eden", "Chien Bond", "Croisière", "Aventure scolaire et famille"] }
  };

  const TENRAI_API = "https://api.tenrai.org/v1";
  const MUSIC_SPOTLIGHT = {
    naruto: { openings: ["GO!!! — FLOW", "Blue Bird — Ikimono-gakari", "Silhouette — KANA-BOON"], endings: ["Wind — Akeboshi", "Harmonia — RYTHEM", "For You — AZU"] },
    narutoshippuden: { openings: ["Blue Bird — Ikimono-gakari", "Sign — FLOW", "Silhouette — KANA-BOON"], endings: ["Nagareboshi — HOME MADE Kazoku", "For You — AZU", "Michi ~to you all — aluto"] },
    onepiece: { openings: ["We Are! — Hiroshi Kitadani", "Hope — Namie Amuro", "Over The Top — Hiroshi Kitadani"], endings: ["Memories — Maki Otsuki", "RUN! RUN! RUN! — Otsuki Maki", "Eternal Pose — Asia Engineer"] },
    jujutsukaisen: { openings: ["Kaikai Kitan — Eve", "VIVID VICE — Who-ya Extended", "Where Our Blue Is — Tatsuya Kitani"], endings: ["Lost in Paradise — ALI feat. AKLO", "Akari — Soshi Sakiyama", "Give it back — Cö shu Nie"] },
    kimetsunoyaiba: { openings: ["Gurenge — LiSA", "Zankyosanka — Aimer", "Kizuna no Kiseki — MAN WITH A MISSION × milet"], endings: ["from the edge — FictionJunction feat. LiSA", "Shirogane — LiSA", "Koi Kogare — milet × MAN WITH A MISSION"] },
    demonslayer: { openings: ["Gurenge — LiSA", "Zankyosanka — Aimer", "Kizuna no Kiseki — MAN WITH A MISSION × milet"], endings: ["from the edge — FictionJunction feat. LiSA", "Shirogane — LiSA", "Koi Kogare — milet × MAN WITH A MISSION"] },
    shingekinokyojin: { openings: ["Guren no Yumiya — Linked Horizon", "Shinzou wo Sasageyo! — Linked Horizon", "The Rumbling — SiM"], endings: ["Akuma no Ko — Ai Higuchi", "Name of Love — cinema staff", "great escape — cinema staff"] },
    attackontitan: { openings: ["Guren no Yumiya — Linked Horizon", "Shinzou wo Sasageyo! — Linked Horizon", "The Rumbling — SiM"], endings: ["Akuma no Ko — Ai Higuchi", "Name of Love — cinema staff", "great escape — cinema staff"] },
    bokunoheroacademia: { openings: ["The Day — Porno Graffitti", "Peace Sign — Kenshi Yonezu", "ODD FUTURE — UVERworld"], endings: ["HEROES — Brian the Sun", "Datte Atashi no Hero — LiSA", "Long Hope Philia — Masaki Suda"] },
    myheroacademia: { openings: ["The Day — Porno Graffitti", "Peace Sign — Kenshi Yonezu", "ODD FUTURE — UVERworld"], endings: ["HEROES — Brian the Sun", "Datte Atashi no Hero — LiSA", "Long Hope Philia — Masaki Suda"] },
    bleach: { openings: ["＊〜アスタリスク〜 — ORANGE RANGE", "After Dark — ASIAN KUNG-FU GENERATION", "Ranbu no Melody — SID"], endings: ["Life is Like a Boat — Rie fu", "Thank You!! — HOME MADE Kazoku", "Asterisk — ORANGE RANGE"] },
    chainsawman: { openings: ["KICK BACK — Kenshi Yonezu"], endings: ["HAWATARI NIOKU CENTI — MAXIMUM THE HORMONE", "CHAINSAW BLOOD — Vaundy", "Fight Song — Eve"] },
    sololeveling: { openings: ["LEveL — SawanoHiroyuki[nZk]: TOMORROW X TOGETHER", "ReawakeR — LiSA feat. Felix"], endings: ["request — krage", "UN-APEX — TK from Ling Tosite Sigure"] },
    dandadan: { openings: ["Otonoke — Creepy Nuts", "On The Way — AiNA THE END"], endings: ["TAIDADA — ZUTOMAYO", "Doukashiteru — WurtS"] },
    hunterxhunter: { openings: ["departure! — Masatoshi Ono"], endings: ["Just Awake — Fear, and Loathing in Las Vegas", "Hunting for Your Dream — Galneryus", "Reason — Yuzu"] },
    spyxfamily: { openings: ["Mixed Nuts — Official HIGE DANdism", "Souvenir — BUMP OF CHICKEN", "Kura Kura — Ado"], endings: ["Comedy — Gen Hoshino", "Shikisai — yama", "Todome no Ichigeki — Vaundy feat. Cory Wong"] },
    blackclover: { openings: ["Haruka Mirai — Kankaku Piero", "Black Rover — Vickeblanka", "Guess Who Is Back — Kumi Koda"], endings: ["Aoi Honoo — Itowokashi", "Tenjou Tenge — Miyuna", "My Song My Days — SOLIDEMO"] },
    dragonball: { openings: ["Makafushigi Adventure! — Hiroki Takahashi", "CHA-LA HEAD-CHA-LA — Hironobu Kageyama", "WE GOTTA POWER — Hironobu Kageyama"], endings: ["Romantic Ageru Yo — Ushio Hashimoto", "Boku-tachi wa Tenshi Datta — Hironobu Kageyama"] },
    tokyorevengers: { openings: ["Cry Baby — Official HIGE DANdism", "White Noise — Official HIGE DANdism"], endings: ["Koko de Iki wo Shite — eill", "Tokyo Wonder — Nakimushi"] },
    bluelock: { openings: ["Chaos ga Kiwamaru — UNISON SQUARE GARDEN", "Boukaku no Charisma — UNISON SQUARE GARDEN"], endings: ["Winner — Shugo Nakamura", "One — Snow Man"] },
    frieren: { openings: ["Yuusha — YOASOBI", "Haru — Yorushika"], endings: ["Anytime Anywhere — milet", "bliss — milet"] },
    fullmetalalchemistbrotherhood: { openings: ["again — YUI", "Hologram — NICO Touches the Walls", "Rain — SID"], endings: ["Uso — SID", "Let It Out — Miho Fukuhara", "Shunkan Sentimental — SCANDAL"] },
    mobpsycho100: { openings: ["99 — MOB CHOIR", "99.9 — MOB CHOIR feat. sajou no hana", "1 — MOB CHOIR"], endings: ["Refrain Boy — ALL OFF", "Gray — MOB CHOIR"] },
    fireforce: { openings: ["Inferno — Mrs. GREEN APPLE", "SPARK-AGAIN — Aimer", "Torch of Liberty — KANA-BOON"], endings: ["veil — Keina Suda", "Nōnai — LMYK"] },
    fairytail: { openings: ["Snow Fairy — FUNKIST", "FT. — FUNKIST", "Masayume Chasing — BoA"], endings: ["Be As One — w-inds.", "Kimi ga Iru Kara — Mikuni Shimokawa", "Glitter — Another Infinity"] }
  };

  async function renderAnimeThemes(media, sourceTitle) {
    const host = document.getElementById("anime-themes");
    if (!host) return;
    const malId = Number(media?.idMal || 0);
    if (!malId) { host.innerHTML = `<h2>Opening & Ending</h2><p class="muted">Aucun identifiant MyAnimeList n'est lié à cette fiche ; le nombre de thèmes ne peut pas être confirmé.</p>`; return; }
    host.innerHTML = `<h2>Opening & Ending</h2><p class="muted">Chargement des thèmes musicaux…</p>`;
    try {
      const response = await fetch(`${TENRAI_API}/anime/${malId}/themes`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(`Tenrai HTTP ${response.status}`);
      const payload = await response.json();
      const openings = Array.isArray(payload?.data?.openings) ? payload.data.openings : [];
      const endings = Array.isArray(payload?.data?.endings) ? payload.data.endings : [];
      const spotlight = MUSIC_SPOTLIGHT[norm(sourceTitle)] || null;
      const renderTracks = list => list.length ? `<ol class="theme-track-list">${list.map(track => `<li>${safeText(track)}</li>`).join("")}</ol>` : `<p class="muted">Aucun morceau répertorié par la source.</p>`;
      host.innerHTML = `<div class="section-heading"><div><p class="eyebrow">THÈMES MUSICAUX</p><h2>Opening & Ending de ${safeText(sourceTitle || "cet anime")}</h2></div><span class="theme-count">${openings.length} opening(s) · ${endings.length} ending(s)</span></div><div class="theme-columns"><article class="theme-panel"><h3>Opening · générique de début · ${openings.length}</h3>${renderTracks(openings)}</article><article class="theme-panel"><h3>Ending · générique de fin · ${endings.length}</h3>${renderTracks(endings)}</article></div>${spotlight ? `<div class="theme-spotlight"><h3>Les plus marquants · sélection éditoriale MAGLABARI</h3><div class="theme-columns"><div><strong>Openings</strong><ol>${spotlight.openings.map(track => `<li>${safeText(track)}</li>`).join("")}</ol></div><div><strong>Endings</strong><ol>${spotlight.endings.map(track => `<li>${safeText(track)}</li>`).join("")}</ol></div></div><p class="source-note">Sélection subjective de l'équipe MAGLABARI, distincte du décompte complet de la source.</p></div>` : ""}<p class="source-note">Décompte des thèmes et liste : <a href="https://api.tenrai.org/documentation/endpoints/anime-id-themes" target="_blank" rel="noopener">documentation Tenrai ↗</a>. Le service fournit les titres répertoriés ; il ne calcule pas un classement officiel des meilleurs morceaux.</p>`;
    } catch (error) {
      host.innerHTML = `<h2>Opening & Ending</h2><p class="muted">Le service de thèmes musicaux n'a pas répondu (${safeText(error?.message || "erreur réseau")}). Les autres informations de l'anime restent disponibles.</p><a class="quiet-link" href="https://api.tenrai.org/documentation/endpoints/anime-id-themes" target="_blank" rel="noopener">Voir la source des thèmes ↗</a>`;
    }
  }

  function renderWorkGuide(media, type, attributes) {
    const host = document.getElementById("work-guide"); if (!host) return;
    const sourceTitle = media?.title?.english || media?.title?.romaji || attributes?.canonicalTitle || "";
    const guide = WORK_GUIDES[norm(sourceTitle)] || WORK_GUIDES[norm(attributes?.titles?.en)] || null;
    const relations = (media?.relations?.edges || []).filter(edge => edge.node && edge.node.type === (type === "manga" ? "MANGA" : "ANIME") && ["PREQUEL", "SEQUEL", "PARENT", "SIDE_STORY"].includes(edge.relationType));
    const mangaRelation = (media?.relations?.edges || []).find(edge => edge.node?.type === "MANGA" && ["SOURCE", "ADAPTATION", "PREQUEL", "SEQUEL"].includes(edge.relationType));
    const animeRelation = (media?.relations?.edges || []).find(edge => edge.node?.type === "ANIME" && ["ADAPTATION", "PREQUEL", "SEQUEL"].includes(edge.relationType));
    const mangaHref = type === "manga" ? `fiche.html?type=manga&id=${Number(media?.id)}` : mangaRelation?.node?.id ? `https://anilist.co/manga/${Number(mangaRelation.node.id)}` : `animes.html?type=manga&q=${encodeURIComponent(sourceTitle)}`;
    const workHref = type === "manga" && animeRelation?.node?.id ? `https://anilist.co/anime/${Number(animeRelation.node.id)}` : `personnages.html?workid=${Number(media?.id || 0)}&worktype=${type}`;
    const galleryImages = [media?.bannerImage, media?.coverImage?.extraLarge, ...relations.map(edge => edge.node?.coverImage?.large)].filter((image,index,array) => /^https:\/\//i.test(image || "") && array.indexOf(image) === index).slice(0,8);
    const currentCount = type === "anime" ? Number(attributes?.episodeCount || media?.episodes || 0) : Number(attributes?.chapterCount || media?.chapters || 0);
    const linkedTvSeasons = type === "anime" ? relations.filter(edge => ["PREQUEL", "SEQUEL"].includes(edge.relationType) && edge.node?.format === "TV") : [];
    const seasonCountLabel = type === "anime" && media?.format === "TV"
      ? (linkedTvSeasons.length ? `${linkedTvSeasons.length + 1} entrées TV liées au minimum` : "Nombre global non renseigné")
      : "Sans objet pour ce format";
    const relationCards = relations.map(edge => {
      const node = edge.node; const title = node.title?.english || node.title?.romaji || "Œuvre liée";
      const amount = type === "anime" ? (node.episodes ? `${node.episodes} épisodes` : "Nombre d'épisodes non renseigné") : (node.chapters ? `${node.chapters} chapitres` : "Nombre de chapitres non renseigné");
      const label = ({ PREQUEL: "Préquelle", SEQUEL: "Suite", PARENT: "Œuvre parente", SIDE_STORY: "Histoire parallèle" })[edge.relationType] || "Œuvre liée";
      return `<a class="linked-season-card" href="https://anilist.co/${type === "manga" ? "manga" : "anime"}/${Number(node.id)}" target="_blank" rel="noopener"><span class="role-label">${safeText(label)}</span><strong>${safeText(title)}</strong><small>${safeText(node.format || "Format non précisé")} · ${safeText(amount)}</small></a>`;
    }).join("");
    const seasonName = type === "anime" ? "épisodes" : "chapitres";
    host.innerHTML = `${type === "anime" ? `<section class="anime-themes-section" id="anime-themes"><h2>Opening & Ending</h2><p class="muted">Chargement des thèmes musicaux…</p></section>` : ""}${galleryImages.length ? `<section class="detail-gallery-section"><h2>Galerie de l’œuvre</h2><div class="detail-gallery">${galleryImages.map((image,index) => `<img src="${safeText(image)}" alt="Visuel ${index+1} de ${safeText(sourceTitle)}" loading="lazy" onerror="this.remove()">`).join("")}</div></section>` : ""}
      <h2>Saisons, arcs et ${seasonName} à suivre</h2><div class="guide-stats"><div class="fact-card"><span>${type === "anime" ? "Épisodes annoncés" : "Chapitres annoncés"}</span><strong>${currentCount || "Non renseigné"}</strong></div><div class="fact-card"><span>${type === "anime" ? "Saison de cette fiche" : "Tomes"}</span><strong>${safeText(type === "anime" ? (media?.season && media?.seasonYear ? `${media.season} ${media.seasonYear}` : "Non précisée") : (attributes?.volumeCount || media?.volumes || "Non renseignés"))}</strong></div><div class="fact-card"><span>${type === "anime" ? "Saisons TV liées repérées" : "Œuvres liées détectées"}</span><strong>${safeText(type === "anime" ? seasonCountLabel : String(relations.length))}</strong><small>${type === "anime" ? "Comptage limité aux liens TV directs préquelle / suite présents dans AniList." : "Selon les relations disponibles dans AniList."}</small></div></div>
      <h3>${type === "anime" ? "Saisons et parties liées" : "Suites et volumes liés"}</h3>${relationCards ? `<div class="linked-season-grid">${relationCards}</div>` : `<p class="muted">Aucune préquelle ou suite liée n'a été identifiée par AniList pour cette entrée. Les saisons peuvent être enregistrées comme des fiches distinctes.</p>`}
      <h3>Arcs importants</h3>${guide?.arcs?.length ? `<div class="arc-chip-list">${guide.arcs.map((arc,index) => `<span class="arc-chip"><small>${String(index+1).padStart(2,"0")}</small>${safeText(arc)}</span>`).join("")}</div>` : `<p class="muted">Guide des arcs en cours d'enrichissement pour cette œuvre.</p>`}
      <h3>${type === "anime" ? "Épisodes à ne pas manquer" : "Chapitres à ne pas manquer"}</h3><p class="guide-note">Repères : privilégie les épisodes ou chapitres qui concluent un arc, lancent un tournant majeur ou introduisent une nouvelle partie. Les numéros précis ne sont pas ajoutés lorsqu'ils ne sont pas confirmés par une source fiable pour cette adaptation ou cette édition.</p><p class="source-note">Données de saisons, épisodes, chapitres et œuvres liées : AniList et Kitsu. Les arcs sont des repères éditoriaux MAGLABARI, susceptibles de varier selon l'adaptation ou l'édition manga.</p>`;
    if (type === "anime") renderAnimeThemes(media, sourceTitle);
  }
  window.maglabariRenderWorkGuide = renderWorkGuide;

  document.addEventListener("DOMContentLoaded", () => {
    const page = document.body.dataset.page;
    if (page === "personnages") characterDirectory();
    if (page === "personnage") characterDetail();
    if (page === "communaute") communityPage();
    if (page === "quizanime") quizPage();
    if (page === "sondagesanime" || page === "creersondage") pollsPage();
    if (page === "actualites") actualitesPage();
  });
})();
