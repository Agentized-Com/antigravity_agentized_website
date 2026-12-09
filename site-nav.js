// Site header, same behaviour as the homepage's: see-through over the dark page header, solid once you scroll past it,
// and a menu button on phones.
(function () {
    // The NEW badge next to "The Book" stops showing on February 1, 2027 (visitor's local time).
    if (new Date() >= new Date(2027, 1, 1)) document.querySelectorAll(".badge-new").forEach(function (b) { b.remove(); });
    var nav = document.querySelector("header.site-nav");
    if (!nav) return;
    var hero = nav.classList.contains("solid") ? null : document.querySelector(".page-hero, .intro");
    function onScroll() {
        var past = hero ? window.scrollY > hero.offsetHeight - nav.offsetHeight : window.scrollY > 40;
        nav.classList.toggle("scrolled", past);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    var toggle = nav.querySelector(".nav-toggle");
    toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.querySelector(".mobile-menu").addEventListener("click", function (e) {
        if (e.target.tagName === "A") nav.classList.remove("open");
    });

    // FAQ blocks become the homepage's accordion (pages with body.hp only). Answers stay in the page for search engines.
    if (document.body.classList.contains("hp")) {
        document.querySelectorAll(".faq-list").forEach(function (list) {
            list.classList.add("is-accordion");
            list.querySelectorAll(".faq-item").forEach(function (item, i) {
                var h = item.querySelector("h3");
                if (!h) return;
                var btn = document.createElement("button");
                btn.className = "faq-q"; btn.type = "button"; btn.setAttribute("aria-expanded", "false");
                btn.innerHTML = h.innerHTML + '<span class="plus" aria-hidden="true">+</span>';
                var ans = document.createElement("div"); ans.className = "faq-a";
                while (h.nextSibling) ans.appendChild(h.nextSibling);
                h.textContent = ""; h.style.margin = "0"; h.appendChild(btn);
                item.appendChild(ans);
                btn.addEventListener("click", function () {
                    var open = !item.classList.contains("open");
                    list.querySelectorAll(".faq-item.open").forEach(function (o) {
                        o.classList.remove("open"); o.querySelector(".faq-a").style.maxHeight = "0px";
                        o.querySelector(".faq-q").setAttribute("aria-expanded", "false");
                    });
                    if (open) { item.classList.add("open"); ans.style.maxHeight = ans.scrollHeight + "px"; btn.setAttribute("aria-expanded", "true"); }
                });
            });
        });
    }
})();
