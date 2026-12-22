// ==UserScript==
// @name         Pociťátko
// @namespace    https://github.com/hanenashi/pocitatko
// @version      0.8.0
// @description  Local read-only visual counting helper for modern and classic Okoun rounds.
// @author       hanenashi
// @match        https://okoun.cz/boards/vymysli_vtipny_textik*
// @match        https://prastary.okoun.cz/boards/vymysli_vtipny_textik*
// @match        https://www.okoun.cz/boards/vymysli_vtipny_textik*
// @match        https://kapybara.okoun.cz/boards/vymysli_vtipny_textik*
// @updateURL    https://raw.githubusercontent.com/hanenashi/pocitatko/main/pocitatko.user.js
// @downloadURL  https://raw.githubusercontent.com/hanenashi/pocitatko/main/pocitatko.user.js
// @grant        GM_deleteValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_setValue
// @run-at       document-start
// ==/UserScript==

(() => {
  // src/constants.js
  var VERSION = "0.8.0";
  var IDS = {
    launcher: "pocitatko-launcher",
    overlay: "pocitatko-overlay",
    style: "pocitatko-style"
  };

  // src/plugins/vymysli-vtipny-textik.js
  var vymysliVtipnyTextik = {
    id: "vymysli_vtipny_textik",
    name: "Vymysli vtipn\xFD text\xEDk",
    boardPath: "/boards/vymysli_vtipny_textik",
    supportsReplyImageCandidates: true,
    matchesBoardUrl(url) {
      return [
        "https://okoun.cz",
        "https://kapybara.okoun.cz",
        "https://prastary.okoun.cz",
        "https://www.okoun.cz"
      ].includes(url.origin) && (url.pathname === this.boardPath || url.pathname.startsWith(`${this.boardPath}/`));
    },
    countingModes(posts) {
      const modes = [
        { id: "replyPosts", label: "P\u0159\xEDsp\u011Bvky !" }
      ];
      if (posts.some((post) => post.platform === "kapybara")) {
        modes.push({ id: "nativeReactions", label: "Nativn\xED reakce Kapybary" });
      }
      return modes;
    },
    sourcePosts(posts) {
      return posts.filter((post) => post.imageUrls.length);
    },
    isRoundEnd(post) {
      return /^(?:vyhr[aá]l(?:\/a|a|i)?|rem[ií]za)\b.*\bgratul/i.test(post.text);
    },
    roundEndsAfter(posts, sourceId) {
      return posts.filter((post) => post.id > sourceId && this.isRoundEnd(post)).sort((a, b) => a.id - b.id);
    },
    suggestedEndId(posts, sourceId) {
      return this.roundEndsAfter(posts, sourceId)[0]?.id || null;
    },
    buildRound({ posts, sourceId, endId, includeReplyImages = false }) {
      const source = posts.find((post) => post.id === sourceId) || null;
      if (!source) return { source: null, end: null, candidates: [], unassigned: [] };
      const end = posts.find((post) => post.id === endId) || null;
      const beforeEnd = (post) => !end || post.id < end.id;
      const candidatePosts = posts.filter(
        (post) => post.id > source.id && beforeEnd(post) && (includeReplyImages || !post.parentId) && post.imageUrls.length
      );
      const candidateIds = new Set(candidatePosts.map((candidate) => candidate.id));
      const candidates = candidatePosts.map((candidate) => ({
        ...candidate,
        reactions: posts.filter(
          (post) => post.id > candidate.id && beforeEnd(post) && post.parentId === candidate.id && !candidateIds.has(post.id) && !this.isRoundEnd(post)
        ).sort((a, b) => a.id - b.id)
      })).sort((a, b) => a.id - b.id);
      const unassigned = posts.filter(
        (post) => post.id > source.id && beforeEnd(post) && post.parentId && !candidateIds.has(post.id) && !candidateIds.has(post.parentId)
      );
      return { source, end, candidates, unassigned };
    },
    scoreCandidate(candidate, { excludedReactionIds, countingMode = "replyPosts" }) {
      const nativeReactions = candidate.nativeReactions || [];
      const nativeReactionCount = nativeReactions.reduce(
        (sum, reaction) => sum + reaction.count,
        0
      );
      if (countingMode === "nativeReactions") {
        return {
          uniqueReactors: null,
          reactionPosts: 0,
          excludedPosts: 0,
          ignoredReplyPosts: candidate.reactions.length,
          nativeReactionCount,
          nativeReactions,
          voteSource: "nativeReactions",
          points: nativeReactionCount
        };
      }
      const includedReactions = candidate.reactions.filter(
        (reaction) => !excludedReactionIds.has(reaction.id)
      );
      const reactingAuthors = new Set(
        includedReactions.map((reaction) => reaction.authorKey || reaction.author.toLowerCase())
      );
      return {
        uniqueReactors: reactingAuthors.size,
        reactionPosts: includedReactions.length,
        excludedPosts: candidate.reactions.length - includedReactions.length,
        ignoredReplyPosts: 0,
        nativeReactionCount,
        nativeReactions,
        voteSource: "replyPosts",
        points: reactingAuthors.size
      };
    },
    rankCandidates(round, context) {
      return round.candidates.map((candidate) => ({ candidate, stats: this.scoreCandidate(candidate, context) })).sort(
        (a, b) => b.stats.points - a.stats.points || (b.stats.uniqueReactors ?? 0) - (a.stats.uniqueReactors ?? 0) || a.candidate.id - b.candidate.id
      );
    },
    formatResult(winner) {
      return `Vyhr\xE1l/a ${winner.author}. Gratulace!`;
    },
    formatTie(winners) {
      const authors = winners.map((winner) => winner.author);
      const last = authors.pop();
      const names = authors.length ? `${authors.join(", ")} a ${last}` : last;
      return `Rem\xEDza mezi ${names}. Gratulace!`;
    },
    sourceExplanation: "Klikni na zdrojov\xFD obr\xE1zek (m\u016F\u017Ee b\xFDt i v odpov\u011Bdi). Po potvrzen\xED se v\u0161echny pozd\u011Bj\u0161\xED samostatn\xE9 obr\xE1zkov\xE9 p\u0159\xEDsp\u011Bvky vezmou jako sout\u011B\u017En\xED n\xE1vrhy. Na Kapyba\u0159e si pak zvol\xED\u0161 bu\u010F odpov\u011Bdi !, nebo nativn\xED reakce; oba zp\u016Fsoby se nikdy nes\u010D\xEDtaj\xED dohromady."
  };
  var clubPlugins = [vymysliVtipnyTextik];

  // src/core/settings.js
  var STORAGE_PREFIX = "pocitatko:";
  var SETTINGS = {
    launcherHidden: "launcherHidden",
    launcherPosition: "launcherPosition"
  };
  function getSetting(key, fallback) {
    if (typeof GM_getValue === "function") return GM_getValue(key, fallback);
    try {
      const value = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  function setSetting(key, value) {
    if (typeof GM_setValue === "function") GM_setValue(key, value);
    else {
      try {
        localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
      } catch {
      }
    }
  }
  function deleteSetting(key) {
    if (typeof GM_deleteValue === "function") GM_deleteValue(key);
    else {
      try {
        localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      } catch {
      }
    }
  }

  // src/ui/launcher.js
  var clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));
  function installLauncherControls({ ids, version, addStyles: addStyles2, openOverlay }) {
    let detachLauncherViewport = null;
    let ignoreLauncherClickUntil = 0;
    function launcherViewportBounds(launcher) {
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft || 0;
      const viewportTop = viewport?.offsetTop || 0;
      const viewportWidth = viewport?.width || window.innerWidth;
      const viewportHeight = viewport?.height || window.innerHeight;
      const availableWidth = Math.max(0, viewportWidth - launcher.offsetWidth);
      const availableHeight = Math.max(0, viewportHeight - launcher.offsetHeight);
      const insetX = Math.min(12, availableWidth / 2);
      const insetY = Math.min(12, availableHeight / 2);
      return {
        minLeft: viewportLeft + insetX,
        maxLeft: viewportLeft + availableWidth - insetX,
        minTop: viewportTop + insetY,
        maxTop: viewportTop + availableHeight - insetY
      };
    }
    function normalizedLauncherPosition() {
      const saved = getSetting(SETTINGS.launcherPosition, { x: 1, y: 1 });
      return {
        x: Number.isFinite(saved?.x) ? clamp(saved.x, 0, 1) : 1,
        y: Number.isFinite(saved?.y) ? clamp(saved.y, 0, 1) : 1
      };
    }
    function placeLauncher(launcher, position = normalizedLauncherPosition()) {
      if (!launcher?.isConnected) return;
      const bounds = launcherViewportBounds(launcher);
      launcher.style.right = "auto";
      launcher.style.bottom = "auto";
      launcher.style.left = `${bounds.minLeft + position.x * (bounds.maxLeft - bounds.minLeft)}px`;
      launcher.style.top = `${bounds.minTop + position.y * (bounds.maxTop - bounds.minTop)}px`;
    }
    function persistLauncherPosition(launcher) {
      const bounds = launcherViewportBounds(launcher);
      const left = clamp(parseFloat(launcher.style.left) || bounds.minLeft, bounds.minLeft, bounds.maxLeft);
      const top = clamp(parseFloat(launcher.style.top) || bounds.minTop, bounds.minTop, bounds.maxTop);
      const width = bounds.maxLeft - bounds.minLeft;
      const height = bounds.maxTop - bounds.minTop;
      setSetting(SETTINGS.launcherPosition, {
        x: width ? (left - bounds.minLeft) / width : 0,
        y: height ? (top - bounds.minTop) / height : 0
      });
    }
    function attachLauncherDragging(launcher) {
      let drag = null;
      launcher.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        drag = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startLeft: parseFloat(launcher.style.left) || 0,
          startTop: parseFloat(launcher.style.top) || 0,
          moved: false
        };
        launcher.classList.add("dragging");
        launcher.setPointerCapture?.(event.pointerId);
        event.preventDefault();
      });
      launcher.addEventListener("pointermove", (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const deltaX = event.clientX - drag.startX;
        const deltaY = event.clientY - drag.startY;
        if (Math.hypot(deltaX, deltaY) > 5) drag.moved = true;
        const bounds = launcherViewportBounds(launcher);
        launcher.style.left = `${clamp(drag.startLeft + deltaX, bounds.minLeft, bounds.maxLeft)}px`;
        launcher.style.top = `${clamp(drag.startTop + deltaY, bounds.minTop, bounds.maxTop)}px`;
      });
      const finishDrag = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (drag.moved) {
          persistLauncherPosition(launcher);
          ignoreLauncherClickUntil = performance.now() + 600;
        }
        drag = null;
        launcher.classList.remove("dragging");
        launcher.releasePointerCapture?.(event.pointerId);
      };
      launcher.addEventListener("pointerup", finishDrag);
      launcher.addEventListener("pointercancel", finishDrag);
    }
    function removeLauncher() {
      detachLauncherViewport?.();
      detachLauncherViewport = null;
      document.getElementById(ids.launcher)?.remove();
    }
    function installLauncher() {
      if (getSetting(SETTINGS.launcherHidden, false)) return;
      if (document.getElementById(ids.launcher)) return;
      addStyles2(ids);
      const launcher = document.createElement("button");
      launcher.id = ids.launcher;
      launcher.type = "button";
      launcher.textContent = "Poci\u0165\xE1tko";
      launcher.title = `Vybrat zdroj a zkontrolovat kolo; tla\u010D\xEDtko lze p\u0159et\xE1hnout (v${version})`;
      launcher.addEventListener("click", (event) => {
        if (performance.now() < ignoreLauncherClickUntil) {
          event.preventDefault();
          return;
        }
        openOverlay();
      });
      document.body.appendChild(launcher);
      placeLauncher(launcher);
      attachLauncherDragging(launcher);
      const sync = () => placeLauncher(launcher);
      window.addEventListener("resize", sync);
      window.visualViewport?.addEventListener("resize", sync);
      window.visualViewport?.addEventListener("scroll", sync);
      detachLauncherViewport = () => {
        window.removeEventListener("resize", sync);
        window.visualViewport?.removeEventListener("resize", sync);
        window.visualViewport?.removeEventListener("scroll", sync);
      };
    }
    if (typeof GM_registerMenuCommand === "function") {
      GM_registerMenuCommand("Skr\xFDt tla\u010D\xEDtko Poci\u0165\xE1tko", () => {
        setSetting(SETTINGS.launcherHidden, true);
        removeLauncher();
      });
      GM_registerMenuCommand("Zobrazit tla\u010D\xEDtko Poci\u0165\xE1tko", () => {
        setSetting(SETTINGS.launcherHidden, false);
        installLauncher();
      });
      GM_registerMenuCommand("Resetovat polohu a zobrazit Poci\u0165\xE1tko", () => {
        deleteSetting(SETTINGS.launcherPosition);
        setSetting(SETTINGS.launcherHidden, false);
        removeLauncher();
        installLauncher();
      });
    }
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", installLauncher, { once: true });
    } else {
      installLauncher();
    }
  }

  // src/core/okoun.js
  var textOf = (node) => (node?.innerText || node?.textContent || "").replace(/\s+/g, " ").trim();
  function postIdFrom(value) {
    const match = String(value || "").match(/(?:article-|contextId=)(\d+)/i) || String(value || "").match(/\b(\d{6,})\b/);
    return match ? Number(match[1]) : null;
  }
  function pageOrigin(pageUrl) {
    try {
      return new URL(pageUrl, location.href).origin;
    } catch {
      return location.origin;
    }
  }
  function absoluteUrl(value, base = location.href) {
    try {
      return new URL(value, base).href;
    } catch {
      return "";
    }
  }
  function safeBoardUrl(value, plugin) {
    try {
      const url = new URL(value, location.href);
      return plugin.matchesBoardUrl(url) ? url.href : "";
    } catch {
      return "";
    }
  }
  function safeImageUrl(value, base = location.href) {
    try {
      const url = new URL(value, base);
      return /^https?:$/.test(url.protocol) ? url.href : "";
    } catch {
      return "";
    }
  }
  function parseClassicDocument(doc, pageUrl, plugin) {
    return Array.from(doc.querySelectorAll("div.item[id^='article-']")).map((item) => {
      const content = item.querySelector(".content") || item;
      const parentLink = item.querySelector(".actions a.prev");
      const permalink = item.querySelector(".meta a.date.link");
      const id = postIdFrom(item.id);
      const author = textOf(item.querySelector(".meta .user")) || "nezn\xE1m\xFD u\u017Eivatel";
      const imageUrls = Array.from(content.querySelectorAll("img")).map((image) => safeImageUrl(image.getAttribute("src") || image.src, pageUrl)).filter(Boolean);
      return {
        id,
        author,
        authorKey: author.toLowerCase(),
        avatarUrl: safeImageUrl(item.querySelector(".ico.user img")?.src, pageUrl),
        timestamp: textOf(permalink),
        parentId: postIdFrom(parentLink?.getAttribute("href")),
        parentLabel: textOf(parentLink),
        text: textOf(content),
        imageUrls,
        nativeReactions: [],
        platform: "classic",
        url: safeBoardUrl(absoluteUrl(permalink?.getAttribute("href"), pageUrl), plugin) || `${location.origin}${plugin.boardPath}#article-${id}`,
        pageUrl
      };
    }).filter((post) => post.id);
  }
  var REACTION_KEYS = {
    FISH: "fish",
    PLUS1: "plus1",
    BANG: "bang",
    BANG3: "bang3",
    PALM: "facepalm"
  };
  var REACTION_TITLES = {
    "D\xE1t rybu": "fish",
    "Ba\u017Eedy\u0165\u017Eejo": "plus1",
    "Zaujalo m\u011B": "bang",
    "Par\xE1da": "bang3",
    Facepalm: "facepalm"
  };
  function parseNativeReactions(item) {
    const group = item.querySelector("[role='group'][aria-label='Po\u010Dty reakc\xED']");
    if (!group) return [];
    return Array.from(group.querySelectorAll("button")).map((button) => {
      const label = button.getAttribute("title") || "Reakce";
      const glyph = button.querySelector("svg[data-glyph]")?.getAttribute("data-glyph") || "";
      const ariaLabel = button.getAttribute("aria-label") || "";
      const countMatch = ariaLabel.match(/,\s*(\d+)\s*$/);
      const count = countMatch ? Number(countMatch[1]) : 0;
      return {
        key: REACTION_KEYS[glyph] || REACTION_TITLES[label] || "other",
        label,
        glyph,
        count
      };
    }).filter((reaction) => reaction.count > 0);
  }
  function kapybaraParent(item, postId) {
    const parentLink = item.querySelector(
      ".reply-ref a.reply-link, .reply-ref a[href*='/c/']"
    );
    const explicitParentId = postIdFrom(parentLink?.getAttribute("href"));
    if (explicitParentId) {
      return {
        id: explicitParentId,
        label: textOf(parentLink),
        inferredFromThread: false
      };
    }
    const threadId = postIdFrom(item.getAttribute("data-thread-id"));
    if (threadId && threadId !== postId) {
      return {
        id: threadId,
        label: `Vl\xE1kno #${threadId}`,
        inferredFromThread: true
      };
    }
    return { id: null, label: "", inferredFromThread: false };
  }
  function parseKapybaraDocument(doc, pageUrl, plugin) {
    const origin = pageOrigin(pageUrl);
    return Array.from(doc.querySelectorAll("article.post[data-post-id]")).map((item) => {
      const content = item.querySelector(".body") || item;
      const date = item.querySelector(".meta button.date, .meta time");
      const id = postIdFrom(item.getAttribute("data-post-id") || item.id);
      const parent = kapybaraParent(item, id);
      const author = textOf(item.querySelector(".author")) || "nezn\xE1m\xFD u\u017Eivatel";
      const imageUrls = Array.from(content.querySelectorAll("img[src]")).map((image) => safeImageUrl(image.getAttribute("src") || image.src, pageUrl)).filter(Boolean);
      return {
        id,
        author,
        authorKey: author.toLowerCase(),
        avatarUrl: safeImageUrl(item.querySelector(".avatar img")?.src, pageUrl),
        timestamp: date?.getAttribute("aria-label") || date?.getAttribute("title") || date?.getAttribute("datetime") || textOf(date),
        parentId: parent.id,
        parentLabel: parent.label,
        parentInferredFromThread: parent.inferredFromThread,
        text: textOf(content),
        imageUrls,
        nativeReactions: parseNativeReactions(item),
        platform: "kapybara",
        url: safeBoardUrl(`${origin}${plugin.boardPath}/c/${id}#p${id}`, plugin),
        pageUrl
      };
    }).filter((post) => post.id);
  }
  var MODERN_OKOUN_HOSTS = /* @__PURE__ */ new Set(["okoun.cz", "kapybara.okoun.cz"]);
  var CLASSIC_OKOUN_HOSTS = /* @__PURE__ */ new Set(["prastary.okoun.cz", "www.okoun.cz"]);
  function okounFrontendForUrl(pageUrl) {
    try {
      const fallbackBase = typeof location === "undefined" ? "https://okoun.cz/" : location.href;
      const hostname = new URL(pageUrl, fallbackBase).hostname;
      if (MODERN_OKOUN_HOSTS.has(hostname)) return "modern";
      if (CLASSIC_OKOUN_HOSTS.has(hostname)) return "classic";
      return "";
    } catch {
      return "";
    }
  }
  function parseDocument(doc, pageUrl, plugin) {
    return okounFrontendForUrl(pageUrl) === "modern" ? parseKapybaraDocument(doc, pageUrl, plugin) : parseClassicDocument(doc, pageUrl, plugin);
  }
  function olderUrlFrom(doc, pageUrl, plugin) {
    if (okounFrontendForUrl(pageUrl) === "modern") {
      const href2 = doc.querySelector("nav.pager[aria-label='Str\xE1nkov\xE1n\xED p\u0159\xEDsp\u011Bvk\u016F'] a[aria-label^='Star\u0161\xED p\u0159\xEDsp\u011Bvky']")?.getAttribute("href");
      return safeBoardUrl(absoluteUrl(href2, pageUrl), plugin);
    }
    const href = doc.querySelector("li.older a, a.older")?.getAttribute("href");
    return safeBoardUrl(absoluteUrl(href, pageUrl), plugin);
  }

  // src/core/ranking.js
  function resolveWinner(ranked, manualWinnerId = null) {
    const first = ranked[0] || null;
    const topPoints = first?.stats.points ?? null;
    const leaders = first ? ranked.filter((entry) => entry.stats.points === topPoints) : [];
    const isTie = leaders.length > 1;
    const manualWinner = ranked.find(
      ({ candidate }) => candidate.id === manualWinnerId
    )?.candidate || null;
    const suggestedWinner = isTie ? null : first?.candidate || null;
    return {
      topPoints,
      leaders,
      isTie,
      manualWinner,
      suggestedWinner,
      selectedWinner: manualWinner || suggestedWinner
    };
  }

  // src/ui/overlay.js
  function createOverlay({ plugin, ids, version, addStyles: addStyles2 }) {
    const state = {
      posts: [],
      sourceId: null,
      endId: null,
      endManuallyChanged: false,
      manualWinnerId: null,
      tieAccepted: false,
      countingMode: "replyPosts",
      includeReplyImages: false,
      excludedReactionIds: /* @__PURE__ */ new Set(),
      olderUrl: "",
      loadedUrls: /* @__PURE__ */ new Set(),
      loading: false,
      error: "",
      detachViewport: null,
      view: "closed"
    };
    function mergePosts(posts) {
      const byId = new Map(state.posts.map((post) => [post.id, post]));
      for (const post of posts) byId.set(post.id, post);
      state.posts = Array.from(byId.values()).sort((a, b) => b.id - a.id);
    }
    function scanCurrentDocument() {
      const pageUrl = location.href;
      mergePosts(parseDocument(document, pageUrl, plugin));
      state.loadedUrls.add(pageUrl.split("#")[0]);
      state.olderUrl = olderUrlFrom(document, pageUrl, plugin);
    }
    async function loadOneOlderPage() {
      if (state.loading || !state.olderUrl) return;
      state.loading = true;
      state.error = "";
      renderSourceChooser();
      try {
        const requestedUrl = state.olderUrl;
        const response = await fetch(requestedUrl, { credentials: "same-origin" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const html = await response.text();
        const doc = new DOMParser().parseFromString(html, "text/html");
        mergePosts(parseDocument(doc, requestedUrl, plugin));
        state.loadedUrls.add(requestedUrl);
        state.olderUrl = olderUrlFrom(doc, requestedUrl, plugin);
        if (state.sourceId && !state.endManuallyChanged) {
          state.endId = suggestedEndId(state.sourceId);
        }
      } catch (error) {
        state.error = `Star\u0161\xED str\xE1nku se nepoda\u0159ilo na\u010D\xEDst: ${error.message}`;
      } finally {
        state.loading = false;
        renderSourceChooser();
      }
    }
    const imagePosts = () => plugin.sourcePosts(state.posts);
    const winnerAnnouncementsAfter = (sourceId) => plugin.roundEndsAfter(state.posts, sourceId);
    const suggestedEndId = (sourceId) => plugin.suggestedEndId(state.posts, sourceId);
    const buildRound = (sourceId = state.sourceId) => plugin.buildRound({
      posts: state.posts,
      sourceId,
      endId: state.endId,
      includeReplyImages: state.includeReplyImages
    });
    const rankedCandidates = (round) => plugin.rankCandidates(round, {
      excludedReactionIds: state.excludedReactionIds,
      countingMode: state.countingMode
    });
    const countingModes = () => plugin.countingModes?.(state.posts) || [
      { id: "replyPosts", label: "P\u0159\xEDsp\u011Bvky !" }
    ];
    const voteCountLabel = (count) => `${count} ${count === 1 ? "hlas" : count >= 2 && count <= 4 ? "hlasy" : "hlas\u016F"}`;
    function makeButton(label, onClick, className = "") {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = label;
      node.className = className;
      node.addEventListener("click", onClick);
      return node;
    }
    function makeImage(src, alt) {
      const image = document.createElement("img");
      image.src = src;
      image.alt = alt;
      image.loading = "lazy";
      return image;
    }
    function makePostLink(post, label = "P\u016Fvodn\xED p\u0159\xEDsp\u011Bvek") {
      const link = document.createElement("a");
      link.href = safeBoardUrl(post.url, plugin);
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = label;
      return link;
    }
    function overlayParts() {
      const overlay = document.getElementById(ids.overlay);
      return {
        overlay,
        header: overlay?.querySelector("[data-pocitatko-header]"),
        body: overlay?.querySelector("[data-pocitatko-body]")
      };
    }
    function closeOverlay() {
      state.detachViewport?.();
      state.detachViewport = null;
      state.view = "closed";
      document.getElementById(ids.overlay)?.remove();
    }
    function attachToVisualViewport(overlay) {
      const viewport = window.visualViewport;
      if (!viewport) return;
      const sync = () => {
        if (!overlay.isConnected) return;
        const browserChromeInset = viewport.width < 500 ? 18 : 0;
        overlay.style.inset = "auto";
        overlay.style.left = `${viewport.offsetLeft}px`;
        overlay.style.top = `${viewport.offsetTop + browserChromeInset}px`;
        overlay.style.width = `${viewport.width}px`;
        overlay.style.height = `${viewport.height - browserChromeInset}px`;
        overlay.style.borderRadius = "0";
      };
      viewport.addEventListener("resize", sync);
      viewport.addEventListener("scroll", sync);
      state.detachViewport = () => {
        viewport.removeEventListener("resize", sync);
        viewport.removeEventListener("scroll", sync);
      };
      sync();
    }
    function setHeader(status, buttons = []) {
      const { header } = overlayParts();
      if (!header) return;
      header.replaceChildren();
      const title = document.createElement("h2");
      title.textContent = `Poci\u0165\xE1tko \xB7 ${plugin.name} \xB7 v${version}`;
      const meta = document.createElement("span");
      meta.textContent = status;
      header.append(title, meta, ...buttons);
    }
    function selectSource(postId) {
      state.sourceId = postId;
      state.endId = suggestedEndId(postId);
      state.endManuallyChanged = false;
      state.manualWinnerId = null;
      state.tieAccepted = false;
      state.excludedReactionIds = /* @__PURE__ */ new Set();
      renderSourceChooser();
    }
    function makeEndSelector(source) {
      const wrapper = document.createElement("label");
      wrapper.dataset.pocitatkoBoundary = "";
      const label = document.createElement("strong");
      label.textContent = "2. Potvr\u010F konec kola";
      const select = document.createElement("select");
      const current = document.createElement("option");
      current.value = "";
      current.textContent = "Aktu\xE1ln\xED stav \u2014 bez koncov\xE9ho ozn\xE1men\xED";
      select.append(current);
      winnerAnnouncementsAfter(source.id).forEach((announcement, index) => {
        const option = document.createElement("option");
        option.value = String(announcement.id);
        option.textContent = `${index === 0 ? "N\xE1vrh: " : ""}${announcement.timestamp} \u2014 ${announcement.text}`;
        select.append(option);
      });
      select.value = state.endId ? String(state.endId) : "";
      select.addEventListener("change", () => {
        state.endId = Number(select.value) || null;
        state.endManuallyChanged = true;
        state.manualWinnerId = null;
        state.tieAccepted = false;
        renderSourceChooser();
      });
      wrapper.append(label, select);
      return wrapper;
    }
    function makeCountingModeSelector(onChange) {
      const modes = countingModes();
      if (modes.length < 2) return document.createDocumentFragment();
      const wrapper = document.createElement("label");
      wrapper.dataset.pocitatkoCountingMode = "";
      const label = document.createElement("strong");
      label.textContent = "Zp\u016Fsob po\u010D\xEDt\xE1n\xED";
      const select = document.createElement("select");
      modes.forEach((mode) => {
        const option = document.createElement("option");
        option.value = mode.id;
        option.textContent = mode.label;
        select.append(option);
      });
      if (!Array.from(select.options).some((option) => option.value === state.countingMode)) {
        state.countingMode = "replyPosts";
      }
      select.value = state.countingMode;
      select.addEventListener("change", () => {
        state.countingMode = select.value;
        state.manualWinnerId = null;
        state.tieAccepted = false;
        onChange();
      });
      wrapper.append(label, select);
      return wrapper;
    }
    function makeReplyImageSwitch(onChange) {
      if (!plugin.supportsReplyImageCandidates) return document.createDocumentFragment();
      const wrapper = document.createElement("label");
      wrapper.dataset.pocitatkoReplyImages = "";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = state.includeReplyImages;
      const label = document.createElement("strong");
      label.textContent = "Zahrnout obr\xE1zky v odpov\u011Bd\xEDch jako sout\u011B\u017En\xED";
      input.addEventListener("change", () => {
        state.includeReplyImages = input.checked;
        state.manualWinnerId = null;
        state.tieAccepted = false;
        onChange();
      });
      wrapper.append(input, label);
      return wrapper;
    }
    function renderSourceChooser() {
      const { body, overlay } = overlayParts();
      if (!body || !overlay) return;
      state.view = "chooser";
      const images = imagePosts();
      setHeader(
        `${state.posts.length} p\u0159\xEDsp\u011Bvk\u016F \xB7 ${images.length} obr\xE1zk\u016F \xB7 ${state.loadedUrls.size} str.`,
        [
          makeButton(
            state.loading ? "Na\u010D\xEDt\xE1m\u2026" : state.olderUrl ? "Na\u010D\xEDst star\u0161\xED str\xE1nku" : "Bez dal\u0161\xEDch str\xE1nek",
            loadOneOlderPage
          ),
          makeButton("Zav\u0159\xEDt", closeOverlay)
        ]
      );
      headerButtonDisabled(state.loading || !state.olderUrl);
      body.replaceChildren();
      const intro = document.createElement("div");
      intro.dataset.pocitatkoIntro = "";
      const heading = document.createElement("strong");
      heading.textContent = "1. Vyber p\u016Fvodn\xED obr\xE1zek kola";
      const explanation = document.createElement("p");
      explanation.textContent = plugin.sourceExplanation;
      intro.append(heading, explanation);
      body.append(intro);
      if (state.error) {
        const error = document.createElement("div");
        error.dataset.pocitatkoError = "";
        error.textContent = state.error;
        body.append(error);
      }
      const grid = document.createElement("div");
      grid.dataset.pocitatkoGrid = "";
      for (const post of images) {
        const card = document.createElement("article");
        card.dataset.pocitatkoSourceCard = "";
        card.dataset.postId = String(post.id);
        card.tabIndex = 0;
        if (post.id === state.sourceId) card.classList.add("selected");
        card.append(makeImage(post.imageUrls[0], `Obr\xE1zek od ${post.author}`));
        const author = document.createElement("strong");
        author.textContent = post.author;
        const date = document.createElement("small");
        date.textContent = post.timestamp || `#${post.id}`;
        card.append(author, date);
        card.addEventListener("click", () => selectSource(post.id));
        card.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") selectSource(post.id);
        });
        grid.append(card);
      }
      body.append(grid);
      const selected = state.posts.find((post) => post.id === state.sourceId);
      if (selected) {
        const round = buildRound(selected.id);
        const confirm = document.createElement("div");
        confirm.dataset.pocitatkoConfirm = "";
        confirm.append(makeImage(selected.imageUrls[0], "Vybran\xFD zdrojov\xFD obr\xE1zek"));
        const summary = document.createElement("div");
        const label = document.createElement("strong");
        label.textContent = `Za\u010D\xE1tek: ${selected.author}`;
        const counts = document.createElement("div");
        counts.textContent = `${selected.timestamp} \xB7 nalezeno ${round.candidates.length} sout\u011B\u017En\xEDch obr\xE1zk\u016F`;
        summary.append(label, counts);
        confirm.append(
          summary,
          makeEndSelector(selected),
          makeCountingModeSelector(renderSourceChooser),
          makeReplyImageSwitch(renderSourceChooser),
          makeButton("Potvrdit a spo\u010D\xEDtat", renderRound, "primary")
        );
        body.append(confirm);
      }
      body.scrollTop = 0;
    }
    function headerButtonDisabled(disabled) {
      const { header } = overlayParts();
      const button = header?.querySelector("button");
      if (button) button.disabled = disabled;
    }
    function renderRound(options = {}) {
      const { body, overlay } = overlayParts();
      if (!body || !overlay) return;
      const round = buildRound();
      if (!round.source) {
        renderSourceChooser();
        return;
      }
      state.view = "round";
      const ranked = rankedCandidates(round);
      const winner = resolveWinner(ranked, state.manualWinnerId);
      const { isTie, leaders, selectedWinner, topPoints } = winner;
      const acceptedTie = isTie && state.tieAccepted && !winner.manualWinner;
      const leaderIds = new Set(leaders.map(({ candidate }) => candidate.id));
      const includedReactionCount = ranked.reduce((sum, entry) => sum + entry.stats.points, 0);
      const excludedReactionCount = ranked.reduce((sum, entry) => sum + entry.stats.excludedPosts, 0);
      const ignoredReplyCount = ranked.reduce((sum, entry) => sum + entry.stats.ignoredReplyPosts, 0);
      const copyButton = makeButton(
        acceptedTie ? "Kop\xEDrovat rem\xEDzu" : isTie && !winner.manualWinner ? "Vyber v\xFDsledek rem\xEDzy" : "Kop\xEDrovat v\xFDsledek",
        () => {
          if (acceptedTie) {
            copyText(plugin.formatTie(leaders.map(({ candidate }) => candidate)));
          } else if (selectedWinner) {
            copyText(plugin.formatResult(selectedWinner));
          }
        },
        "primary"
      );
      copyButton.disabled = !selectedWinner && !acceptedTie;
      const buttons = [
        makeButton("Zm\u011Bnit hranice", renderSourceChooser),
        ...isTie ? [makeButton(
          acceptedTie ? "Zru\u0161it rem\xEDzu" : "Ukon\u010Dit rem\xEDzou",
          () => {
            state.tieAccepted = !acceptedTie;
            if (state.tieAccepted) state.manualWinnerId = null;
            renderRound();
          },
          acceptedTie ? "" : "primary"
        )] : [],
        ...state.manualWinnerId ? [makeButton(
          isTie ? "Zru\u0161it ru\u010Dn\xED v\xFDb\u011Br" : "Pou\u017E\xEDt n\xE1vrh",
          () => {
            state.manualWinnerId = null;
            renderRound();
          }
        )] : [],
        copyButton,
        makeButton("Zav\u0159\xEDt", closeOverlay)
      ];
      const tieStatus = isTie ? ` \xB7 REM\xCDZA ${leaders.length}\xD7 ${voteCountLabel(topPoints)}` : "";
      setHeader(
        `${round.candidates.length} sout\u011B\u017E\xEDc\xEDch \xB7 ${voteCountLabel(includedReactionCount)}${excludedReactionCount ? ` \xB7 ${excludedReactionCount} vy\u0159azeno` : ""}${ignoredReplyCount ? ` \xB7 ${ignoredReplyCount} odpov\u011Bd\xED nezapo\u010D\xEDt\xE1no` : ""}${tieStatus}`,
        buttons
      );
      body.replaceChildren();
      const layout = document.createElement("div");
      layout.dataset.pocitatkoRound = "";
      const prompt = document.createElement("section");
      prompt.dataset.pocitatkoPrompt = "";
      const promptTitle = document.createElement("h3");
      promptTitle.textContent = "Potvrzen\xFD zdroj";
      prompt.append(promptTitle, makeImage(round.source.imageUrls[0], "Zdrojov\xFD obr\xE1zek"));
      const promptMeta = document.createElement("p");
      promptMeta.textContent = `${round.source.author} \xB7 ${round.source.timestamp}`;
      prompt.append(promptMeta, makePostLink(round.source));
      prompt.append(makeCountingModeSelector(() => renderRound()));
      prompt.append(makeReplyImageSwitch(() => renderRound()));
      if (state.includeReplyImages) {
        const candidateWarning = document.createElement("p");
        candidateWarning.dataset.pocitatkoWarning = "";
        candidateWarning.textContent = "Zahrnuty jsou i obr\xE1zky vlo\u017Een\xE9 jako odpov\u011Bdi. Zkontroluj, zda jde opravdu o sout\u011B\u017En\xED p\u0159\xEDsp\u011Bvky, ne o obr\xE1zkov\xFD koment\xE1\u0159.";
        prompt.append(candidateWarning);
      }
      if (state.countingMode === "nativeReactions") {
        const modeWarning = document.createElement("p");
        modeWarning.dataset.pocitatkoWarning = "";
        modeWarning.textContent = "Po\u010D\xEDtaj\xED se pouze nativn\xED reakce Kapybary. Kapybara zat\xEDm neukazuje jejich autory, proto nelze ov\u011B\u0159it duplicity; odpov\u011Bdi ! se v tomto re\u017Eimu nep\u0159i\u010D\xEDtaj\xED.";
        prompt.append(modeWarning);
      }
      const endMeta = document.createElement("p");
      endMeta.dataset.pocitatkoMuted = "";
      endMeta.textContent = round.end ? `Konec ${state.endManuallyChanged ? "(ru\u010Dn\u011B)" : "(n\xE1vrh)"}: ${round.end.timestamp} \u2014 ${round.end.text}` : "Konec: aktu\xE1ln\xED stav bez v\xEDt\u011Bzn\xE9ho ozn\xE1men\xED";
      prompt.append(endMeta);
      if (isTie) {
        const tieWarning = document.createElement("div");
        tieWarning.dataset.pocitatkoTie = "";
        tieWarning.setAttribute("role", "alert");
        const tiedAuthors = leaders.map(({ candidate }) => candidate.author).join(", ");
        tieWarning.textContent = acceptedTie ? `Rem\xEDza o 1. m\xEDsto (${voteCountLabel(topPoints)}): ${tiedAuthors}. Kolo bude ukon\u010Deno rem\xEDzou.` : winner.manualWinner ? `Rem\xEDza o 1. m\xEDsto (${voteCountLabel(topPoints)}): ${tiedAuthors}. Ru\u010Dn\u011B vybr\xE1n: ${winner.manualWinner.author}.` : `Rem\xEDza o 1. m\xEDsto (${voteCountLabel(topPoints)}): ${tiedAuthors}. Vyber jednoho v\xEDt\u011Bze, nebo ukon\u010Di kolo rem\xEDzou.`;
        prompt.append(tieWarning);
      }
      if (round.unassigned.length) {
        const details = document.createElement("details");
        details.dataset.pocitatkoUnassigned = "";
        const summary = document.createElement("summary");
        summary.textContent = `Odpov\u011Bdi mimo v\xFDb\u011Br (${round.unassigned.length})`;
        const explanation = document.createElement("p");
        explanation.dataset.pocitatkoMuted = "";
        explanation.textContent = "Tyto odpov\u011Bdi m\xED\u0159\xED na p\u0159\xEDsp\u011Bvky mimo sout\u011B\u017En\xED v\xFDb\u011Br a nejsou zapo\u010D\xEDtan\xE9.";
        const list = document.createElement("ul");
        round.unassigned.forEach((reaction) => {
          const item = document.createElement("li");
          const text = document.createElement("div");
          const author = document.createElement("strong");
          author.textContent = `${reaction.author}: `;
          text.append(author, document.createTextNode(reaction.text || "(bez textu)"));
          const links = document.createElement("div");
          links.dataset.pocitatkoUnassignedLinks = "";
          links.append(makePostLink(reaction, "Odpov\u011B\u010F"));
          const parent = state.posts.find((post) => post.id === reaction.parentId);
          if (parent) {
            links.append(
              document.createTextNode(" \xB7 "),
              makePostLink(parent, `C\xEDl: ${parent.author} #${parent.id}`)
            );
          } else {
            const target = document.createElement("span");
            target.textContent = ` \xB7 C\xEDl: ${reaction.parentLabel || `#${reaction.parentId}`}`;
            links.append(target);
          }
          item.append(text, links);
          list.append(item);
        });
        details.append(summary, explanation, list);
        prompt.append(details);
      }
      const candidates = document.createElement("section");
      candidates.dataset.pocitatkoCandidates = "";
      const title = document.createElement("h3");
      title.textContent = ranked.length ? `Sout\u011B\u017En\xED obr\xE1zky (${ranked.length})` : "Zat\xEDm nebyly nalezeny pozd\u011Bj\u0161\xED sout\u011B\u017En\xED obr\xE1zky";
      candidates.append(title);
      ranked.forEach(({ candidate, stats }, index) => {
        const card = document.createElement("article");
        card.dataset.pocitatkoCandidate = "";
        card.dataset.postId = String(candidate.id);
        if (isTie && leaderIds.has(candidate.id)) card.classList.add("tied");
        else if (index === 0) card.classList.add("suggested");
        if (candidate.id === selectedWinner?.id || acceptedTie && leaderIds.has(candidate.id)) {
          card.classList.add("winner");
        }
        const header = document.createElement("header");
        const author = document.createElement("strong");
        author.textContent = candidate.author;
        const time = document.createElement("small");
        time.textContent = candidate.timestamp;
        header.append(author, time);
        card.append(header);
        candidate.imageUrls.forEach(
          (src) => card.append(makeImage(src, `Sout\u011B\u017En\xED obr\xE1zek od ${candidate.author}`))
        );
        if (candidate.text) {
          const caption = document.createElement("p");
          caption.textContent = candidate.text;
          card.append(caption);
        }
        const score = document.createElement("div");
        score.dataset.pocitatkoScore = "";
        [
          voteCountLabel(stats.points),
          stats.voteSource === "nativeReactions" ? "nativn\xED reakce Kapybary" : `${stats.uniqueReactors} lid\xED`,
          stats.voteSource === "replyPosts" ? `${stats.reactionPosts} odpov\u011Bd\xED` : "",
          stats.voteSource === "nativeReactions" ? "auto\u0159i reakc\xED nejsou dostupn\xED" : "",
          candidate.parentId ? "obr\xE1zek v odpov\u011Bdi" : "",
          stats.excludedPosts ? `${stats.excludedPosts} vy\u0159azeno` : "",
          stats.ignoredReplyPosts ? `${stats.ignoredReplyPosts} odpov\u011Bd\xED nezapo\u010D\xEDt\xE1no` : "",
          isTie && leaderIds.has(candidate.id) ? acceptedTie ? "spoluv\xEDt\u011Bz" : "rem\xEDza o 1. m\xEDsto" : index === 0 ? "n\xE1vrh Poci\u0165\xE1tka" : ""
        ].filter(Boolean).forEach((label) => {
          const chip = document.createElement("span");
          chip.dataset.pocitatkoChip = "";
          chip.textContent = label;
          score.append(chip);
        });
        if (stats.voteSource === "nativeReactions") {
          stats.nativeReactions.forEach((reaction) => {
            const chip = document.createElement("span");
            chip.dataset.pocitatkoChip = "";
            chip.textContent = `${reaction.label}: ${reaction.count}`;
            score.append(chip);
          });
        }
        card.append(score);
        const controls = document.createElement("div");
        controls.dataset.pocitatkoCandidateControls = "";
        controls.append(
          makeButton(
            candidate.id === selectedWinner?.id ? state.manualWinnerId ? "Ru\u010Dn\xED v\xEDt\u011Bz" : "Navr\u017Een\xFD v\xEDt\u011Bz" : isTie && leaderIds.has(candidate.id) ? acceptedTie ? "Vybrat jako jedin\xE9ho" : "Vybrat z rem\xEDzy" : "Vybrat ru\u010Dn\u011B",
            () => {
              state.tieAccepted = false;
              state.manualWinnerId = candidate.id;
              renderRound();
            },
            candidate.id === selectedWinner?.id ? "primary" : ""
          ),
          document.createTextNode(" "),
          makePostLink(candidate)
        );
        card.append(controls);
        if (stats.voteSource === "nativeReactions") {
          const nativeDetails = document.createElement("details");
          nativeDetails.open = true;
          const nativeSummary = document.createElement("summary");
          nativeSummary.textContent = `Nativn\xED reakce (${stats.nativeReactionCount})`;
          const nativeList = document.createElement("ul");
          nativeList.dataset.pocitatkoNativeReactions = "";
          stats.nativeReactions.forEach((reaction) => {
            const item = document.createElement("li");
            item.textContent = `${reaction.label}: ${reaction.count}`;
            nativeList.append(item);
          });
          if (!stats.nativeReactions.length) {
            const item = document.createElement("li");
            item.textContent = "Bez nativn\xEDch reakc\xED";
            nativeList.append(item);
          }
          nativeDetails.append(nativeSummary, nativeList);
          card.append(nativeDetails);
          if (candidate.reactions.length) {
            const ignoredDetails = document.createElement("details");
            const ignoredSummary = document.createElement("summary");
            ignoredSummary.textContent = `Odpov\u011Bdi nezapo\u010D\xEDtan\xE9 v tomto re\u017Eimu (${candidate.reactions.length})`;
            const ignoredList = document.createElement("ul");
            ignoredList.dataset.pocitatkoReactions = "";
            candidate.reactions.forEach((reaction) => {
              const item = document.createElement("li");
              item.classList.add("excluded");
              const text = document.createElement("span");
              const who = document.createElement("strong");
              who.textContent = `${reaction.author}: `;
              text.append(who, document.createTextNode(reaction.text || "(bez textu)"));
              item.append(text);
              ignoredList.append(item);
            });
            ignoredDetails.append(ignoredSummary, ignoredList);
            card.append(ignoredDetails);
          }
        } else {
          const details = document.createElement("details");
          details.open = true;
          const summary = document.createElement("summary");
          summary.textContent = `V\u0161echny odpov\u011Bdi (${candidate.reactions.length})`;
          const list = document.createElement("ul");
          list.dataset.pocitatkoReactions = "";
          candidate.reactions.forEach((reaction) => {
            const item = document.createElement("li");
            const excluded = state.excludedReactionIds.has(reaction.id);
            if (excluded) item.classList.add("excluded");
            const text = document.createElement("span");
            const who = document.createElement("strong");
            who.textContent = `${reaction.author}: `;
            text.append(who, document.createTextNode(reaction.text || "(bez textu)"));
            const toggle = makeButton(excluded ? "Vr\xE1tit hlas" : "Nezapo\u010D\xEDtat", () => {
              const scrollTop = body.scrollTop;
              state.tieAccepted = false;
              if (excluded) state.excludedReactionIds.delete(reaction.id);
              else state.excludedReactionIds.add(reaction.id);
              renderRound({ scrollTop });
            });
            item.append(text, toggle);
            list.append(item);
          });
          details.append(summary, list);
          card.append(details);
        }
        candidates.append(card);
      });
      layout.append(prompt, candidates);
      body.append(layout);
      body.scrollTop = options.scrollTop || 0;
    }
    function copyText(value) {
      if (typeof GM_setClipboard === "function") GM_setClipboard(value, "text");
      else navigator.clipboard?.writeText(value);
    }
    async function openOverlay() {
      closeOverlay();
      addStyles2(ids);
      Object.assign(state, {
        posts: [],
        sourceId: null,
        endId: null,
        endManuallyChanged: false,
        manualWinnerId: null,
        tieAccepted: false,
        countingMode: "replyPosts",
        includeReplyImages: false,
        excludedReactionIds: /* @__PURE__ */ new Set(),
        olderUrl: "",
        loadedUrls: /* @__PURE__ */ new Set(),
        error: ""
      });
      const overlay = document.createElement("div");
      overlay.id = ids.overlay;
      const header = document.createElement("div");
      header.dataset.pocitatkoHeader = "";
      const body = document.createElement("div");
      body.dataset.pocitatkoBody = "";
      overlay.append(header, body);
      document.body.append(overlay);
      attachToVisualViewport(overlay);
      scanCurrentDocument();
      renderSourceChooser();
      const targetPageCount = state.olderUrl ? 2 : 1;
      while (state.olderUrl && state.loadedUrls.size < targetPageCount) {
        await loadOneOlderPage();
      }
    }
    return { openOverlay, closeOverlay };
  }

  // src/ui/styles.js
  function addStyles(ids) {
    if (document.getElementById(ids.style)) return;
    const style = document.createElement("style");
    style.id = ids.style;
    style.textContent = `
    #${ids.launcher} { position: fixed; z-index: 2147483000; border: 0; border-radius: 999px; padding: 10px 15px; background: #26231f; color: #fff; box-shadow: 0 5px 20px #0004; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; font: 700 14px system-ui, sans-serif; }
    #${ids.launcher}.dragging { cursor: grabbing; }
    #${ids.overlay} { box-sizing: border-box; position: fixed; z-index: 2147483001; inset: 2vh 2vw; display: flex; flex-direction: column; overflow: hidden; color: #28241e; background: #f5f1e8; border: 1px solid #9f9789; border-radius: 16px; box-shadow: 0 18px 70px #0008; font: 14px/1.45 system-ui, sans-serif; }
    #${ids.overlay} * { box-sizing: border-box; }
    #${ids.overlay} [data-pocitatko-header] { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 12px 14px; background: #fffdf8; border-bottom: 1px solid #d7d0c5; }
    #${ids.overlay} [data-pocitatko-header] h2 { margin: 0 auto 0 0; font-size: 18px; }
    #${ids.overlay} button { border: 1px solid #aaa093; border-radius: 8px; padding: 8px 11px; background: #fffdf8; color: inherit; cursor: pointer; font: inherit; }
    #${ids.overlay} button.primary { border-color: #725914; background: #f0c957; font-weight: 700; }
    #${ids.overlay} button:disabled { opacity: .55; cursor: wait; }
    #${ids.overlay} [data-pocitatko-body] { min-height: 0; flex: 1; overflow: auto; padding: 16px; }
    #${ids.overlay} [data-pocitatko-intro] { max-width: 900px; margin: 0 auto 14px; padding: 12px 14px; border-radius: 10px; background: #fffdf8; }
    #${ids.overlay} [data-pocitatko-error] { max-width: 900px; margin: 0 auto 14px; padding: 10px 12px; border-radius: 8px; background: #ffd9d3; color: #70251b; }
    #${ids.overlay} [data-pocitatko-grid] { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }
    #${ids.overlay} [data-pocitatko-source-card] { display: flex; flex-direction: column; min-width: 0; padding: 9px; border: 2px solid transparent; border-radius: 12px; background: #fffdf8; cursor: pointer; }
    #${ids.overlay} [data-pocitatko-source-card].selected { border-color: #a87900; box-shadow: 0 0 0 3px #f0c95755; }
    #${ids.overlay} [data-pocitatko-source-card] img { width: 100%; aspect-ratio: 1/1; border-radius: 8px; object-fit: contain; background: #e8e2d8; }
    #${ids.overlay} [data-pocitatko-source-card] strong { margin-top: 7px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #${ids.overlay} [data-pocitatko-source-card] small { color: #6d665d; }
    #${ids.overlay} [data-pocitatko-confirm] { position: sticky; bottom: 0; display: grid; grid-template-columns: 92px 1fr auto; align-items: center; gap: 12px; max-width: 900px; margin: 16px auto 0; padding: 10px; border: 1px solid #bfa34f; border-radius: 12px; background: #fff8d9; box-shadow: 0 6px 24px #0003; }
    #${ids.overlay} [data-pocitatko-confirm] img { width: 92px; height: 72px; border-radius: 7px; object-fit: contain; background: #e8e2d8; }
    #${ids.overlay} [data-pocitatko-boundary] { grid-column: 2 / -1; display: grid; gap: 4px; }
    #${ids.overlay} [data-pocitatko-counting-mode] { display: grid; gap: 4px; margin: 10px 0; }
    #${ids.overlay} [data-pocitatko-confirm] [data-pocitatko-counting-mode] { grid-column: 2 / -1; margin: 0; }
    #${ids.overlay} [data-pocitatko-reply-images] { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0; cursor: pointer; }
    #${ids.overlay} [data-pocitatko-reply-images] input { flex: 0 0 auto; width: 18px; height: 18px; margin: 1px 0 0; accent-color: #a87900; }
    #${ids.overlay} [data-pocitatko-confirm] [data-pocitatko-reply-images] { grid-column: 2 / -1; margin: 0; }
    #${ids.overlay} [data-pocitatko-boundary] select, #${ids.overlay} [data-pocitatko-counting-mode] select { max-width: 100%; padding: 7px; border: 1px solid #aaa093; border-radius: 7px; background: #fffdf8; color: inherit; font: inherit; }
    #${ids.overlay} [data-pocitatko-round] { display: grid; grid-template-columns: minmax(220px, .6fr) minmax(340px, 1.4fr); min-height: 100%; }
    #${ids.overlay} [data-pocitatko-prompt] { position: sticky; top: 0; align-self: start; padding: 14px; }
    #${ids.overlay} [data-pocitatko-prompt] > img { display: block; max-width: 100%; max-height: 56vh; margin: 10px auto; border-radius: 9px; object-fit: contain; background: #e8e2d8; }
    #${ids.overlay} [data-pocitatko-candidates] { padding: 14px; border-left: 1px solid #d7d0c5; }
    #${ids.overlay} [data-pocitatko-candidate] { margin: 0 0 14px; padding: 12px; border: 2px solid transparent; border-radius: 12px; background: #fffdf8; }
    #${ids.overlay} [data-pocitatko-candidate].suggested { border-color: #d0a51d; }
    #${ids.overlay} [data-pocitatko-candidate].tied { border-color: #bb6b16; border-style: dashed; box-shadow: 0 0 0 3px #bb6b1622; }
    #${ids.overlay} [data-pocitatko-candidate].winner { border-color: #23804b; box-shadow: 0 0 0 3px #23804b22; }
    #${ids.overlay} [data-pocitatko-candidate] header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; }
    #${ids.overlay} [data-pocitatko-candidate] header small, #${ids.overlay} [data-pocitatko-muted] { color: #6d665d; }
    #${ids.overlay} [data-pocitatko-candidate] img { display: block; max-width: 100%; max-height: 520px; margin: 10px auto; border-radius: 8px; object-fit: contain; background: #e8e2d8; }
    #${ids.overlay} [data-pocitatko-score] { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
    #${ids.overlay} [data-pocitatko-chip] { padding: 3px 8px; border-radius: 999px; background: #eee8dc; font-size: 12px; }
    #${ids.overlay} [data-pocitatko-candidate-controls] { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
    #${ids.overlay} [data-pocitatko-tie] { margin: 12px 0 0; padding: 11px 12px; border: 2px solid #bb6b16; border-radius: 9px; background: #fff0d3; color: #613200; font-weight: 700; }
    #${ids.overlay} [data-pocitatko-warning] { padding: 9px 10px; border-left: 4px solid #bb6b16; background: #fff0d3; color: #613200; }
    #${ids.overlay} details { margin-top: 8px; }
    #${ids.overlay} [data-pocitatko-unassigned] { padding: 8px 10px; border: 1px solid #c8bfae; border-radius: 8px; background: #fffdf8; }
    #${ids.overlay} [data-pocitatko-unassigned] > summary { cursor: pointer; font-weight: 700; }
    #${ids.overlay} [data-pocitatko-unassigned] > ul { margin: 8px 0 0; padding-left: 20px; }
    #${ids.overlay} [data-pocitatko-unassigned] li { margin: 8px 0; overflow-wrap: anywhere; }
    #${ids.overlay} [data-pocitatko-unassigned-links] { margin-top: 2px; color: #6d665d; font-size: 12px; }
    #${ids.overlay} [data-pocitatko-reactions] { margin: 7px 0 0; padding-left: 21px; }
    #${ids.overlay} [data-pocitatko-native-reactions] { margin: 7px 0 0; padding-left: 21px; }
    #${ids.overlay} [data-pocitatko-reactions] li { display: grid; grid-template-columns: 1fr auto; align-items: start; gap: 8px; margin: 5px 0; }
    #${ids.overlay} [data-pocitatko-reactions] li.excluded { opacity: .55; text-decoration: line-through; }
    #${ids.overlay} [data-pocitatko-reactions] button { padding: 3px 7px; font-size: 12px; text-decoration: none; }
    #${ids.overlay} a { color: #755800; }
    @media (max-width: 900px) {
      #${ids.overlay} { inset: 0; border-radius: 0; }
      #${ids.overlay} [data-pocitatko-body] { padding: 10px; }
      #${ids.overlay} [data-pocitatko-grid] { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      #${ids.overlay} [data-pocitatko-confirm] { grid-template-columns: 72px 1fr; }
      #${ids.overlay} [data-pocitatko-confirm] img { width: 72px; height: 62px; }
      #${ids.overlay} [data-pocitatko-boundary] { grid-column: 1 / -1; }
      #${ids.overlay} [data-pocitatko-confirm] [data-pocitatko-counting-mode] { grid-column: 1 / -1; }
      #${ids.overlay} [data-pocitatko-confirm] [data-pocitatko-reply-images] { grid-column: 1 / -1; }
      #${ids.overlay} [data-pocitatko-confirm] button { grid-column: 1 / -1; }
      #${ids.overlay} [data-pocitatko-round] { display: block; }
      #${ids.overlay} [data-pocitatko-prompt] { position: static; }
      #${ids.overlay} [data-pocitatko-prompt] > img { max-height: 34vh; }
      #${ids.overlay} [data-pocitatko-candidates] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 10px 0; border: 0; }
      #${ids.overlay} [data-pocitatko-candidates] > h3 { grid-column: 1 / -1; margin-bottom: 2px; }
      #${ids.overlay} [data-pocitatko-candidate] { min-width: 0; margin: 0; padding: 8px; }
      #${ids.overlay} [data-pocitatko-candidate] img { width: 100%; max-height: 32vh; }
      #${ids.overlay} [data-pocitatko-candidate] header small { font-size: 10px; }
      #${ids.overlay} [data-pocitatko-reactions] { padding-left: 16px; }
      #${ids.overlay} [data-pocitatko-reactions] li { display: flex; flex-direction: column; gap: 4px; }
      #${ids.overlay} [data-pocitatko-reactions] button { align-self: flex-start; }
    }
    @media (max-width: 600px) {
      #${ids.overlay} [data-pocitatko-header] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; padding: 8px 10px; }
      #${ids.overlay} [data-pocitatko-header] h2 { grid-column: 1 / -1; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 16px; }
      #${ids.overlay} [data-pocitatko-header] > span { grid-column: 1 / -1; font-size: 12px; }
      #${ids.overlay} [data-pocitatko-header] > button { width: 100%; min-width: 0; padding: 6px 7px; font-size: 12px; }
    }
  `;
    document.head.appendChild(style);
  }

  // src/main.js
  var activePlugin = clubPlugins.find((plugin) => {
    try {
      return plugin.matchesBoardUrl(new URL(location.href));
    } catch {
      return false;
    }
  });
  if (activePlugin) {
    const { openOverlay } = createOverlay({
      plugin: activePlugin,
      ids: IDS,
      version: VERSION,
      addStyles
    });
    installLauncherControls({ ids: IDS, version: VERSION, addStyles, openOverlay });
  }
})();
