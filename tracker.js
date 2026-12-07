/*
 * TRACKER AUTOMATIQUE DE RPS — V7
 * Forumactif / Blank Theme de Kim
 *
 * Fonctionne sans moteur de recherche.
 * Utilise la liste native des participants.
 */

(function () {
    "use strict";

    /* =====================================
       PERSONNALISATION
       ===================================== */

    const config = {

        // Identifiants des sous-forums de RP
        forums: [1, 2, 3],

        // Titre du tracker
        title: "Mes RPs",

        // Durée du cache en minutes
        cache: 15,

        // Vérification des participants en jours
        dateCache: 30,

        // Conservation des dates en jours
        openingCache: 90,

        // Sous-forums parcourus simultanément
        forumConcurrency: 4,

        // Nombre maximal de requêtes simultanées
        concurrency: 6,

        // Espacement des requêtes en millisecondes
        delay: 100,

        // Intervalle entre les sauvegardes
        saveInterval: 2000,

        // Intervalle entre les actualisations visuelles
        renderInterval: 400

    };

    /* FIN DE LA PERSONNALISATION */

    const member = location.pathname.match(
        /^\/u(\d+)\/?$/
    );

    if (!member) return;

    const memberId = member[1];
    const root = location.origin;
    const DAY = 86400000;

    const ids = [...new Set(
        config.forums.map(Number).filter(n => n > 0)
    )];

    let prefix = null;

    const priority = {
        reply: 0,
        waiting: 1,
        unknown: 2
    };

    const pause = ms => new Promise(
        resolve => setTimeout(resolve, ms)
    );

    /* =====================================
       GESTION DU CACHE
       ===================================== */

    function readIndex() {

        try {

            const raw = localStorage.getItem(
                prefix + "index"
            );

            const stored = raw ? JSON.parse(raw) : null;

            if (stored?.data?.entries) {
                return stored.data;
            }

        } catch (error) {

            console.warn(
                "[Tracker RP] Lecture du cache impossible.",
                error
            );

        }

        return {
            entries: {},
            completeAt: 0,
            lastAttempt: 0,
            errors: 0
        };
    }

    function saveIndex(index) {

        if (!prefix) return;

        try {

            localStorage.setItem(
                prefix + "index",
                JSON.stringify({
                    time: Date.now(),
                    data: index
                })
            );

        } catch (error) {

            console.warn(
                "[Tracker RP] Cache indisponible.",
                error
            );

        }
    }

    /* =====================================
       FILE GLOBALE DES REQUETES
       ===================================== */

    const requestQueue = [];

    let activeRequests = 0;
    let nextRequestAt = 0;
    let requestTimer = null;

    function pumpRequests() {

        if (requestTimer) return;

        if (
            !requestQueue.length ||
            activeRequests >= config.concurrency
        ) return;

        const wait = Math.max(
            0,
            nextRequestAt - Date.now()
        );

        if (wait > 0) {

            requestTimer = setTimeout(() => {

                requestTimer = null;
                pumpRequests();

            }, wait);

            return;
        }

        const job = requestQueue.shift();

        activeRequests++;

        nextRequestAt = Date.now() + config.delay;

        Promise.resolve()

            .then(job.task)

            .then(job.resolve, job.reject)

            .finally(() => {

                activeRequests--;
                pumpRequests();

            });

        pumpRequests();
    }

    function enqueueRequest(task, priority = false) {

        return new Promise((resolve, reject) => {

            const job = {
                task,
                resolve,
                reject
            };

            // Les listes des forums sont prioritaires.
            // Cela évite de bloquer leur exploration
            // derrière une longue liste de sujets.

            if (priority) {
                requestQueue.unshift(job);
            } else {
                requestQueue.push(job);
            }

            pumpRequests();

        });
    }

    /* =====================================
       RECUPERATION DES PAGES
       ===================================== */

    async function getPage(url, priority = false) {

        for (let attempt = 0; attempt < 2; attempt++) {

            try {

                return await enqueueRequest(
                    async () => {

                        const controller =
                            new AbortController();

                        const timeout = setTimeout(
                            () => controller.abort(),
                            20000
                        );

                        try {

                            const response = await fetch(
                                url,
                                {
                                    credentials: "same-origin",
                                    signal: controller.signal
                                }
                            );

                            if (!response.ok) {

                                throw Error(
                                    "HTTP " + response.status
                                );

                            }

                            const html = await response.text();

                            return new DOMParser()
                                .parseFromString(
                                    html,
                                    "text/html"
                                );

                        } finally {

                            clearTimeout(timeout);

                        }

                    },
                    priority
                );

            } catch (error) {

                if (attempt === 1) throw error;

                const limited = /429|503/.test(
                    error.message
                );

                if (limited) {

                    nextRequestAt = Math.max(
                        nextRequestAt,
                        Date.now() + 3000
                    );

                }

                await pause(limited ? 3000 : 700);

            }
        }
    }

    /* =====================================
       CONVERSION DES DATES
       ===================================== */

    function parseDate(text) {

        if (!text) return 0;

        const months = [
            "jan", "fev", "mar", "avr",
            "mai", "juin", "juil", "aou",
            "sep", "oct", "nov", "dec"
        ];

        const value = String(text)
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();

        // Aujourd'hui et hier

        const relative = value.match(
            /(aujourd['’]hui|hier)\s*(?:a|-)?\s*(\d{1,2})[:h](\d{2})/
        );

        if (relative) {

            const date = new Date();

            if (relative[1] === "hier") {
                date.setDate(date.getDate() - 1);
            }

            date.setHours(
                Number(relative[2]),
                Number(relative[3]),
                0,
                0
            );

            return date.getTime();
        }

        // Dates classiques

        const match = value.match(
            /(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})\s*(?:-|a)\s*(\d{1,2})[:h](\d{2})/
        );

        if (!match) return 0;

        const month = months.findIndex(
            name => match[2].startsWith(name)
        );

        if (month === -1) return 0;

        return new Date(
            Number(match[3]),
            month,
            Number(match[1]),
            Number(match[4]),
            Number(match[5])
        ).getTime();
    }

    function formatDate(timestamp, withTime) {

        if (!timestamp) return "";

        const date = new Date(timestamp);

        if (!withTime) {

            return date.toLocaleDateString(
                "fr-FR",
                {
                    day: "numeric",
                    month: "long",
                    year: "numeric"
                }
            );
        }

        const day = date.toLocaleDateString(
            "fr-FR",
            {
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            }
        );

        const hours = String(date.getHours())
            .padStart(2, "0");

        const minutes = String(date.getMinutes())
            .padStart(2, "0");

        return day + " à " + hours + "h" + minutes;
    }

    /* =====================================
       IDENTIFIANTS FORUMACTIF
       ===================================== */

    const userId = href => (

        String(href || "").match(
            /(?:^|\/)u(\d+)(?=$|[/?#])/i
        ) || []

    )[1] || null;

    const topicId = href => (

        String(href || "").match(
            /\/t(\d+)(?=-|p|\/|$)/i
        ) || []

    )[1] || null;

    const forumId = path => (

        path.match(
            /^\/f(\d+)(?:p\d+)?(?:-|\/|$)/i
        ) || []

    )[1] || null;

    /* =====================================
       EXTRACTION DES INFORMATIONS
       DEPUIS LA LISTE DES SUJETS
       ===================================== */

    function extractRow(row, fid) {

        const link = row.querySelector(
            "a.topictitle"
        );

        const id = topicId(
            link?.getAttribute("href")
        );

        if (!id) return null;

        const type = (
            row.querySelector(".topic-type")
                ?.textContent || ""
        ).toLowerCase();

        // Exclusion des annonces globales
        // et des sujets déplacés.

        if (/globale?|déplacé|deplace/.test(type)) {
            return null;
        }

        const last = row.querySelector(
            ".topicslist-lastpost"
        );

        const author = [

            ...(last?.querySelectorAll("a[href]") || [])

        ].find(a =>

            userId(a.getAttribute("href"))

        );

        const creator = [

            ...row.querySelectorAll(
                ".topic-author a[href]"
            )

        ].find(a =>

            userId(a.getAttribute("href"))

        );

        const authorId = userId(
            author?.getAttribute("href")
        );

        const creatorId = userId(
            creator?.getAttribute("href")
        );

        /* Date du dernier message */

        let dateText = last?.textContent.trim() || "";

        const br = last?.querySelector("br");

        if (br) {

            const range =
                row.ownerDocument.createRange();

            range.setStart(last, 0);
            range.setEndBefore(br);

            dateText = range.toString().trim();

        }

        const date = parseDate(dateText);

        /* Nombre de réponses */

        const stats = row.querySelector(
            ".topicslist-stats"
        )?.textContent || "";

        const replyMatch = stats.match(
            /(\d[\d\s\u00a0\u202f]*)\s*(?:réponse|reponse|message)/i
        );

        const replies = replyMatch

            ? Number(
                replyMatch[1].replace(/\s/g, "")
            )

            : null;

        /* Lien du dernier message */

        const lastLink = [

            ...(last?.querySelectorAll("a[href]") || [])

        ]

            .map(a => a.getAttribute("href"))

            .find(h => /#\d+/.test(h || "")) || "";

        return {

            id: id,

            forumId: fid,

            title: link.textContent.trim(),

            url: root + "/t" + id + "-",

            replies: replies,

            creatorId: creatorId,

            author: author?.textContent.trim() ||
                creator?.textContent.trim() ||
                "Auteur inconnu",

            authorId: authorId ||
                (replies === 0 ? creatorId : null),

            replyTimestamp: date,

            replyDate:
                formatDate(date, true) || dateText,

            signature: JSON.stringify([
                replies,
                lastLink,
                date || dateText,
                authorId
            ])

        };
    }

    /* =====================================
       RPS SANS REPONSE
       ===================================== */

    function canSkipTopic(item) {

        return Boolean(

            item.replies === 0 &&

            (item.creatorId || item.authorId) &&

            (
                !item.creatorId ||
                !item.authorId ||
                item.creatorId === item.authorId
            ) &&

            item.replyTimestamp

        );
    }

    /* =====================================
       RECUPERATION DES PARTICIPANTS
       ===================================== */

    async function inspectTopic(item, old) {

        const soleAuthor =
            item.creatorId || item.authorId;

        // Un RP sans réponse ne possède
        // qu'un seul participant.
        // Aucune requête supplémentaire
        // si les informations sont disponibles.

        if (canSkipTopic(item)) {

            return {

                ...item,

                participants: [soleAuthor],

                opening: item.replyTimestamp,

                openingChecked: Date.now(),

                checked: Date.now()

            };
        }

        const doc = await getPage(item.url);

        const list = doc.querySelector(
            ".poster-list"
        );

        let participants = [];

        if (list) {

            // Tous les participants, y compris
            // ceux masqués dans le menu déroulant.

            participants = [...new Set(

                [...list.querySelectorAll("a[href]")]

                    .map(a =>
                        userId(a.getAttribute("href"))
                    )

                    .filter(Boolean)

            )];

            const count = Number(

                list.querySelector(".poster-count")

                    ?.textContent.match(/\d+/)?.[0] || 0

            );

            if (
                !participants.length ||
                (count && participants.length < count)
            ) {

                throw Error(
                    "Liste incomplète : " + item.id
                );

            }

        } else if (
            item.replies === 0 &&
            soleAuthor
        ) {

            // Sujet sans réponse :
            // son créateur est son seul participant.

            participants = [soleAuthor];

        } else {

            throw Error(
                "Liste des participants absente : " +
                item.id
            );

        }

        /* Date d'ouverture */

        let opening = old?.opening || 0;

        let openingChecked =
            old?.openingChecked ||
            old?.checked ||
            0;

        const dateExpired =

            !opening ||

            Date.now() - openingChecked >
                config.openingCache * DAY;

        if (dateExpired) {

            const date =

                doc.querySelector(
                    ".post_row .post_date time"
                ) ||

                doc.querySelector(
                    ".post_row .post_date a"
                );

            const parsed = parseDate(
                date?.textContent.trim()
            );

            if (parsed) {

                opening = parsed;

                openingChecked = Date.now();

            }

        }

        return {

            ...item,

            participants: participants,

            opening: opening,

            openingChecked: openingChecked,

            checked: Date.now()

        };
    }

    /* =====================================
       PAGINATION DES SOUS-FORUMS
       ===================================== */

    function getOffset(url) {

        const parsed = new URL(url, root);

        return (

            parsed.pathname.match(
                /^\/f\d+p(\d+)/
            )?.[1] ||

            parsed.searchParams.get("start") ||

            "0"

        );
    }

    async function scanForum(fid, onTopic) {

        const queue = [
            root + "/f" + fid + "-"
        ];

        const seen = new Set();

        while (queue.length) {

            const url = queue.shift();

            const pageKey =
                fid + ":" + getOffset(url);

            if (seen.has(pageKey)) continue;

            seen.add(pageKey);

            // Priorité aux listes des sujets.

            const doc = await getPage(url, true);

            const rows = [

                ...doc.querySelectorAll(
                    ".topicslist_row"
                )

            ];

            if (

                !rows.length &&

                !doc.querySelector(
                    ".page-title, .navigation_chain"
                )

            ) {

                throw Error(
                    "Sous-forum inaccessible : " + fid
                );

            }

            // Analyse immédiate des sujets découverts.

            for (const row of rows) {

                const item = extractRow(row, fid);

                if (item) onTopic(item);

            }

            // Recherche des autres pages.

            for (const a of doc.querySelectorAll(
                ".pagination a[href]"
            )) {

                const next = new URL(
                    a.getAttribute("href"),
                    url
                );

                next.hash = "";

                if (

                    next.origin === root &&

                    forumId(next.pathname) === String(fid) &&

                    !queue.includes(next.href)

                ) {

                    const nextKey =
                        fid + ":" + getOffset(next.href);

                    if (!seen.has(nextKey)) {

                        queue.push(next.href);

                    }

                }

            }

        }
    }

    /* =====================================
       FILTRAGE PAR PERSONNAGE
       ===================================== */

    function forMember(entries) {

        return Object.values(entries)

            .filter(topic =>

                ids.includes(Number(topic.forumId)) &&

                topic.participants?.includes(memberId)

            )

            .map(topic => ({

                ...topic,

                status: !topic.authorId

                    ? "unknown"

                    : topic.authorId === memberId

                        ? "waiting"

                        : "reply"

            }));
    }

    /* =====================================
       CHARGEMENT PRINCIPAL
       ===================================== */

    async function load(tracker) {

        const message = tracker.querySelector(
            ".rpt-loading"
        );

        const index = readIndex();

        const entries = index.entries;

        let errors = 0;
        let forumsDone = 0;
        let topicsDone = 0;
        let topicsTotal = 0;
        let reused = 0;
        let requestsSaved = 0;

        let saveTimer = null;
        let renderTimer = null;

        const start = performance.now();

        const discovered = new Set();
        const successful = new Set();
        const scheduled = new Set();

        const pending = [];

        /* Affichage immédiat du cache */

        function show() {

            render(
                tracker,
                forMember(entries)
            );

        }

        show();

        /* Sauvegardes espacées */

        function persist(force = false) {

            if (force) {

                clearTimeout(saveTimer);

                saveTimer = null;

                saveIndex(index);

                return;
            }

            if (saveTimer) return;

            saveTimer = setTimeout(() => {

                saveTimer = null;

                saveIndex(index);

            }, config.saveInterval);

        }

        /* Sauvegarde en quittant la page */

        window.addEventListener(
            "pagehide",
            () => persist(true),
            { once: true }
        );

        /* Actualisations visuelles espacées */

        function refresh(force = false) {

            if (force) {

                clearTimeout(renderTimer);

                renderTimer = null;

                show();

                return;
            }

            if (renderTimer) return;

            renderTimer = setTimeout(() => {

                renderTimer = null;

                show();

            }, config.renderInterval);

        }

        /* Cache récent */

        const lastUpdate =

            index.lastAttempt ||

            index.completeAt ||

            0;

        if (

            lastUpdate &&

            Date.now() - lastUpdate <
                config.cache * 60000

        ) {

            if (index.errors) {

                message.textContent =
                    "Dernière actualisation partielle. " +
                    "Nouvelle vérification après expiration " +
                    "du cache.";

            } else {

                message.hidden = true;

            }

            return;
        }

        /* Progression */

        function progress() {

            message.textContent =

                "Actualisation : " +

                forumsDone + "/" + ids.length +

                " forums · " +

                topicsDone + "/" + topicsTotal +

                " sujets analysés…";

        }

        /* Traitement des sujets découverts */

        function processTopic(item) {

            discovered.add(item.id);

            if (scheduled.has(item.id)) return;

            scheduled.add(item.id);

            const old = entries[item.id];

            const unchanged =

                old &&

                old.signature === item.signature &&

                Array.isArray(old.participants) &&

                old.participants.length > 0 &&

                Date.now() - old.checked <
                    config.dateCache * DAY;

            const openingFresh =

                old?.opening &&

                Date.now() - (
                    old.openingChecked ||
                    old.checked ||
                    0
                ) < config.openingCache * DAY;

            // Sujet inchangé : utilisation du cache.

            if (unchanged && openingFresh) {

                entries[item.id] = {

                    ...old,

                    ...item

                };

                reused++;

                persist();
                refresh();

                return;
            }

            // Sujet nouveau ou modifié.

            topicsTotal++;

            const job = (async () => {

                try {

                    if (canSkipTopic(item)) {

                        requestsSaved++;

                    }

                    entries[item.id] =

                        await inspectTopic(item, old);

                } catch (error) {

                    errors++;

                    // Conservation des anciennes données
                    // en cas d'erreur temporaire.

                    console.warn(
                        "[Tracker RP]",
                        error
                    );

                } finally {

                    topicsDone++;

                    progress();
                    persist();
                    refresh();

                }

            })();

            pending.push(job);

        }

        /* Parcours parallèle des forums */

        let forumCursor = 0;

        async function forumWorker() {

            while (forumCursor < ids.length) {

                const fid = ids[forumCursor++];

                try {

                    await scanForum(
                        fid,
                        processTopic
                    );

                    successful.add(fid);

                } catch (error) {

                    errors++;

                    console.warn(
                        "[Tracker RP]",
                        error
                    );

                } finally {

                    forumsDone++;

                    progress();

                }

            }
        }

        const workerCount = Math.min(

            config.forumConcurrency,

            ids.length

        );

        await Promise.all(

            Array.from(

                { length: workerCount },

                () => forumWorker()

            )

        );

        /* Attente des dernières analyses */

        await Promise.all(pending);

        /* Suppression des sujets disparus */

        for (const [id, old] of Object.entries(entries)) {

            if (

                successful.has(Number(old.forumId)) &&

                !discovered.has(id)

            ) {

                delete entries[id];

            }

        }

        /* Validation du cache */

        index.lastAttempt = Date.now();

        index.errors = errors;

        if (!errors) {

            index.completeAt = Date.now();

        }

        persist(true);
        refresh(true);

        message.hidden = !errors;

        if (errors) {

            message.textContent =

                "Actualisation partielle : " +

                errors +

                " erreur(s). Les résultats peuvent " +

                "être incomplets.";

        }

        const duration = (

            (performance.now() - start) / 1000

        ).toFixed(1);

        console.info("[Tracker RP] Bilan V7", {

            forums: successful.size,

            sujets: discovered.size,

            analyses: topicsDone,

            cacheReutilise: reused,

            requetesEvitees: requestsSaved,

            erreurs: errors,

            duree: duration + " secondes"

        });

    }

    /* =====================================
       AFFICHAGE DES RPS
       ===================================== */

    function render(container, topics) {

        const list = container.querySelector(
            ".rpt-list"
        );

        const counter = container.querySelector(
            ".rpt-counter"
        );

        const results = [...topics].sort(

            (a, b) =>

                priority[a.status] -

                priority[b.status] ||

                (b.opening || 0) -

                (a.opening || 0)

        );

        const toReply = results.filter(

            topic => topic.status === "reply"

        ).length;

        counter.textContent =

            results.length + " RPs · " +

            toReply + " à répondre";

        const fragment =
            document.createDocumentFragment();

        if (!results.length) {

            list.textContent = "Aucun RP trouvé.";

            return;
        }

        results.forEach(topic => {

            const item =
                document.createElement("article");

            item.className =

                "rpt-item rpt-status-" +

                topic.status;

            /* Indicateur de statut */

            const marker =
                document.createElement("span");

            marker.className =

                "rpt-marker rpt-" +

                topic.status;

            marker.title =

                topic.status === "waiting"

                    ? "En attente de réponse"

                    : topic.status === "reply"

                        ? "À répondre"

                        : "Statut inconnu";

            /* Informations du sujet */

            const info =
                document.createElement("div");

            info.className = "rpt-info";

            const link =
                document.createElement("a");

            link.className = "rpt-title";

            link.href = topic.url;

            link.textContent = topic.title;

            /* Dernier auteur */

            const author =
                document.createElement("div");

            author.className = "rpt-author";

            const authorName =
                document.createElement("span");

            authorName.className =

                "rpt-author-name rpt-author-" +

                topic.status;

            authorName.textContent = topic.author;

            author.append(

                "Dernière réponse : ",

                authorName

            );

            if (topic.replyDate) {

                author.append(

                    ", le " + topic.replyDate

                );

            }

            info.append(link, author);

            /* Date d'ouverture */

            const openingDate =
                document.createElement("div");

            openingDate.className = "rpt-opening";

            const openingLabel =
                document.createElement("span");

            openingLabel.className =
                "rpt-opening-label";

            openingLabel.textContent = "Ouvert le :";

            const date =
                document.createElement("small");

            date.textContent =

                formatDate(topic.opening, false) ||

                "Date indisponible";

            openingDate.append(

                openingLabel,

                date

            );

            item.append(

                marker,

                info,

                openingDate

            );

            fragment.appendChild(item);

        });

        list.replaceChildren(fragment);

    }

    /* =====================================
       INSERTION DANS LE PROFIL SIMPLE
       BLANK THEME
       ===================================== */

    function createTracker() {

        const profile = document.querySelector(
            "#wombat .user_profile"
        );

        if (!profile) return;

        if (document.querySelector("#rp-tracker")) {
            return;
        }

        const container =
            document.createElement("section");

        container.id = "rp-tracker";

        container.innerHTML = `

            <div class="rpt-header">

                <h2></h2>

                <span class="rpt-counter"></span>

            </div>

            <p class="rpt-loading">
                Chargement des RPs...
            </p>

            <div class="rpt-list"></div>

        `;

        container.querySelector("h2")
            .textContent = config.title;

        profile.insertAdjacentElement(

            "afterend",

            container

        );

        load(container).catch(error => {

            const message = container.querySelector(
                ".rpt-loading"
            );

            message.hidden = false;

            message.textContent =
                "Actualisation impossible.";

            console.warn(

                "[Tracker RP]",

                error

            );

        });

    }

    /* =====================================
       INITIALISATION
       ===================================== */

    function init() {

        const viewer = Number(
            window._userdata?.user_id
        );

        // Le tracker est réservé
        // aux membres connectés.

        if (!(viewer > 0)) return;

        if (!ids.length) return;

        // Cache commun aux profils consultés,
        // mais isolé par compte connecté.

        prefix =

            "rp_tracker_v7_" +

            viewer + "_" +

            ids.join("-") + "_";

        createTracker();

    }

    if (document.readyState === "loading") {

        document.addEventListener(

            "DOMContentLoaded",

            init

        );

    } else {

        init();

    }

})();
