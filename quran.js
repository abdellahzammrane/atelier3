const API_BASE = "https://api.quran.com/api/v4";

let chapters = [];
let reciters = [];
let audioByChapterId = new Map();
let isSortedByVerses = false;
let latestAudioRequestId = 0;
let highlightedChapterId = null;

const reciterSelect = document.getElementById("reciterSelect");
const searchInput = document.getElementById("searchInput");
const sortBtn = document.getElementById("sortBtn");
const randomBtn = document.getElementById("randomBtn");
const highlightEl = document.getElementById("highlight");
const statusMessageEl = document.getElementById("statusMessage");
const trackCountEl = document.getElementById("trackCount");
const tracksContainer = document.getElementById("tracksContainer");

function setStatus(message, type = "") {
  statusMessageEl.textContent = message;
  statusMessageEl.className = type ? `status-${type}` : "";
}

function normalizeAudioUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const candidate = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

function createAudioElement(audioUrl) {
  const safeUrl = normalizeAudioUrl(audioUrl);
  if (!safeUrl) {
    const fallback = document.createElement("p");
    fallback.className = "audio-unavailable";
    fallback.textContent = "Audio non disponible pour ce récitant.";
    return fallback;
  }

  const audio = document.createElement("audio");
  audio.controls = true;
  audio.preload = "none";

  const source = document.createElement("source");
  source.src = safeUrl;
  source.type = "audio/mpeg";
  audio.appendChild(source);
  audio.appendChild(
    document.createTextNode("Votre navigateur ne prend pas en charge la lecture audio.")
  );

  return audio;
}

async function loadChapters() {
  try {
    const response = await fetch(`${API_BASE}/chapters?language=fr`);
    if (!response.ok) {
      throw new Error(`Erreur HTTP sourates : ${response.status}`);
    }
    const data = await response.json();
    return Array.isArray(data.chapters) ? data.chapters : [];
  } catch (error) {
    console.error("Chargement des sourates impossible :", error.message);
    throw error;
  }
}

async function loadReciters() {
  try {
    const response = await fetch(`${API_BASE}/resources/chapter_reciters?language=fr`);
    if (!response.ok) {
      throw new Error(`Erreur HTTP récitants : ${response.status}`);
    }
    const data = await response.json();
    return Array.isArray(data.reciters) ? data.reciters : [];
  } catch (error) {
    console.error("Chargement des récitants impossible :", error.message);
    throw error;
  }
}

async function loadAudio(reciterId, chapterId) {
  try {
    const response = await fetch(
      `${API_BASE}/chapter_recitations/${encodeURIComponent(reciterId)}/${encodeURIComponent(chapterId)}`
    );
    if (!response.ok) {
      throw new Error(`Erreur HTTP audio (${chapterId}) : ${response.status}`);
    }
    const data = await response.json();
    return data.audio_file || null;
  } catch (error) {
    console.error("Erreur de récupération audio :", error.message);
    return null;
  }
}

function refreshHighlight() {
  if (highlightedChapterId === null) return;
  const match = chapters.find((chapter) => chapter.id === highlightedChapterId);
  if (match) renderRandomHighlight(match);
}

async function loadAllChapterAudios(reciterId) {
  const requestId = ++latestAudioRequestId;
  audioByChapterId = new Map();

  if (!reciterId) {
    applyFiltersAndRender();
    refreshHighlight();
    return;
  }

  setStatus("Chargement des récitations audio...", "loading");

  try {
    const response = await fetch(
      `${API_BASE}/chapter_recitations/${encodeURIComponent(reciterId)}`
    );
    if (!response.ok) {
      throw new Error(`Erreur HTTP récitations : ${response.status}`);
    }
    const data = await response.json();

    if (requestId !== latestAudioRequestId) return;

    const files = Array.isArray(data.audio_files) ? data.audio_files : [];
    files.forEach((file) => {
      if (file.chapter_id && file.audio_url) {
        audioByChapterId.set(file.chapter_id, file.audio_url);
      }
    });

    setStatus(`${audioByChapterId.size} récitation(s) audio prête(s).`);
  } catch (error) {
    if (requestId !== latestAudioRequestId) return;
    console.error("Impossible de charger les fichiers audio :", error.message);
    setStatus("Audio indisponible pour le moment. Les sourates restent affichées.", "error");
  }

  applyFiltersAndRender();
  refreshHighlight();
}

function inspectChaptersData(chapterList) {
  if (chapterList.length === 0) return;

  const { id, name_simple, verses_count } = chapterList[0];
  console.log(`Première sourate : #${id} ${name_simple} (${verses_count} versets)`);

  const tracks = chapterList.map((chapter) => ({
    id: chapter.id,
    title: chapter.name_simple,
    verses: chapter.verses_count
  }));
  console.log("Aperçu tracks :", tracks.slice(0, 3));

  const longChapters = chapterList.filter((chapter) => chapter.verses_count > 100);
  console.log(`Sourates de plus de 100 versets : ${longChapters.length}`);
}

function populateReciters(reciterList) {
  reciterSelect.textContent = "";

  reciterList.forEach((reciter) => {
    const option = document.createElement("option");
    option.value = reciter.id;
    const styleName =
      typeof reciter.style === "string" ? reciter.style : reciter.style?.name || "";
    const styleSuffix = styleName ? ` (${styleName})` : "";
    option.textContent = `${reciter.name}${styleSuffix}`;
    reciterSelect.appendChild(option);
  });
}

