// Site header, same behaviour as the homepage's: see-through over the dark page header, solid once you scroll past it,
// and a menu button on phones.
(function () {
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
})();
