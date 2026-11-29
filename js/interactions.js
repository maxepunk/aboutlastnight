/**
 * interactions.js - Interactive behaviors for About Last Night landing page
 *
 * Contains: Accordions, sticky header, parallax, scroll effects, animations,
 *           analytics events (section reach, button taps, FAQ opens)
 * Dependencies: None (vanilla JavaScript)
 * Accessibility: WCAG AA compliant with keyboard navigation
 */

// ═══════════════════════════════════════════════════════
// SMOOTH SCROLLING
// ═══════════════════════════════════════════════════════

// In-page links (#book, #faq) land with their target just below the booking
// bar. Two things make that less simple than scrollIntoView():
//   1. Once the bar pins to the top of the screen it covers whatever is
//      under it.
//   2. When the bar pins it leaves the page flow, so everything below it
//      moves up by the bar's height (99px on desktop, about 190px on phones).

const ANCHOR_GAP = 16;   // space between the pinned bar and a link's target
let anchorSettleTimer = null;

// Scroll position that puts the target just below the booking bar
function anchorScrollTop(target) {
    const bar = document.getElementById('booking-bar');
    const hero = document.querySelector('.hero');
    let top = window.pageYOffset + target.getBoundingClientRect().top;
    let barHeight = 0;

    if (bar && hero) {
        const pinnedNow = bar.classList.contains('sticky');
        const pinsBelow = hero.offsetTop + hero.offsetHeight;
        const height = bar.offsetHeight;
        const pinnedThere = top > pinsBelow + height + ANCHOR_GAP;

        if (pinnedThere) {
            barHeight = height;                  // the bar will cover the top of the screen
            if (!pinnedNow) top -= height;       // and will have left the page flow
        } else if (pinnedNow) {
            top += height;                       // the bar drops back into the page flow
        }
    }

    return Math.max(0, top - barHeight - ANCHOR_GAP);
}

function cancelAnchorSettle() {
    clearInterval(anchorSettleTimer);
    anchorSettleTimer = null;
}

// Images that load during the scroll can move the target. Once the page has
// stopped moving, check the landing and correct it. A visitor who scrolls or
// taps in the meantime keeps control: the correction is dropped.
function settleOnAnchor(target) {
    cancelAnchorSettle();

    let lastY = window.pageYOffset;
    let stillFor = 0;
    let waited = 0;

    anchorSettleTimer = setInterval(() => {
        const y = window.pageYOffset;
        waited += 100;
        stillFor = (y === lastY) ? stillFor + 100 : 0;
        lastY = y;

        if (stillFor >= 200 || waited >= 4000) {
            cancelAnchorSettle();
            const top = anchorScrollTop(target);
            if (Math.abs(top - y) > 8) {
                window.scrollTo({ top: top, behavior: 'smooth' });
            }
        }
    }, 100);

    ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach(type => {
        window.addEventListener(type, cancelAnchorSettle, { passive: true, once: true });
    });
}

function scrollToAnchor(target, behavior) {
    window.scrollTo({ top: anchorScrollTop(target), behavior: behavior });
    settleOnAnchor(target);
}

// Called by the booking widget scroll guard in index.html when the widget
// asks the page to bring it into view (a date change, the next booking step).
function scrollToBookingWidget() {
    const target = document.getElementById('book');
    if (target) {
        scrollToAnchor(target, 'smooth');
    }
}

function findAnchorTarget(hash) {
    if (!hash || hash.length < 2) return null;
    try {
        return document.querySelector(hash);
    } catch (e) {
        return null;   // not a valid selector
    }
}

function initSmoothScrolling() {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const target = findAnchorTarget(this.getAttribute('href'));
            if (target) {
                scrollToAnchor(target, 'smooth');
            }
        });
    });

    // Arriving on a link that ends in #book (or #faq): the browser jumps to
    // the target by itself, then the booking bar pins on top of it.
    const arrivalTarget = findAnchorTarget(window.location.hash);
    if (arrivalTarget) {
        window.addEventListener('load', () => scrollToAnchor(arrivalTarget, 'auto'));
    }
}

// ═══════════════════════════════════════════════════════
// PARALLAX EFFECT
// ═══════════════════════════════════════════════════════

function setupParallax() {
    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
        return; // Respect user preference
    }

    const parallaxElements = document.querySelectorAll('.hero-bg-image');
    if (!parallaxElements.length) return;

    let lastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    let ticking = false;
    const speed = 0.5;

    function update() {
        parallaxElements.forEach(element => {
            element.style.transform = `translateY(${lastY * speed}px)`;
        });
        ticking = false;
    }

    function onScroll() {
        lastY = window.pageYOffset || document.documentElement.scrollTop || 0;
        if (!ticking) {
            window.requestAnimationFrame(update);
            ticking = true;
        }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    // Initial position
    update();
}

