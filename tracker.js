/*
 * Tracker automatique de RPs
 * Forumactif — Blank Theme
 */

(function () {
    "use strict";

    /* PERSONNALISATION */

    const config = {
        // Identifiants des forums de RP
        forums: [23, 24, 30],

        // Titre du tracker
        title: "Mes RPs",

        // Durée du cache en minutes
        cache: 5,

        // Conservation des dates en jours
        dateCache: 30
    };

    /* FIN DE LA PERSONNALISATION */

    const member = location.pathname.match(/^\/u(\d+)\/?$/);

    if (!member) return;

    const memberId = member[1];
    const root = location.origin;

    let prefix = null;

    const priority = {
        reply: 0,
        waiting: 1,
        unknown: 2
    };

    // Gestion du cache

    function readCache(key, duration) {
        if (!prefix) return null;

        try {
            const item = JSON.parse(
                localStorage.getItem(prefix + key)
            );

            if (!item) return null;

            return Date.now() - item.time < duration
                ? item.data
                : null;

        } catch (e) {
            return null;
        }
    }

    function saveCache(key, data) {
        if (!prefix) return;

        try {
            localStorage.setItem(
                prefix + key,
                JSON.stringify({
                    time: Date.now(),
                    data: data
                })
            );
        } catch (e) {
            // Le tracker reste utilisable sans cache.
        }
    }

    // Récupération des pages

    async function getPage(url) {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const response = await fetch(url, {
                    credentials: "same-origin"
                });

                if (!response.ok) {
                    throw new Error("HTTP " + response.status);
                }

                return new DOMParser().parseFromString(
                    await response.text(),
                    "text/html"
                );

            } catch (error) {
                if (attempt === 1) throw error;

                await new Promise(resolve =>
                    setTimeout(resolve, 600)
                );
            }
        }
    }

    // Conversion des dates Forumactif

    function parseDate(text) {
        if (!text) return 0;

        const months = [
            "jan", "fev", "mar", "avr",
            "mai", "juin", "juil", "aou",
            "sep", "oct", "nov", "dec"
        ];

        const value = text
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase();

        const match = value.match(
            /(\d{1,2})\s+([a-z]+)\.?\s+(\d{4})\s*-\s*(\d{1,2}):(\d{2})/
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
            return date.toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "long",
                year: "numeric"
            });
        }

        const day = date.toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        });

        const hours = String(date.getHours())
            .padStart(2, "0");

        const minutes = String(date.getMinutes())
            .padStart(2, "0");

        return day + " à " + hours + "h" + minutes;
    }

    // Recherche des sujets du personnage

    async function getTopics(searchUrl) {
        const topics = new Map();
        const visited = new Set();
        const queue = [searchUrl];

        while (queue.length) {
            const url = queue.shift();

            if (visited.has(url)) continue;

            visited.add(url);

            const page = await getPage(url);

            const rows = page.querySelectorAll(
                ".topicslist_row"
            );

            if (!rows.length && !page.querySelector("h1.page-title")) {
                throw new Error("Résultats de recherche inaccessibles");
            }

            rows.forEach(row => {

                const forum = row.querySelector(
                    '.topic-author a[href*="/f"]'
                );

                const title = row.querySelector(
                    "a.topictitle"
                );

                const lastpost = row.querySelector(
                    ".topicslist-lastpost"
                );

                if (!forum || !title) return;

                const forumMatch = forum.getAttribute("href")
                    .match(/\/f(\d+)/);

                if (!forumMatch) return;

                if (!config.forums.includes(
                    Number(forumMatch[1])
                )) return;

                const topicMatch = title.getAttribute("href")
                    .match(/\/t(\d+)/);

                if (!topicMatch) return;

                const id = topicMatch[1];

                if (topics.has(id)) return;

                let author = "Auteur inconnu";
                let authorId = null;
                let replyDate = "";

                if (lastpost) {
                    const authorLink = lastpost.querySelector(
                        'a[href*="/u"]'
                    );

                    if (authorLink) {
                        author = authorLink.textContent.trim();

                        const match = authorLink
                            .getAttribute("href")
                            .match(/\/u(\d+)/);

                        if (match) authorId = match[1];
                    }

                    const content = lastpost.cloneNode(true);
                    const separator = content.querySelector("br");

                    let dateText = "";

                    if (separator) {
                        let node = content.firstChild;

                        while (node && node !== separator) {
                            dateText += node.textContent || "";
                            node = node.nextSibling;
                        }
                    } else {
                        dateText = content.textContent;
                    }

                    dateText = dateText.trim();

                    replyDate = formatDate(
                        parseDate(dateText),
                        true
                    ) || dateText;
                }

                let status = "unknown";

                if (authorId) {
                    status = authorId === memberId
                        ? "waiting"
                        : "reply";
                }

                topics.set(id, {
                    id: id,
                    title: title.textContent.trim(),
                    url: root + "/t" + id + "-",
                    author: author,
                    replyDate: replyDate,
                    status: status,
                    opening: 0
                });
            });

            // Pagination de la recherche

            page.querySelectorAll(
                ".pagination a[href]"
            ).forEach(link => {

                const next = new URL(
                    link.getAttribute("href"),
                    url
                );

                next.hash = "";

                if (
                    next.origin === root &&
                    /^(\/sta\/|\/search(?:\/|$))/.test(next.pathname) &&
                    !visited.has(next.href) &&
                    !queue.includes(next.href)
                ) {
                    queue.push(next.href);
                }
            });
        }

        return [...topics.values()];
    }

    // Date d'ouverture des sujets

    async function getOpening(topic) {
        const key = "opening_" + topic.id;

        const cached = readCache(
            key,
            config.dateCache * 86400000
        );

        if (cached) {
            topic.opening = cached;
            return;
        }

        try {
            const page = await getPage(topic.url);

            const date = page.querySelector(
                ".post_row .post_date a"
            );

            if (!date) return;

            topic.opening = parseDate(
                date.textContent.trim()
            );

            if (topic.opening) {
                saveCache(key, topic.opening);
            }

        } catch (error) {
            console.warn(
                "[Tracker RP] Date indisponible :",
                topic.url
            );
        }
    }

    // Création des éléments HTML

    function element(tag, className, content) {
        const node = document.createElement(tag);

        if (className) node.className = className;

        if (content !== undefined) {
            node.textContent = content;
        }

        return node;
    }

    // Affichage des résultats

    function render(tracker, topics) {
        const list = tracker.querySelector(".rpt-list");
        const counter = tracker.querySelector(".rpt-counter");

        const sorted = [...topics].sort((a, b) => {
            return (
                priority[a.status] - priority[b.status]
            ) || (
                b.opening - a.opening
            );
        });

        const pending = sorted.filter(
            topic => topic.status === "reply"
        ).length;

        counter.textContent =
            sorted.length + " RP" +
            (sorted.length > 1 ? "s" : "") +
            " · " + pending + " à répondre";

        list.replaceChildren();

        if (!sorted.length) {
            list.textContent = "Aucun RP trouvé.";
            return;
        }

        sorted.forEach(topic => {

            const row = element(
                "article",
                "rpt-item rpt-" + topic.status
            );

            const info = element("div", "rpt-info");

            const title = element(
                "a",
                "rpt-title",
                topic.title
            );

            title.href = topic.url;

            const reply = element(
                "div",
                "rpt-lastreply"
            );

            const author = element(
                "span",
                "rpt-author",
                topic.author
            );

            reply.append(
                "Dernière réponse : ",
                author
            );

            if (topic.replyDate) {
                reply.append(", le " + topic.replyDate);
            }

            info.append(title, reply);

            const opening = element(
                "div",
                "rpt-opening"
            );

            opening.append(
                element("span", "", "Ouvert le :"),
                element(
                    "small",
                    "",
                    formatDate(topic.opening, false)
                        || "Date indisponible"
                )
            );

            row.append(info, opening);

            list.appendChild(row);
        });
    }

    // Chargement et actualisation

    async function load(tracker) {
        const message = tracker.querySelector(".rpt-loading");

        const key = "profile_" + memberId;

        const fresh = readCache(
            key,
            config.cache * 60000
        );

        if (fresh) {
            render(tracker, fresh);
            message.hidden = true;
            return;
        }

        const old = readCache(
            key,
            30 * 86400000
        );

        if (old) {
            render(tracker, old);
            message.textContent = "Actualisation...";
        }

        try {
            const search = document.querySelector("#alltopics");

            if (!search) {
                throw new Error("Lien de recherche absent");
            }

            const topics = await getTopics(search.href);

            topics.forEach(topic => {
                topic.opening = readCache(
                    "opening_" + topic.id,
                    config.dateCache * 86400000
                ) || 0;
            });

            render(tracker, topics);

            const missing = topics.filter(
                topic => !topic.opening
            );

            if (missing.length) {
                message.textContent =
                    "Récupération des dates d'ouverture...";
            }

            for (let i = 0; i < missing.length; i += 5) {
                await Promise.all(
                    missing.slice(i, i + 5).map(getOpening)
                );
            }

            render(tracker, topics);

            saveCache(key, topics);

            message.hidden = true;

        } catch (error) {
            message.textContent = old
                ? "Actualisation indisponible."
                : "Impossible de charger les RPs.";

            console.warn("[Tracker RP]", error);
        }
    }

    // Insertion dans le profil Blank Theme

    function init() {
        const profile = document.querySelector(
            "#wombat .user_profile"
        );

        if (!profile) return;

        if (document.querySelector("#rp-tracker")) return;

        const viewer = window._userdata
            ? Number(window._userdata.user_id)
            : 0;

        // Cache séparé pour chaque compte connecté.

        if (viewer > 0) {
            prefix = "rp_tracker_v1_" +
                viewer + "_" +
                config.forums.join("-") + "_";
        }

        const tracker = element("section", "rp-tracker");
        tracker.id = "rp-tracker";

        const header = element("div", "rpt-header");

        header.append(
            element("h2", "", config.title),
            element("span", "rpt-counter")
        );

        tracker.append(
            header,
            element(
                "p",
                "rpt-loading",
                "Chargement des RPs..."
            ),
            element("div", "rpt-list")
        );

        profile.insertAdjacentElement(
            "afterend",
            tracker
        );

        load(tracker);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();