function renderTracks(chapterList) {
  tracksContainer.textContent = "";
  trackCountEl.textContent = `${chapterList.length} sourate(s) affichée(s)`;

  if (chapterList.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Aucune sourate ne correspond à votre recherche.";
    tracksContainer.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();

  chapterList.forEach((chapter) => {
    const {
      id,
      name_simple,
      name_arabic,
      verses_count,
      translated_name
    } = chapter;

    const card = document.createElement("article");
    card.className = "track-card";

    const header = document.createElement("div");
    header.className = "track-header";

    const badge = document.createElement("span");
    badge.className = "track-number";
    badge.textContent = id;

    const titles = document.createElement("div");
    titles.className = "track-titles";

    const h3 = document.createElement("h3");
    h3.textContent = name_simple;
    titles.appendChild(h3);

    const meta = document.createElement("p");
    meta.className = "track-meta";
    const translated = translated_name?.name ? ` • ${translated_name.name}` : "";
    meta.textContent = `${verses_count} versets${translated}`;
    titles.appendChild(meta);

    header.appendChild(badge);
    header.appendChild(titles);

    if (name_arabic) {
      const arabic = document.createElement("span");
      arabic.className = "arabic-name";
      arabic.textContent = name_arabic;
      header.appendChild(arabic);
    }

    card.appendChild(header);
    card.appendChild(createAudioElement(audioByChapterId.get(id)));

    fragment.appendChild(card);
  });

  tracksContainer.appendChild(fragment);
}

function applyFiltersAndRender() {
  const keyword = searchInput.value.trim().toLowerCase();

  let result = chapters.filter((chapter) => {
    const nameMatch = chapter.name_simple.toLowerCase().includes(keyword);
    const arabicMatch = (chapter.name_arabic || "").includes(keyword);
    const translatedMatch = (chapter.translated_name?.name || "")
      .toLowerCase()
      .includes(keyword);
    return nameMatch || arabicMatch || translatedMatch;
  });

  if (isSortedByVerses) {
    result = [...result].sort((a, b) => b.verses_count - a.verses_count);
  }

  renderTracks(result);
}

function renderRandomHighlight(chapter) {
  highlightEl.textContent = "";
  const { id, name_simple, name_arabic, verses_count, translated_name } = chapter;

  const box = document.createElement("div");
  box.className = "highlight-card";

  const label = document.createElement("p");
  label.className = "track-meta";
  label.textContent = "Suggestion aléatoire";

  const title = document.createElement("h2");
  title.textContent = `${id}. ${name_simple}`;

  const info = document.createElement("p");
  info.className = "track-meta";
  const translated = translated_name?.name ? ` — ${translated_name.name}` : "";
  info.textContent = `${verses_count} versets${translated}`;

  box.appendChild(label);
  box.appendChild(title);

  if (name_arabic) {
    const arabic = document.createElement("p");
    arabic.className = "arabic-name";
    arabic.textContent = name_arabic;
    box.appendChild(arabic);
  }

  box.appendChild(info);
  box.appendChild(createAudioElement(audioByChapterId.get(id)));

  highlightEl.appendChild(box);
}

searchInput.addEventListener("input", applyFiltersAndRender);

sortBtn.addEventListener("click", () => {
  isSortedByVerses = !isSortedByVerses;
  sortBtn.classList.toggle("btn-active", isSortedByVerses);
  sortBtn.textContent = isSortedByVerses ? "Tri : versets ↓" : "Trier par versets";
  applyFiltersAndRender();
});

randomBtn.addEventListener("click", () => {
  if (chapters.length === 0) return;
  const index = Math.floor(Math.random() * chapters.length);
  highlightedChapterId = chapters[index].id;
  renderRandomHighlight(chapters[index]);
});

reciterSelect.addEventListener("change", () => {
  loadAllChapterAudios(reciterSelect.value);
});

async function init() {
  setStatus("Chargement des sourates et des récitants...", "loading");

  try {
    const [loadedChapters, loadedReciters] = await Promise.all([
      loadChapters(),
      loadReciters()
    ]);

    if (loadedChapters.length === 0) {
      throw new Error("Aucune sourate reçue de l'API.");
    }

    chapters = loadedChapters;
    reciters = loadedReciters;

    console.log("Nombre de sourates :", chapters.length);
    console.log("Nombre de récitants :", reciters.length);

    inspectChaptersData(chapters);
    applyFiltersAndRender();

    if (reciters.length > 0) {
      populateReciters(reciters);
      await loadAllChapterAudios(reciters[0].id);
    } else {
      reciterSelect.textContent = "";
      const opt = document.createElement("option");
      opt.textContent = "Aucun récitant disponible";
      reciterSelect.appendChild(opt);
      setStatus("Sourates chargées, mais aucun récitant trouvé.", "error");
    }
  } catch (error) {
    console.error("Erreur d'initialisation :", error.message);
    setStatus(
      "Impossible de charger les données depuis Quran.com. Vérifiez votre connexion Internet.",
      "error"
    );
    trackCountEl.textContent = "0 sourate affichée";
  }
}

init();