// ═══════════════════════════════════════════════════════
// HOVER EFFECTS - Evidence Items
// ═══════════════════════════════════════════════════════

function initEvidenceHoverEffects() {
    document.querySelectorAll('.evidence-item').forEach(item => {
        item.addEventListener('mouseenter', function() {
            this.style.animation = 'policeLights 1s infinite';
        });
        item.addEventListener('mouseleave', function() {
            this.style.animation = '';
        });
    });
}

// ═══════════════════════════════════════════════════════
// INTELLIGENT ANIMATION CONTROL
// ═══════════════════════════════════════════════════════

function setupIntelligentAnimations() {
    const scanline = document.querySelector('.scanline');
    const scanline2 = document.querySelector('.scanline-secondary');
    const heroTitle = document.querySelector('h1');
    const heroSection = document.querySelector('.hero');

    let scrollTimer = null;
    let isScrolling = false;

    // Pause scanline while scrolling for better readability
    window.addEventListener('scroll', function() {
        if (!isScrolling) {
            isScrolling = true;
            if (scanline) scanline.style.animationPlayState = 'paused';
            if (scanline2) scanline2.style.animationPlayState = 'paused';
        }

        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(function() {
            isScrolling = false;
            if (scanline) scanline.style.animationPlayState = 'running';
            if (scanline2) scanline2.style.animationPlayState = 'running';
        }, 500);
    }, { passive: true });

    // Reduce animation intensity when user is reading (no mouse movement)
    let mouseTimer;
    let reduceAnimations = false;

    function handleMouseMove() {
        if (reduceAnimations) {
            reduceAnimations = false;
            if (scanline) scanline.style.opacity = '1';
            if (heroTitle) heroTitle.style.animationDuration = '15s';
        }

        clearTimeout(mouseTimer);
        mouseTimer = setTimeout(function() {
            reduceAnimations = true;
            if (scanline) scanline.style.opacity = '0.3';
            if (heroTitle) heroTitle.style.animationDuration = '30s';
        }, 10000); // After 10 seconds of no movement
    }

    document.addEventListener('mousemove', handleMouseMove);
    handleMouseMove(); // Initialize

    // Fast scan when hovering hero section
    if (heroSection && scanline) {
        heroSection.addEventListener('mouseenter', function() {
            scanline.style.animationDuration = '3s';
            if (scanline2) scanline2.style.animationDuration = '4s';
        });
        heroSection.addEventListener('mouseleave', function() {
            scanline.style.animationDuration = '30s';
            if (scanline2) scanline2.style.animationDuration = '45s';
        });
    }
}

// ═══════════════════════════════════════════════════════
// SCROLL REVEAL ANIMATIONS
// ═══════════════════════════════════════════════════════

function initScrollReveal() {
    const observerOptions = {
        threshold: 0.1,
        rootMargin: '0px 0px -100px 0px'
    };

    const observer = new IntersectionObserver(function(entries) {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.style.opacity = '1';
                entry.target.style.transform = 'translateX(0)';
                if (entry.target.classList.contains('fade-in-section')) {
                    entry.target.style.transform = 'translateY(0)';
                }
            }
        });
    }, observerOptions);

    // Memory blocks
    document.querySelectorAll('.memory-block').forEach(block => {
        block.style.opacity = '0';
        block.style.transform = 'translateX(-50px)';
        block.style.transition = 'all 0.8s ease-out';
        observer.observe(block);
    });

    // Testimonials (player feedback + press quotes) — same slide-from-left
    // animation as memory blocks. The observer's intersect callback already
    // sets transform: translateX(0), which is the correct end state for
    // both .memory-block and .testimonial.
    document.querySelectorAll('.testimonial').forEach(testimonial => {
        testimonial.style.opacity = '0';
        testimonial.style.transform = 'translateX(-50px)';
        testimonial.style.transition = 'all 0.8s ease-out';
        observer.observe(testimonial);
    });

    // Personnel files (Creator profile cards) — slide in from left like
    // memory blocks. Visually they're case-file-style cards similar to
    // memory blocks, so the same animation creates a satisfying staggered
    // reveal as the user scrolls through the WHO WE ARE section.
    document.querySelectorAll('.personnel-file').forEach(file => {
        file.style.opacity = '0';
        file.style.transform = 'translateX(-50px)';
        file.style.transition = 'all 0.8s ease-out';
        observer.observe(file);
    });

    // Fade-in sections
    document.querySelectorAll('.fade-in-section').forEach(section => {
        section.style.opacity = '0';
        section.style.transform = 'translateY(30px)';
        section.style.transition = 'all 1s ease-out';
        observer.observe(section);
    });
}

// ═══════════════════════════════════════════════════════
// PROGRESSIVE DISCLOSURE ACCORDIONS
// ═══════════════════════════════════════════════════════

function initAccordions() {
    // Helper function to close all accordions in a container
    function closeOtherAccordions(container, currentTrigger) {
        container.querySelectorAll('.accordion-trigger, .process-step, .evidence-item, .personnel-file, .faq-item').forEach(item => {
            if (item !== currentTrigger) {
                item.classList.remove('expanded');
                item.setAttribute('aria-expanded', 'false');
            }
        });
    }

    // Generic accordion toggle function
    function toggleAccordion(trigger, container) {
        const isExpanded = trigger.classList.contains('expanded');

        // Close other accordions in the same container
        closeOtherAccordions(container, trigger);

        // Toggle current accordion
        if (!isExpanded) {
            trigger.classList.add('expanded');
            trigger.setAttribute('aria-expanded', 'true');
            if (trigger.classList.contains('faq-item')) {
                trackFaqOpen(trigger);
            }
        } else {
            trigger.classList.remove('expanded');
            trigger.setAttribute('aria-expanded', 'false');
        }
    }

    // Process Steps Accordions
    const processSteps = document.querySelectorAll('.process-step');
    processSteps.forEach((step, index) => {
        // Add accordion classes and attributes
        step.classList.add('accordion-trigger');
        step.setAttribute('aria-expanded', 'false');
        step.setAttribute('aria-controls', `process-content-${index}`);
        step.setAttribute('tabindex', '0');
        step.setAttribute('role', 'button');

        // Wrap content in accordion-content div
        const title = step.querySelector('h3');
        const content = step.querySelector('p');
        if (content) {
            const contentWrapper = document.createElement('div');
            contentWrapper.className = 'process-content accordion-content';
            contentWrapper.id = `process-content-${index}`;
            contentWrapper.setAttribute('role', 'region');
            contentWrapper.setAttribute('aria-labelledby', title ? title.id : '');
            content.parentNode.insertBefore(contentWrapper, content);
            contentWrapper.appendChild(content);
        }

        // Add click handler
        step.addEventListener('click', (e) => {
            e.preventDefault();
            toggleAccordion(step, step.parentElement);
        });

        // Add keyboard handler
        step.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleAccordion(step, step.parentElement);
            }
        });
    });

    // Evidence Section Accordions
    const evidenceItems = document.querySelectorAll('.evidence-item');
    evidenceItems.forEach((item, index) => {
        item.classList.add('accordion-trigger');
        item.setAttribute('aria-expanded', 'false');
        item.setAttribute('aria-controls', `evidence-content-${index}`);
        item.setAttribute('tabindex', '0');
        item.setAttribute('role', 'button');

        const title = item.querySelector('h3');
        const content = item.querySelector('p');
        if (content) {
            const contentWrapper = document.createElement('div');
            contentWrapper.className = 'evidence-content accordion-content';
            contentWrapper.id = `evidence-content-${index}`;
            contentWrapper.setAttribute('role', 'region');
            content.parentNode.insertBefore(contentWrapper, content);
            contentWrapper.appendChild(content);
        }

        item.addEventListener('click', (e) => {
            e.preventDefault();
            toggleAccordion(item, item.parentElement);
        });

        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleAccordion(item, item.parentElement);
            }
        });
    });

    // Creator Profiles Accordions
    const creatorProfiles = document.querySelectorAll('.personnel-file');
    creatorProfiles.forEach((profile, index) => {
        profile.classList.add('accordion-trigger');
        profile.setAttribute('aria-expanded', 'false');
        profile.setAttribute('aria-controls', `creator-content-${index}`);
        profile.setAttribute('tabindex', '0');
        profile.setAttribute('role', 'button');

        const credentials = profile.querySelector('.credentials');
        if (credentials) {
            credentials.id = `creator-content-${index}`;
            credentials.setAttribute('role', 'region');
        }

        profile.addEventListener('click', (e) => {
            e.preventDefault();
            toggleAccordion(profile, profile.parentElement);
        });

        profile.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleAccordion(profile, profile.parentElement);
            }
        });
    });

    // FAQ Accordions
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach((item, index) => {
        item.classList.add('accordion-trigger');
        item.setAttribute('aria-expanded', 'false');
        item.setAttribute('aria-controls', `faq-content-${index}`);
        item.setAttribute('tabindex', '0');
        item.setAttribute('role', 'button');

        const question = item.querySelector('.faq-question');
        const answer = item.querySelector('.faq-answer');

        // Do NOT add accordion-trigger to question element to avoid duplicate indicators

        if (answer) {
            answer.id = `faq-content-${index}`;
            answer.setAttribute('role', 'region');
        }

        item.addEventListener('click', (e) => {
            // Allow links inside FAQ answers to work normally
            if (e.target.closest('a')) {
                return;
            }
            e.preventDefault();
            toggleAccordion(item, item.parentElement);
        });

        item.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleAccordion(item, item.parentElement);
            }
        });
    });
}

// ═══════════════════════════════════════════════════════
// STICKY HEADER
// ═══════════════════════════════════════════════════════

function initStickyHeader() {
    const bookingBar = document.getElementById('booking-bar');
    const heroSection = document.querySelector('.hero');

    if (!bookingBar || !heroSection) return;

    let lastScrollTop = 0;
    let isSticky = false;
    let scrollTimer = null;

    // Debounce function for scroll performance
    function debounce(func, wait) {
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(scrollTimer);
                func(...args);
            };
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(later, wait);
        };
    }

    // Handle scroll event
    function handleScroll() {
        const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
        const heroBottom = heroSection.offsetTop + heroSection.offsetHeight;

        if (scrollTop > heroBottom && !isSticky) {
            bookingBar.classList.add('sticky');
            isSticky = true;
        } else if (scrollTop <= heroBottom && isSticky) {
            bookingBar.classList.remove('sticky');
            isSticky = false;
        }

        lastScrollTop = scrollTop;
    }

    // Attach debounced scroll listener (16ms for 60fps)
    window.addEventListener('scroll', debounce(handleScroll, 16));
}

// ═══════════════════════════════════════════════════════
// ANALYTICS EVENTS (Google Analytics 4)
// ═══════════════════════════════════════════════════════
//
// Sends these events through the gtag snippet in the page <head>:
//   reach_NN_<name>  a section stayed in view for about a second
//                    (landing page only; once per page load)
//   cta_click        a booking, FAQ or how-to-play link was tapped
//   email_click      an email (mailto) link was tapped
//   faq_open         an FAQ item was opened
//
// Section names come from the page itself: each top-level <section>'s id
// (or its first class), numbered in page order. Adding, removing or
// reordering sections in index.html needs no change here.
//
// On localhost and file: nothing is sent to Google Analytics. Each event
// is written to the browser console (console.debug) instead.

const ANALYTICS_EVENT_NAME_MAX = 40;   // GA4 limit on event name length
const ANALYTICS_PARAM_MAX = 100;       // GA4 limit on parameter value length
const SECTION_DWELL_MS = 1000;         // time in view before a section counts
const BOOKING_WIDGET_SELECTOR = '#otcContainer';

function isLocalPreview() {
    const host = window.location.hostname;
    return window.location.protocol === 'file:' ||
        host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function trackEvent(name, params) {
    const eventParams = params || {};

    if (isLocalPreview()) {
        console.debug('[analytics]', name, eventParams);
        return;
    }

    // Analytics must never break the page: no gtag, no event, no error.
    if (typeof window.gtag !== 'function') return;
    try {
        window.gtag('event', name, eventParams);
    } catch (e) {
        // Ignore
    }
}

// "why-we-made-this" -> "why_we_made_this"
function analyticsSlug(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}

function analyticsText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, ANALYTICS_PARAM_MAX);
}

function sectionSlug(element) {
    if (element.matches(BOOKING_WIDGET_SELECTOR)) return 'booking_widget';
    return analyticsSlug(element.id || element.classList[0] || element.tagName);
}

// "reach_04_what_exactly_is_about_last": numbered so the GA4 Events report
// sorts in page order, shortened at a word break to fit GA4's name limit.
function reachEventName(position, slug) {
    const prefix = 'reach_' + String(position).padStart(2, '0') + '_';
    const room = ANALYTICS_EVENT_NAME_MAX - prefix.length;
    let name = slug;
    if (name.length > room) {
        const cutMidWord = slug.charAt(room) !== '_';
        name = name.slice(0, room);
        if (cutMidWord && name.lastIndexOf('_') > 0) {
            name = name.slice(0, name.lastIndexOf('_'));
        }
        name = name.replace(/_+$/, '');
    }
    return prefix + name;
}

// Which part of the page a tapped link sits in
function analyticsLocation(element) {
    if (element.closest('#booking-bar, header')) return 'header';
    if (element.closest('footer')) return 'footer';

    let section = element.closest('section');
    while (section && section.parentElement && section.parentElement.closest('section')) {
        section = section.parentElement.closest('section');
    }
    return section ? sectionSlug(section) : 'page';
}

function trackFaqOpen(faqItem) {
    const question = faqItem.querySelector('.faq-question');
    trackEvent('faq_open', {
        question: analyticsText(question ? question.textContent : '')
    });
}

// Section reach: where on the landing page visitors stop.
function initSectionReachTracking() {
    if (!('IntersectionObserver' in window)) return;

    // Landing page only, so the numbered names always mean the same sections
    if (!/(^|\/)(index\.html)?$/.test(window.location.pathname)) return;

    // Top-level sections, the booking widget and the footer, in page order
    const pending = new Map();
    let position = 0;
    document.querySelectorAll('section, footer, ' + BOOKING_WIDGET_SELECTOR).forEach(element => {
        const isWidget = element.matches(BOOKING_WIDGET_SELECTOR);
        const isNested = element.parentElement && element.parentElement.closest('section, footer');
        if (!isWidget && isNested) return;

        position += 1;
        pending.set(element, {
            name: reachEventName(position, sectionSlug(element)),
            inView: false,
            timer: null
        });
    });
    if (!pending.size) return;

    function stopDwell(item) {
        clearTimeout(item.timer);
        item.timer = null;
    }

    // A section counts once it has stayed in view for SECTION_DWELL_MS.
    // Jumping past it (a "Join the Party" link scrolls through every
    // section on the way down) does not count.
    function startDwell(element, item) {
        if (item.timer || document.hidden) return;
        item.timer = setTimeout(() => {
            item.timer = null;
            if (!item.inView || document.hidden) return;
            trackEvent(item.name);
            observer.unobserve(element);
            pending.delete(element);
        }, SECTION_DWELL_MS);
    }

    // Its own observer: the scroll-reveal observer is tuned for animation.
    // "In view" means at least half of the section is on screen, or, for a
    // section taller than the screen, it fills at least half the screen.
    const thresholds = [];
    for (let i = 0; i <= 100; i++) thresholds.push(i / 100);

    const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            const item = pending.get(entry.target);
            if (!item) return;

            const screenHeight = entry.rootBounds ? entry.rootBounds.height : window.innerHeight;
            item.inView = entry.isIntersecting && (
                entry.intersectionRatio >= 0.5 ||
                entry.intersectionRect.height >= screenHeight * 0.5
            );

            if (item.inView) {
                startDwell(entry.target, item);
            } else {
                stopDwell(item);
            }
        });
    }, { threshold: thresholds });

    pending.forEach((item, element) => observer.observe(element));

    // Time in a background tab is not time in view
    document.addEventListener('visibilitychange', () => {
        pending.forEach((item, element) => {
            if (document.hidden) {
                stopDwell(item);
            } else if (item.inView) {
                startDwell(element, item);
            }
        });
    });
}

// Link taps: one listener for the whole page
function initClickTracking() {
    document.addEventListener('click', function(e) {
        const link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!link) return;

        const href = link.getAttribute('href').trim();

        if (/^mailto:/i.test(href)) {
            trackEvent('email_click', { location: analyticsLocation(link) });
            return;
        }

        // In-page links (#book, #faq), anything styled as a CTA
        // button, and links to the how-to-play page
        const isInPageLink = href.length > 1 && href.charAt(0) === '#';
        const isCtaButton = /(^|[\s-])cta([\s-]|$)/.test(link.getAttribute('class') || '');
        const isHowToPlay = /(^|\/)how-to-play\.html([?#]|$)/.test(href);

        if (isInPageLink || isCtaButton || isHowToPlay) {
            trackEvent('cta_click', {
                link_text: analyticsText(link.textContent),
                link_target: analyticsText(href),
                location: analyticsLocation(link)
            });
        }
    }, { passive: true });
}

// ═══════════════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════════════

// Initialize all interactive behaviors on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    // Add no-js class removal for progressive enhancement
    document.documentElement.classList.remove('no-js');

    // Initialize all features
    initSmoothScrolling();
    setupParallax();
    initEvidenceHoverEffects();
    setupIntelligentAnimations();
    initScrollReveal();
    initAccordions();
    initStickyHeader();
    initSectionReachTracking();
    initClickTracking();
});
